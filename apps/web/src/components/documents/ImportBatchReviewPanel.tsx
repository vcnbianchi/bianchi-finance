import {
  IMPORT_BATCH_STATUS_LABELS,
  IMPORTED_DOCUMENT_TYPE_LABELS,
  type CategoryDto,
  type CreditCardDto,
  type FinancialAccountDto,
  type ImportBatchDetailDto,
  type TransactionDto,
} from '@bianchi-finance/shared';
import {
  Body1,
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  MessageBar,
  MessageBarBody,
  Spinner,
  makeStyles,
} from '@fluentui/react-components';
import { ArrowLeftRegular, CheckmarkRegular, DismissRegular } from '@fluentui/react-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AuthApiError } from '../../services/authClient.js';
import {
  cancelImportBatch,
  confirmImportBatch,
  updateImportBatchItem,
  type UpdateImportBatchItemInput,
} from '../../services/documentsClient.js';
import { listCategories, listTransactions } from '../../services/ledgerClient.js';
import { useLedgerPageStyles } from '../../styles/ledgerPageStyles.js';
import { ImportBatchItemRow } from './ImportBatchItemRow.js';
import { serializeDestinationChoice } from './destinationSelect.js';

const useStyles = makeStyles({
  metaBadges: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    flexWrap: 'wrap',
  },
  footerBar: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '12px',
  },
  footerActions: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    flexWrap: 'wrap',
  },
});

