import {
  IMPORT_BATCH_ITEM_ACTIONS,
  IMPORT_BATCH_ITEM_ACTION_LABELS,
  formatIsoDateBr,
  formatMoneyCents,
  parseCurrencyInputToCents,
  type CategoryDto,
  type CreditCardDto,
  type FinancialAccountDto,
  type ImportBatchItemAction,
  type ImportBatchItemDto,
  type ImportBatchItemType,
  type TransactionDto,
} from '@bianchi-finance/shared';
import { Dropdown, Field, Input, Option, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { WarningRegular } from '@fluentui/react-icons';
import { useEffect, useState } from 'react';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { StatusBadge } from '../../../shared/ui/index.js';
import type { UpdateImportBatchItemInput } from '../api/documentsApi.js';
import {
  destinationFromIds,
  destinationToIds,
  parseDestinationChoice,
  serializeDestinationChoice,
} from '../model/destinationSelect.js';

const useStyles = makeStyles({
  itemCard: {
    backgroundColor: tokens.colorNeutralBackground2,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    padding: tokens.spacingHorizontalM,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
  },
  itemCardDuplicate: {
    border: `1px solid ${tokens.colorStatusWarningBorder2}`,
    backgroundColor: tokens.colorStatusWarningBackground1,
  },
  itemHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalS,
  },
  fieldsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
    gap: tokens.spacingHorizontalS,
    alignItems: 'end',
  },
  candidateNote: {
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground2,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusSmall,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}`,
  },
});

export interface ImportBatchItemRowProps {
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
  const pageStyles = usePageStyles();
  const styles = useStyles();

  const [draftDescription, setDraftDescription] = useState<string | null>(null);
  const [draftAmount, setDraftAmount] = useState<string | null>(null);

  useEffect(() => {
    setDraftDescription(null);
    setDraftAmount(null);
  }, [item.description, item.amountCents]);

  const currentDest = destinationFromIds(item.financialAccountId, item.creditCardId);
  const destKey = serializeDestinationChoice(currentDest);
  const destLabel =
    currentDest.kind === 'none' ? 'Selecionar...' : (destinationLabelMap.get(destKey) ?? 'Selecionar...');
  const catLabel = item.categoryId ? (categoryLabelMap.get(item.categoryId) ?? 'Sem categoria') : 'Sem categoria';

  const linkOptions = [
    ...(item.candidateTransaction
      ? [
          {
            id: item.candidateTransaction.id,
            label: `${formatIsoDateBr(item.candidateTransaction.occurredOn)} • ${item.candidateTransaction.description} (${formatMoneyCents(item.candidateTransaction.amountCents, item.candidateTransaction.currencyCode)}) [Sugestão]`,
          },
        ]
      : []),
    ...recentTransactions
      .filter((tx) => tx.id !== item.candidateTransaction?.id)
      .map((tx) => ({
        id: tx.id,
        label: `${formatIsoDateBr(tx.occurredOn)} • ${tx.description} (${formatMoneyCents(tx.amountCents, tx.currencyCode)})`,
      })),
  ];

  const selectedLinkLabel =
    linkOptions.find((opt) => opt.id === item.linkedTransactionId)?.label ?? 'Selecionar transação existente...';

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
    const parsed = parseCurrencyInputToCents(draftAmount);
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
    <div className={mergeClasses(styles.itemCard, item.possibleDuplicate && styles.itemCardDuplicate)}>
      <div className={styles.itemHeader}>
        <span className={pageStyles.rowMeta}>
          Item #{item.lineOrder} {isSaving ? '• Salvando...' : ''}
        </span>
        {item.possibleDuplicate ? (
          <StatusBadge tone="warning">
            <WarningRegular /> Possível duplicidade
          </StatusBadge>
        ) : null}
      </div>

      {item.candidateTransaction ? (
        <div className={styles.candidateNote}>
          <strong>Transação semelhante já existente:</strong> {item.candidateTransaction.description} —{' '}
          {formatMoneyCents(item.candidateTransaction.amountCents, item.candidateTransaction.currencyCode)} em{' '}
          {formatIsoDateBr(item.candidateTransaction.occurredOn)}
        </div>
      ) : null}

      <div className={styles.fieldsGrid}>
        <Field label="Descrição">
          <Input
            disabled={!isEditable || isSaving}
            value={draftDescription ?? item.description}
            onChange={(_, data) => setDraftDescription(data.value)}
            onBlur={handleDescriptionBlur}
          />
        </Field>

        <Field label="Data">
          <Input
            type="date"
            disabled={!isEditable || isSaving}
            value={item.occurredOn}
            onChange={(_, data) => {
              if (/^\d{4}-\d{2}-\d{2}$/.test(data.value)) {
                void onPatch(item.id, { occurredOn: data.value });
              }
            }}
          />
        </Field>

        <Field label={`Valor (${item.currencyCode})`}>
          <Input
            disabled={!isEditable || isSaving}
            value={draftAmount ?? formatMoneyCents(item.amountCents, item.currencyCode)}
            onChange={(_, data) => setDraftAmount(data.value)}
            onBlur={handleAmountBlur}
          />
        </Field>

        <Field label="Tipo">
          <Dropdown
            className={pageStyles.fullWidthControl}
            disabled={!isEditable || isSaving}
            value={item.type === 'income' ? 'Receita' : 'Despesa'}
            selectedOptions={[item.type]}
            onOptionSelect={(_, data) => {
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
            className={pageStyles.fullWidthControl}
            disabled={!isEditable || isSaving || item.action !== 'import'}
            value={destLabel}
            selectedOptions={currentDest.kind === 'none' ? [] : [destKey]}
            onOptionSelect={(_, data) => {
              const choice = parseDestinationChoice(data.optionValue);
              if (choice.kind === 'none') return;
              void onPatch(item.id, destinationToIds(choice));
            }}
          >
            {activeAccounts.map((acc) => (
              <Option key={acc.id} value={serializeDestinationChoice({ kind: 'account', id: acc.id })}>
                {`Conta: ${acc.name}`}
              </Option>
            ))}
            {item.type === 'expense'
              ? activeCards.map((card) => (
                  <Option key={card.id} value={serializeDestinationChoice({ kind: 'card', id: card.id })}>
                    {`Cartão: ${card.name}`}
                  </Option>
                ))
              : null}
          </Dropdown>
        </Field>

        <Field label="Categoria">
          <Dropdown
            className={pageStyles.fullWidthControl}
            disabled={!isEditable || isSaving || item.action !== 'import'}
            value={catLabel}
            selectedOptions={[item.categoryId ?? 'none']}
            onOptionSelect={(_, data) => {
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
            className={pageStyles.fullWidthControl}
            disabled={!isEditable || isSaving}
            value={IMPORT_BATCH_ITEM_ACTION_LABELS[item.action]}
            selectedOptions={[item.action]}
            onOptionSelect={(_, data) => {
              const nextAction = data.optionValue as ImportBatchItemAction | undefined;
              if (!nextAction || nextAction === item.action) return;
              if (nextAction === 'link') {
                const defaultLinkId =
                  item.linkedTransactionId ?? item.candidateTransactionId ?? linkOptions[0]?.id ?? null;
                if (!defaultLinkId) {
                  onValidationError('Não há transações existentes disponíveis para vincular este item.');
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

      {item.action === 'link' ? (
        <Field label="Transação existente para vincular o PDF">
          <Dropdown
            className={pageStyles.fullWidthControl}
            disabled={!isEditable || isSaving}
            value={selectedLinkLabel}
            selectedOptions={item.linkedTransactionId ? [item.linkedTransactionId] : []}
            onOptionSelect={(_, data) => {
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
      ) : null}
    </div>
  );
}
