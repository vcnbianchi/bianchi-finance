import {
  IMPORT_BATCH_STATUS_LABELS,
  IMPORTED_DOCUMENT_TYPE_LABELS,
  type CategoryDto,
  type CreditCardDto,
  type FinancialAccountDto,
  type ImportBatchDetailDto,
  type TransactionDto,
} from '@bianchi-finance/shared';
import { Body1, Button, MessageBar, MessageBarBody, Spinner, makeStyles, tokens } from '@fluentui/react-components';
import { ArrowLeftRegular, CheckmarkRegular, DismissRegular } from '@fluentui/react-icons';
import { useMemo, useRef, useState } from 'react';
import { createClientIdempotencyKey, resolveApiErrorMessage } from '../../../shared/api/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { ConfirmDialog, EmptyState, SectionCard, StatusBadge } from '../../../shared/ui/index.js';
import { useCategoriesQuery } from '../../categories/index.js';
import { useTransactionsListQuery } from '../../transactions/index.js';
import type { UpdateImportBatchItemInput } from '../api/documentsApi.js';
import {
  useCancelImportBatchMutation,
  useConfirmImportBatchMutation,
  useUpdateImportBatchItemMutation,
} from '../hooks/useDocuments.js';
import { serializeDestinationChoice } from '../model/destinationSelect.js';
import { ImportBatchItemRow } from './ImportBatchItemRow.js';

const EMPTY_CATEGORIES: CategoryDto[] = [];
const EMPTY_TRANSACTIONS: TransactionDto[] = [];

const useStyles = makeStyles({
  metaBadges: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexWrap: 'wrap',
  },
  footerBar: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalM,
  },
  footerActions: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexWrap: 'wrap',
  },
});

export interface ImportBatchReviewPanelProps {
  detail: ImportBatchDetailDto;
  accounts: FinancialAccountDto[];
  creditCards: CreditCardDto[];
  onBack: () => void;
  onDetailUpdated: (next: ImportBatchDetailDto) => void;
  onBatchFinalized: (message: string) => void;
}