interface ImportBatchReviewPanelProps {
  detail: ImportBatchDetailDto;
  accounts: FinancialAccountDto[];
  creditCards: CreditCardDto[];
  csrfToken: string | null;
  onBack: () => void;
  onDetailUpdated: (next: ImportBatchDetailDto) => void;
  onBatchFinalized: (message: string) => void;
}

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `batch-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function ImportBatchReviewPanel({
  detail,
  accounts,
  creditCards,
  csrfToken,
  onBack,
  onDetailUpdated,
  onBatchFinalized,
}: ImportBatchReviewPanelProps) {
  const sharedStyles = useLedgerPageStyles();
  const styles = useStyles();

  const { batch, items } = detail;
  const isEditable = batch.status === 'ready_for_review';

  const idempotencyKeyRef = useRef<{ batchId: string; key: string }>({
    batchId: batch.id,
    key: createIdempotencyKey(),
  });
  if (idempotencyKeyRef.current.batchId !== batch.id) {
    idempotencyKeyRef.current = { batchId: batch.id, key: createIdempotencyKey() };
  }

  const pendingSavesRef = useRef<Set<Promise<void>>>(new Set());
  const detailRef = useRef(detail);
  detailRef.current = detail;

  const [savingItemId, setSavingItemId] = useState<string | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [categories, setCategories] = useState<CategoryDto[]>([]);
  const [recentTransactions, setRecentTransactions] = useState<TransactionDto[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      listCategories(controller.signal),
      isEditable ? listTransactions({ pageSize: 50 }, controller.signal) : Promise.resolve(null),
    ])
      .then(([cats, txRes]) => {
        if (controller.signal.aborted) return;
        setCategories(cats);
        if (txRes) {
          setRecentTransactions(
            txRes.transactions.filter((tx) => tx.type === 'income' || tx.type === 'expense'),
          );
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setPanelError(
          err instanceof AuthApiError
            ? err.message
            : 'Não foi possível carregar categorias e transações para vínculo.',
        );
      });
    return () => controller.abort();
  }, [isEditable]);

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
        const updatedItem = await updateImportBatchItem(batch.id, itemId, patch, csrfToken);
        const current = detailRef.current;
        const nextItems = current.items.map((item) =>
          item.id === updatedItem.id ? updatedItem : item,
        );
        const nextDuplicatesCount = nextItems.filter((item) => item.possibleDuplicate).length;
        onDetailUpdated({
          batch: {
            ...current.batch,
            possibleDuplicatesCount: nextDuplicatesCount,
          },
          items: nextItems,
        });
      } catch (err) {
        setPanelError(
          err instanceof AuthApiError
            ? err.message
            : 'Não foi possível salvar a alteração do item.',
        );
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
    setIsConfirming(true);
    setPanelError(null);
    try {
      // Wait for any in-flight inline field edits (triggered by blur right before click) to settle first.
      if (pendingSavesRef.current.size > 0) {
        await Promise.allSettled(Array.from(pendingSavesRef.current));
      }
      const result = await confirmImportBatch(
        batch.id,
        idempotencyKeyRef.current.key,
        csrfToken,
      );
      onBatchFinalized(
        `Lote confirmado: ${result.importedCount} importado(s), ${result.linkedCount} vinculado(s) e ${result.ignoredCount} ignorado(s).`,
      );
    } catch (err) {
      setPanelError(
        err instanceof AuthApiError
          ? err.message
          : 'Não foi possível confirmar o lote de importação.',
      );
    } finally {
      setIsConfirming(false);
    }
  };

  const handleCancel = async () => {
    setIsCancelling(true);
    setPanelError(null);
    try {
      await cancelImportBatch(batch.id, csrfToken);
      setCancelDialogOpen(false);
      onBatchFinalized(
        `Lote cancelado e PDF "${batch.documentFilename}" removido fisicamente do armazenamento.`,
      );
    } catch (err) {
      setPanelError(
        err instanceof AuthApiError
          ? err.message
          : 'Não foi possível cancelar o lote de importação.',
      );
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <>
      <div className={sharedStyles.headerRow}>
        <div className={sharedStyles.headerText}>
          <div className={styles.metaBadges}>
            <Button
              appearance="subtle"
              size="small"
              icon={<ArrowLeftRegular />}
              onClick={onBack}
            >
              Voltar para Documentos
            </Button>
          </div>
          <h1 className={sharedStyles.pageTitle}>Revisão de Importação</h1>
          <div className={styles.metaBadges}>
            <span className={sharedStyles.pageSubtitle}>{batch.documentFilename}</span>
            <span className={sharedStyles.infoBadge}>
              {IMPORTED_DOCUMENT_TYPE_LABELS[batch.documentType]}
            </span>
            <span className={sharedStyles.infoBadge}>
              {IMPORT_BATCH_STATUS_LABELS[batch.status]}
            </span>
          </div>
        </div>
      </div>

      {batch.isDuplicateDocument && (
        <MessageBar intent="warning">
          <MessageBarBody>
            Atenção: este PDF possui o mesmo hash SHA-256 de um documento enviado anteriormente.
            Revise os itens abaixo com cuidado e use &ldquo;Ignorar&rdquo; ou &ldquo;Vincular&rdquo;
            para evitar duplicidades.
          </MessageBarBody>
        </MessageBar>
      )}

      {batch.errorMessage && (
        <MessageBar intent="error">
          <MessageBarBody>{batch.errorMessage}</MessageBarBody>
        </MessageBar>
      )}

      {batch.warnings.map((warning, index) => (
        <MessageBar key={index} intent="warning">
          <MessageBarBody>{warning}</MessageBarBody>
        </MessageBar>
      ))}

      {panelError && (
        <MessageBar intent="error">
          <MessageBarBody>{panelError}</MessageBarBody>
        </MessageBar>
      )}

      <section className={sharedStyles.listCard} aria-label="Itens extraídos para revisão">
        <div className={sharedStyles.headerRow}>
          <span className={sharedStyles.rowTitle}>
            Lançamentos detectados ({items.length})
          </span>
          <span className={sharedStyles.rowMeta}>
            Importar: {counts.toImport} • Vincular: {counts.toLink} • Ignorar: {counts.toIgnore}
          </span>
        </div>

        {items.length === 0 ? (
          <Body1 className={sharedStyles.pageSubtitle}>
            Nenhum item disponível neste lote. Você pode cancelar o lote para remover o PDF
            enviado.
          </Body1>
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

        {(isEditable || batch.status === 'failed') && (
          <div className={styles.footerBar}>
            <span className={sharedStyles.rowMeta}>
              Nenhuma transação entra no seu financeiro antes de você clicar em Confirmar
              importação.
            </span>
            <div className={styles.footerActions}>
              <Button
                appearance="secondary"
                icon={<DismissRegular />}
                disabled={isConfirming || isCancelling}
                onClick={() => setCancelDialogOpen(true)}
              >
                Cancelar lote
              </Button>
              {isEditable && (
                <Button
                  appearance="primary"
                  className={sharedStyles.primaryButton}
                  icon={isConfirming ? <Spinner size="tiny" /> : <CheckmarkRegular />}
                  disabled={isConfirming || isCancelling || savingItemId !== null}
                  onClick={() => void handleConfirm()}
                >
                  {isConfirming ? 'Confirmando...' : 'Confirmar importação'}
                </Button>
              )}
            </div>
          </div>
        )}
      </section>

      <Dialog
        open={cancelDialogOpen}
        onOpenChange={(_event, data) => {
          if (!data.open && !isCancelling) setCancelDialogOpen(false);
        }}
      >
        <DialogSurface className={sharedStyles.dialogSurface}>
          <DialogBody>
            <DialogTitle>Cancelar lote e remover o PDF?</DialogTitle>
            <DialogContent>
              <Body1>
                Nenhuma transação será gravada. Conforme a política de privacidade, o arquivo{' '}
                <strong>{batch.documentFilename}</strong> será removido fisicamente do armazenamento
                de imediato.
              </Body1>
            </DialogContent>
            <DialogActions>
              <Button
                appearance="secondary"
                disabled={isCancelling}
                onClick={() => setCancelDialogOpen(false)}
              >
                Voltar
              </Button>
              <Button
                className={sharedStyles.dangerButton}
                disabled={isCancelling}
                onClick={() => void handleCancel()}
              >
                {isCancelling ? 'Cancelando...' : 'Confirmar cancelamento'}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </>
  );
}
