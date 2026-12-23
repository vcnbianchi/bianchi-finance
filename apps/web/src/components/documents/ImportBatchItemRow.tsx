import {
  IMPORT_BATCH_ITEM_ACTIONS,
  IMPORT_BATCH_ITEM_ACTION_LABELS,
  formatCentsBrl,
  formatIsoDateBr,
  parseBrlInputToCents,
  type CategoryDto,
  type CreditCardDto,
  type FinancialAccountDto,
  type ImportBatchItemAction,
  type ImportBatchItemDto,
  type ImportBatchItemType,
  type TransactionDto,
} from '@bianchi-finance/shared';
import { Dropdown, Field, Input, Option, makeStyles } from '@fluentui/react-components';
import { WarningRegular } from '@fluentui/react-icons';
import { useEffect, useState } from 'react';
import type { UpdateImportBatchItemInput } from '../../services/documentsClient.js';
import { useLedgerPageStyles } from '../../styles/ledgerPageStyles.js';
import {
  destinationFromIds,
  destinationToIds,
  parseDestinationChoice,
  serializeDestinationChoice,
} from './destinationSelect.js';

const useStyles = makeStyles({
  itemCard: {
    backgroundColor: '#FAFAFA',
    border: '1px solid #E0E0E0',
    borderRadius: '6px',
    padding: '14px',
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
  },
  itemCardDuplicate: {
    border: '1px solid #D83B01',
    backgroundColor: '#FFF9F5',
  },
  itemHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '8px',
  },
  fieldsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
    gap: '10px',
    alignItems: 'end',
  },
  candidateNote: {
    fontSize: '12px',
    color: '#616161',
    backgroundColor: '#FFFFFF',
    border: '1px solid #EDEBE9',
    borderRadius: '4px',
    padding: '8px 10px',
  },
});

interface ImportBatchItemRowProps {
  item: ImportBatchItemDto;
  isEditable: boolean;
  isSaving: boolean;
  activeAccounts: FinancialAccountDto[];
  activeCards: CreditCardDto[];
  activeCategories: CategoryDto[];
  destinationLabelMap: Map<string, string>;
  categoryLabelMap: Map<string, string>;
  recentTransactions: TransactionDto[];
  onPatch: (itemId: string, patch: UpdateImportBatchItemInput) => Promise<void>;
  onValidationError: (message: string) => void;
}