export function ImportBatchReviewPanel({
  detail,
  accounts,
  creditCards,
  onBack,
  onDetailUpdated,
  onBatchFinalized,
}: ImportBatchReviewPanelProps) {
  const pageStyles = usePageStyles();
  const styles = useStyles();

  const { batch, items } = detail;
  const isProcessing = batch.status === 'processing';
  const isEditable = batch.status === 'ready_for_review';

  const idempotencyKeyRef = useRef<{ batchId: string; key: string }>({
    batchId: batch.id,
    key: createClientIdempotencyKey(),
  });
  if (idempotencyKeyRef.current.batchId !== batch.id) {
    idempotencyKeyRef.current = { batchId: batch.id, key: createClientIdempotencyKey() };
  }

  const pendingSavesRef = useRef<Set<Promise<void>>>(new Set());
  const detailRef = useRef(detail);
  detailRef.current = detail;

  const categoriesQuery = useCategoriesQuery();
  const recentTxQuery = useTransactionsListQuery({ pageSize: 50 }, isEditable);
  const updateItemMutation = useUpdateImportBatchItemMutation();
  const confirmMutation = useConfirmImportBatchMutation();
  const cancelMutation = useCancelImportBatchMutation();

  const [savingItemId, setSavingItemId] = useState<string | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);

  const categories = categoriesQuery.data ?? EMPTY_CATEGORIES;
  const rawRecentTxs = recentTxQuery.data?.transactions ?? EMPTY_TRANSACTIONS;

  const recentTransactions = useMemo(
    () => rawRecentTxs.filter((tx) => tx.type === 'income' || tx.type === 'expense'),
    [rawRecentTxs],
  );
  const activeAccounts = useMemo(() => accounts.filter((a) => !a.archivedAt), [accounts]);
  const activeCards = useMemo(() => creditCards.filter((c) => !c.archivedAt), [creditCards]);
  const activeCategories = useMemo(() => categories.filter((c) => !c.archivedAt), [categories]);

  const counts = useMemo(() => {
    let toImport = 0;
    let toLink = 0;
    let toIgnore = 0;
    for (const item of items) {
      if (item.action === 'import') toImport += 1;
      else if (item.action === 'link') toLink += 1;
      else toIgnore += 1;
    }
    return { toImport, toLink, toIgnore };
  }, [items]);

  const destinationLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of accounts) {
      map.set(serializeDestinationChoice({ kind: 'account', id: acc.id }), `Conta: ${acc.name}`);
    }
    for (const card of creditCards) {
      map.set(serializeDestinationChoice({ kind: 'card', id: card.id }), `Cartão: ${card.name}`);
    }
    return map;
  }, [accounts, creditCards]);

  const categoryLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const cat of categories) map.set(cat.id, cat.name);
    return map;
  }, [categories]);

  const applyItemPatch = (itemId: string, patch: UpdateImportBatchItemInput): Promise<void> => {
    const task = (async () => {
      setSavingItemId(itemId);
      setPanelError(null);
      try {
        const updatedItem = await updateItemMutation.mutateAsync({ batchId: batch.id, itemId, patch });
        const current = detailRef.current;
        const nextItems = current.items.map((item) => (item.id === updatedItem.id ? updatedItem : item));
        const nextDuplicatesCount = nextItems.filter((item) => item.possibleDuplicate).length;
        onDetailUpdated({
          batch: {
            ...current.batch,
            possibleDuplicatesCount: nextDuplicatesCount,
          },
          items: nextItems,
        });
      } catch (err) {
        setPanelError(resolveApiErrorMessage(err, 'Não foi possível salvar a alteração do item.'));
      } finally {
        setSavingItemId((prev) => (prev === itemId ? null : prev));
      }
    })();

    pendingSavesRef.current.add(task);
    void task.finally(() => {
      pendingSavesRef.current.delete(task);
    });
    return task;
  };

  const handleConfirm = async () => {
    setPanelError(null);
    try {
      if (pendingSavesRef.current.size > 0) {
        await Promise.allSettled(Array.from(pendingSavesRef.current));
      }
      const result = await confirmMutation.mutateAsync({
        batchId: batch.id,
        idempotencyKey: idempotencyKeyRef.current.key,
      });
      onBatchFinalized(
        `Lote confirmado: ${result.importedCount} importado(s), ${result.linkedCount} vinculado(s) e ${result.ignoredCount} ignorado(s).`,
      );
    } catch (err) {
      setPanelError(resolveApiErrorMessage(err, 'Não foi possível confirmar o lote de importação.'));
    }
  };

  const handleCancel = async () => {
    setPanelError(null);
    try {
      await cancelMutation.mutateAsync(batch.id);
      setCancelDialogOpen(false);
      onBatchFinalized(`Lote cancelado e PDF "${batch.documentFilename}" removido fisicamente do armazenamento.`);
    } catch (err) {
      setPanelError(resolveApiErrorMessage(err, 'Não foi possível cancelar o lote de importação.'));
    }
  };

  return (
    <>
      <div className={pageStyles.headerRow}>
        <div className={pageStyles.headerText}>
          <div className={styles.metaBadges}>
            <Button appearance="subtle" size="small" icon={<ArrowLeftRegular />} onClick={onBack}>
              Voltar para Documentos
            </Button>
          </div>
          <h1 className={pageStyles.pageTitle}>Revisão de Importação</h1>
          <div className={styles.metaBadges}>
            <span className={pageStyles.pageSubtitle}>{batch.documentFilename}</span>
            <StatusBadge tone="brand">{IMPORTED_DOCUMENT_TYPE_LABELS[batch.documentType]}</StatusBadge>
            <StatusBadge tone="brand">{IMPORT_BATCH_STATUS_LABELS[batch.status]}</StatusBadge>
          </div>
        </div>
      </div>

      {batch.isDuplicateDocument ? (
        <MessageBar intent="warning">
          <MessageBarBody>
            Atenção: este PDF possui o mesmo hash SHA-256 de um documento enviado anteriormente. Revise os itens abaixo
            com cuidado e use &ldquo;Ignorar&rdquo; ou &ldquo;Vincular&rdquo; para evitar duplicidades.
          </MessageBarBody>
        </MessageBar>
      ) : null}

      {batch.errorMessage ? (
        <MessageBar intent="error">
          <MessageBarBody>{batch.errorMessage}</MessageBarBody>
        </MessageBar>
      ) : null}

      {batch.warnings.map((warning, index) => (
        <MessageBar key={index} intent="warning">
          <MessageBarBody>{warning}</MessageBarBody>
        </MessageBar>
      ))}

      {panelError ? (
        <MessageBar intent="error">
          <MessageBarBody>{panelError}</MessageBarBody>
        </MessageBar>
      ) : null}

      <SectionCard
        title={isProcessing ? 'Processando documento em segundo plano' : `Lançamentos detectados (${items.length})`}
        subtitle={
          isProcessing
            ? 'A extração ocorre fora da requisição e esta tela atualiza automaticamente assim que concluir.'
            : `Importar: ${counts.toImport} • Vincular: ${counts.toLink} • Ignorar: ${counts.toIgnore}`
        }
        ariaLabel="Itens extraídos para revisão"
      >
        {isProcessing ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '16px 0' }}>
            <Spinner size="medium" label="Extraindo lançamentos do PDF em segundo plano..." />
          </div>
        ) : items.length === 0 ? (
          <EmptyState message="Nenhum item disponível neste lote. Você pode cancelar o lote para remover o PDF enviado." />
        ) : (
          items.map((item) => (
            <ImportBatchItemRow
              key={item.id}
              item={item}
              isEditable={isEditable}
              isSaving={savingItemId === item.id}
              activeAccounts={activeAccounts}
              activeCards={activeCards}
              activeCategories={activeCategories}
              destinationLabelMap={destinationLabelMap}
              categoryLabelMap={categoryLabelMap}
              recentTransactions={recentTransactions}
              onPatch={applyItemPatch}
              onValidationError={setPanelError}
            />
          ))
        )}

        {isProcessing || isEditable || batch.status === 'failed' ? (
          <div className={styles.footerBar}>
            <span className={pageStyles.rowMeta}>
              {isProcessing
                ? 'Você pode aguardar a conclusão ou cancelar o lote para remover o arquivo enviado.'
                : 'Nenhuma transação entra no seu financeiro antes de você clicar em Confirmar importação.'}
            </span>
            <div className={styles.footerActions}>
              <Button
                appearance="secondary"
                icon={<DismissRegular />}
                disabled={confirmMutation.isPending || cancelMutation.isPending}
                onClick={() => setCancelDialogOpen(true)}
              >
                Cancelar lote
              </Button>
              {isEditable ? (
                <Button
                  appearance="primary"
                  className={pageStyles.primaryButton}
                  icon={confirmMutation.isPending ? <Spinner size="tiny" /> : <CheckmarkRegular />}
                  disabled={confirmMutation.isPending || cancelMutation.isPending || savingItemId !== null}
                  onClick={() => void handleConfirm()}
                >
                  {confirmMutation.isPending ? 'Confirmando...' : 'Confirmar importação'}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </SectionCard>

      <ConfirmDialog
        open={cancelDialogOpen}
        title="Cancelar lote e remover o PDF?"
        confirmLabel="Confirmar cancelamento"
        cancelLabel="Voltar"
        danger
        isSubmitting={cancelMutation.isPending}
        onClose={() => setCancelDialogOpen(false)}
        onConfirm={handleCancel}
      >
        <Body1>
          Nenhuma transação será gravada. Conforme a política de privacidade, o arquivo{' '}
          <strong>{batch.documentFilename}</strong> será removido fisicamente do armazenamento de imediato.
        </Body1>
      </ConfirmDialog>
    </>
  );
}