export function ImportBatchItemRow({
  item,
  isEditable,
  isSaving,
  activeAccounts,
  activeCards,
  activeCategories,
  destinationLabelMap,
  categoryLabelMap,
  recentTransactions,
  onPatch,
  onValidationError,
}: ImportBatchItemRowProps) {
  const sharedStyles = useLedgerPageStyles();
  const styles = useStyles();

  const [draftDescription, setDraftDescription] = useState<string | null>(null);
  const [draftAmount, setDraftAmount] = useState<string | null>(null);

  // Keep local drafts synchronized whenever the persisted item updates from the server.
  useEffect(() => {
    setDraftDescription(null);
    setDraftAmount(null);
  }, [item.description, item.amountCents]);

  const currentDest = destinationFromIds(item.financialAccountId, item.creditCardId);
  const destKey = serializeDestinationChoice(currentDest);
  const destLabel =
    currentDest.kind === 'none'
      ? 'Selecionar...'
      : (destinationLabelMap.get(destKey) ?? 'Selecionar...');
  const catLabel = item.categoryId
    ? (categoryLabelMap.get(item.categoryId) ?? 'Sem categoria')
    : 'Sem categoria';

  const linkOptions = [
    ...(item.candidateTransaction
      ? [
          {
            id: item.candidateTransaction.id,
            label: `${formatIsoDateBr(item.candidateTransaction.occurredOn)} • ${item.candidateTransaction.description} (${formatCentsBrl(item.candidateTransaction.amountCents)}) [Sugestão]`,
          },
        ]
      : []),
    ...recentTransactions
      .filter((tx) => tx.id !== item.candidateTransaction?.id)
      .map((tx) => ({
        id: tx.id,
        label: `${formatIsoDateBr(tx.occurredOn)} • ${tx.description} (${formatCentsBrl(tx.amountCents)})`,
      })),
  ];

  const selectedLinkLabel =
    linkOptions.find((opt) => opt.id === item.linkedTransactionId)?.label ??
    'Selecionar transação existente...';

  const handleDescriptionBlur = () => {
    if (draftDescription === null) return;
    const trimmed = draftDescription.trim();
    if (!trimmed) {
      onValidationError('A descrição do lançamento não pode ficar vazia.');
      setDraftDescription(null);
      return;
    }
    if (trimmed === item.description) {
      setDraftDescription(null);
      return;
    }
    void onPatch(item.id, { description: trimmed }).finally(() => {
      setDraftDescription(null);
    });
  };

  const handleAmountBlur = () => {
    if (draftAmount === null) return;
    const parsed = parseBrlInputToCents(draftAmount);
    if (parsed === null || parsed <= 0) {
      onValidationError('Informe um valor válido maior que zero (ex.: 45,90).');
      setDraftAmount(null);
      return;
    }
    if (parsed === item.amountCents) {
      setDraftAmount(null);
      return;
    }
    void onPatch(item.id, { amountCents: parsed }).finally(() => {
      setDraftAmount(null);
    });
  };

  return (
    <div
      className={
        item.possibleDuplicate
          ? `${styles.itemCard} ${styles.itemCardDuplicate}`
          : styles.itemCard
      }
    >
      <div className={styles.itemHeader}>
        <span className={sharedStyles.rowMeta}>
          Item #{item.lineOrder} {isSaving ? '• Salvando...' : ''}
        </span>
        {item.possibleDuplicate && (
          <span className={sharedStyles.warningBadge}>
            <WarningRegular /> Possível duplicidade
          </span>
        )}
      </div>

      {item.candidateTransaction && (
        <div className={styles.candidateNote}>
          <strong>Transação semelhante já existente:</strong>{' '}
          {item.candidateTransaction.description} —{' '}
          {formatCentsBrl(item.candidateTransaction.amountCents)} em{' '}
          {formatIsoDateBr(item.candidateTransaction.occurredOn)}
        </div>
      )}

      <div className={styles.fieldsGrid}>
        <Field label="Descrição">
          <Input
            disabled={!isEditable || isSaving}
            value={draftDescription ?? item.description}
            onChange={(_e, data) => setDraftDescription(data.value)}
            onBlur={handleDescriptionBlur}
          />
        </Field>

        <Field label="Data">
          <Input
            type="date"
            disabled={!isEditable || isSaving}
            value={item.occurredOn}
            onChange={(_e, data) => {
              if (/^\d{4}-\d{2}-\d{2}$/.test(data.value)) {
                void onPatch(item.id, { occurredOn: data.value });
              }
            }}
          />
        </Field>

        <Field label="Valor (BRL)">
          <Input
            disabled={!isEditable || isSaving}
            value={draftAmount ?? formatCentsBrl(item.amountCents)}
            onChange={(_e, data) => setDraftAmount(data.value)}
            onBlur={handleAmountBlur}
          />
        </Field>

        <Field label="Tipo">
          <Dropdown
            className={sharedStyles.fullWidthControl}
            disabled={!isEditable || isSaving}
            value={item.type === 'income' ? 'Receita' : 'Despesa'}
            selectedOptions={[item.type]}
            onOptionSelect={(_e, data) => {
              const nextType = data.optionValue as ImportBatchItemType | undefined;
              if (nextType && nextType !== item.type) {
                const patch: UpdateImportBatchItemInput = { type: nextType };
                if (nextType === 'income' && item.creditCardId) {
                  patch.creditCardId = null;
                }
                void onPatch(item.id, patch);
              }
            }}
          >
            <Option value="expense">Despesa</Option>
            <Option value="income">Receita</Option>
          </Dropdown>
        </Field>

        <Field label="Conta / Cartão">
          <Dropdown
            className={sharedStyles.fullWidthControl}
            disabled={!isEditable || isSaving || item.action !== 'import'}
            value={destLabel}
            selectedOptions={currentDest.kind === 'none' ? [] : [destKey]}
            onOptionSelect={(_e, data) => {
              const choice = parseDestinationChoice(data.optionValue);
              if (choice.kind === 'none') return;
              void onPatch(item.id, destinationToIds(choice));
            }}
          >
            {activeAccounts.map((acc) => (
              <Option
                key={acc.id}
                value={serializeDestinationChoice({ kind: 'account', id: acc.id })}
              >
                {`Conta: ${acc.name}`}
              </Option>
            ))}
            {item.type === 'expense' &&
              activeCards.map((card) => (
                <Option
                  key={card.id}
                  value={serializeDestinationChoice({ kind: 'card', id: card.id })}
                >
                  {`Cartão: ${card.name}`}
                </Option>
              ))}
          </Dropdown>
        </Field>

        <Field label="Categoria">
          <Dropdown
            className={sharedStyles.fullWidthControl}
            disabled={!isEditable || isSaving || item.action !== 'import'}
            value={catLabel}
            selectedOptions={[item.categoryId ?? 'none']}
            onOptionSelect={(_e, data) => {
              const val = data.optionValue;
              if (!val) return;
              void onPatch(item.id, { categoryId: val === 'none' ? null : val });
            }}
          >
            <Option value="none">Sem categoria</Option>
            {activeCategories.map((cat) => (
              <Option key={cat.id} value={cat.id}>
                {cat.name}
              </Option>
            ))}
          </Dropdown>
        </Field>

        <Field label="Ação">
          <Dropdown
            className={sharedStyles.fullWidthControl}
            disabled={!isEditable || isSaving}
            value={IMPORT_BATCH_ITEM_ACTION_LABELS[item.action]}
            selectedOptions={[item.action]}
            onOptionSelect={(_e, data) => {
              const nextAction = data.optionValue as ImportBatchItemAction | undefined;
              if (!nextAction || nextAction === item.action) return;
              if (nextAction === 'link') {
                const defaultLinkId =
                  item.linkedTransactionId ??
                  item.candidateTransactionId ??
                  linkOptions[0]?.id ??
                  null;
                if (!defaultLinkId) {
                  onValidationError(
                    'Não há transações existentes disponíveis para vincular este item.',
                  );
                  return;
                }
                void onPatch(item.id, {
                  action: 'link',
                  linkedTransactionId: defaultLinkId,
                });
              } else {
                void onPatch(item.id, { action: nextAction });
              }
            }}
          >
            {IMPORT_BATCH_ITEM_ACTIONS.map((action) => (
              <Option key={action} value={action}>
                {IMPORT_BATCH_ITEM_ACTION_LABELS[action]}
              </Option>
            ))}
          </Dropdown>
        </Field>
      </div>

      {item.action === 'link' && (
        <Field label="Transação existente para vincular o PDF">
          <Dropdown
            className={sharedStyles.fullWidthControl}
            disabled={!isEditable || isSaving}
            value={selectedLinkLabel}
            selectedOptions={item.linkedTransactionId ? [item.linkedTransactionId] : []}
            onOptionSelect={(_e, data) => {
              if (data.optionValue) {
                void onPatch(item.id, {
                  action: 'link',
                  linkedTransactionId: data.optionValue,
                });
              }
            }}
          >
            {linkOptions.map((opt) => (
              <Option key={opt.id} value={opt.id}>
                {opt.label}
              </Option>
            ))}
          </Dropdown>
        </Field>
      )}
    </div>
  );
}
