import {
  TRANSACTION_TYPES,
  formatCentsBrl,
  maskBrlCurrencyInput,
  type CategoryDto,
  type CreditCardDto,
  type FinancialAccountDto,
  type StatementDto,
  type TransactionDto,
  type TransactionType,
} from '@bianchi-finance/shared';
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Dropdown,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Option,
  Radio,
  RadioGroup,
} from '@fluentui/react-components';
import {
  CalendarRegular,
  CheckmarkRegular,
  DismissRegular,
  EditRegular,
  MoneyRegular,
} from '@fluentui/react-icons';
import { useEffect, useMemo, useState } from 'react';
import {
  createTransaction,
  updateTransaction,
  type TransactionWritePayload,
} from '../../services/ledgerClient.js';
import { useLedgerPageStyles } from '../../styles/ledgerPageStyles.js';
import {
  TRANSACTION_TYPE_META,
  formatStatementLabel,
  getTodayIsoLocal,
} from './transactionMetadata.js';

interface TransactionFormDialogProps {
  open: boolean;
  editingTx: TransactionDto | null;
  csrfToken: string | null;
  accounts: FinancialAccountDto[];
  creditCards: CreditCardDto[];
  categories: CategoryDto[];
  statementsByCard: Record<string, StatementDto[]>;
  statementById: Map<string, StatementDto>;
  onClose: () => void;
  onSaved: (affectedCardIds: string[]) => Promise<void>;
}

function includeSelectedArchived<T extends { id: string; archivedAt: string | null }>(
  allItems: T[],
  selectedIds: Array<string | null | undefined>,
): T[] {
  const selectedSet = new Set(selectedIds.filter((id): id is string => Boolean(id)));
  return allItems.filter((item) => item.archivedAt === null || selectedSet.has(item.id));
}

export function TransactionFormDialog({
  open,
  editingTx,
  csrfToken,
  accounts,
  creditCards,
  categories,
  statementsByCard,
  statementById,
  onClose,
  onSaved,
}: TransactionFormDialogProps) {
  const sharedStyles = useLedgerPageStyles();

  const [formType, setFormType] = useState<TransactionType>('expense');
  const [expenseSource, setExpenseSource] = useState<'account' | 'card'>('account');
  const [description, setDescription] = useState('');
  const [amountDisplay, setAmountDisplay] = useState('R$ 0,00');
  const [amountCents, setAmountCents] = useState(0);
  const [occurredOn, setOccurredOn] = useState(getTodayIsoLocal);
  const [financialAccountId, setFinancialAccountId] = useState('');
  const [destinationAccountId, setDestinationAccountId] = useState('');
  const [creditCardId, setCreditCardId] = useState('');
  const [statementId, setStatementId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.archivedAt === null),
    [accounts],
  );
  const activeCards = useMemo(
    () => creditCards.filter((c) => c.archivedAt === null),
    [creditCards],
  );

  // Preserve archived entity in options when editing an older transaction linked to it.
  const selectableAccounts = useMemo(
    () => includeSelectedArchived(accounts, [financialAccountId, destinationAccountId]),
    [accounts, financialAccountId, destinationAccountId],
  );
  const selectableCards = useMemo(
    () => includeSelectedArchived(creditCards, [creditCardId]),
    [creditCards, creditCardId],
  );
  const selectableCategories = useMemo(
    () => includeSelectedArchived(categories, [categoryId]),
    [categories, categoryId],
  );

  const accountNameById = useMemo(
    () => new Map(accounts.map((a) => [a.id, a.archivedAt ? `${a.name} (Arquivada)` : a.name])),
    [accounts],
  );
  const cardNameById = useMemo(
    () => new Map(creditCards.map((c) => [c.id, c.archivedAt ? `${c.name} (Arquivado)` : c.name])),
    [creditCards],
  );
  const categoryNameById = useMemo(
    () => new Map(categories.map((c) => [c.id, c.archivedAt ? `${c.name} (Arquivada)` : c.name])),
    [categories],
  );

  const formCardStatements = useMemo(() => {
    if (!creditCardId) return [];
    return statementsByCard[creditCardId] ?? [];
  }, [creditCardId, statementsByCard]);

  useEffect(() => {
    if (!open) return;

    setFormError(null);
    if (editingTx) {
      setFormType(editingTx.type);
      setExpenseSource(editingTx.type === 'expense' && editingTx.statementId ? 'card' : 'account');
      setDescription(editingTx.description);
      setAmountDisplay(formatCentsBrl(editingTx.amountCents));
      setAmountCents(editingTx.amountCents);
      setOccurredOn(editingTx.occurredOn);
      setFinancialAccountId(editingTx.financialAccountId ?? activeAccounts[0]?.id ?? '');
      setDestinationAccountId(editingTx.destinationFinancialAccountId ?? '');
      const resolvedCardId = editingTx.creditCardId ?? activeCards[0]?.id ?? '';
      setCreditCardId(resolvedCardId);
      setStatementId(
        editingTx.statementId ??
          (resolvedCardId ? (statementsByCard[resolvedCardId]?.[0]?.id ?? '') : ''),
      );
      setCategoryId(editingTx.categoryId ?? '');
      return;
    }

    const defaultAccountId = activeAccounts[0]?.id ?? '';
    const secondAccountId = activeAccounts[1]?.id ?? '';
    const defaultCardId = activeCards[0]?.id ?? '';
    const defaultStatementId = defaultCardId
      ? (statementsByCard[defaultCardId]?.[0]?.id ?? '')
      : '';

    setFormType('expense');
    setExpenseSource(defaultAccountId ? 'account' : 'card');
    setDescription('');
    setAmountDisplay('R$ 0,00');
    setAmountCents(0);
    setOccurredOn(getTodayIsoLocal());
    setFinancialAccountId(defaultAccountId);
    setDestinationAccountId(secondAccountId);
    setCreditCardId(defaultCardId);
    setStatementId(defaultStatementId);
    setCategoryId('');
  }, [open, editingTx, activeAccounts, activeCards, statementsByCard]);

  function handleAmountChange(rawValue: string) {
    const unsigned = rawValue.replace(/-/g, '');
    const masked = maskBrlCurrencyInput(unsigned);
    setAmountDisplay(masked.formatted);
    setAmountCents(masked.cents);
  }

  function handleOriginAccountChange(nextId: string) {
    setFinancialAccountId(nextId);
    if (nextId && nextId === destinationAccountId) {
      setDestinationAccountId('');
    }
  }

  function handleFormCardChange(nextCardId: string) {
    setCreditCardId(nextCardId);
    const nextStatements = statementsByCard[nextCardId] ?? [];
    setStatementId(nextStatements[0]?.id ?? '');
  }

  function buildPayload(): TransactionWritePayload | string {
    if (!description.trim()) return 'Informe a descrição da transação.';
    if (amountCents <= 0) return 'Informe um valor maior que R$ 0,00.';
    if (!occurredOn) return 'Informe a data da transação.';

    const base = {
      description: description.trim(),
      amountCents,
      occurredOn,
    };

    if (formType === 'income') {
      if (!financialAccountId) return 'Selecione a conta financeira da receita.';
      return { ...base, type: 'income', financialAccountId, categoryId: categoryId || null };
    }

    if (formType === 'expense') {
      if (expenseSource === 'account') {
        if (!financialAccountId) return 'Selecione a conta financeira da despesa.';
        return {
          ...base,
          type: 'expense',
          financialAccountId,
          creditCardId: null,
          statementId: null,
          categoryId: categoryId || null,
        };
      }
      if (!creditCardId) return 'Selecione o cartão de crédito da despesa.';
      return {
        ...base,
        type: 'expense',
        financialAccountId: null,
        creditCardId,
        statementId: null,
        categoryId: categoryId || null,
      };
    }

    if (formType === 'transfer') {
      if (!financialAccountId || !destinationAccountId) {
        return 'Selecione a conta de origem e a conta de destino.';
      }
      if (financialAccountId === destinationAccountId) {
        return 'A conta de destino deve ser diferente da conta de origem.';
      }
      return {
        ...base,
        type: 'transfer',
        financialAccountId,
        destinationFinancialAccountId: destinationAccountId,
        categoryId: null,
      };
    }

    if (!financialAccountId || !statementId) {
      return 'Selecione a conta pagadora e a fatura.';
    }
    return {
      ...base,
      type: 'statement_payment',
      financialAccountId,
      statementId,
      categoryId: null,
    };
  }

  async function handleSave() {
    const payloadOrError = buildPayload();
    if (typeof payloadOrError === 'string') {
      setFormError(payloadOrError);
      return;
    }

    setIsSaving(true);
    setFormError(null);
    try {
      const saved = editingTx
        ? await updateTransaction(editingTx.id, payloadOrError, csrfToken)
        : await createTransaction(payloadOrError, csrfToken);

      const affectedCards = new Set<string>();
      if (editingTx?.creditCardId) affectedCards.add(editingTx.creditCardId);
      if (saved.creditCardId) affectedCards.add(saved.creditCardId);

      onClose();
      await onSaved(Array.from(affectedCards));
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Erro ao salvar transação.');
    } finally {
      setIsSaving(false);
    }
  }

  const showOriginAccount =
    formType === 'income' ||
    (formType === 'expense' && expenseSource === 'account') ||
    formType === 'transfer' ||
    formType === 'statement_payment';
  const showCreditCard =
    (formType === 'expense' && expenseSource === 'card') || formType === 'statement_payment';
  const showCategory = TRANSACTION_TYPE_META[formType].supportsCategory;

  return (
    <Dialog open={open} onOpenChange={(_ev, data) => !data.open && onClose()}>
      <DialogSurface className={sharedStyles.dialogSurface}>
        <DialogBody>
          <DialogTitle
            action={
              <Button
                appearance="subtle"
                aria-label="Fechar"
                icon={<DismissRegular />}
                onClick={onClose}
              />
            }
          >
            {editingTx ? 'Editar Transação' : 'Nova Transação'}
          </DialogTitle>
          <DialogContent>
            <div className={sharedStyles.formGrid}>
              {formError ? (
                <MessageBar intent="error">
                  <MessageBarBody>{formError}</MessageBarBody>
                </MessageBar>
              ) : null}

              <div className={sharedStyles.twoColGrid}>
                <Field label="Tipo de movimentação" required>
                  <Dropdown
                    className={sharedStyles.fullWidthControl}
                    value={TRANSACTION_TYPE_META[formType].label}
                    selectedOptions={[formType]}
                    onOptionSelect={(_ev, data) => {
                      if (data.optionValue) {
                        const nextType = data.optionValue as TransactionType;
                        setFormType(nextType);
                        if (nextType === 'transfer' && financialAccountId === destinationAccountId) {
                          setDestinationAccountId('');
                        }
                        setFormError(null);
                      }
                    }}
                  >
                    {TRANSACTION_TYPES.map((t) => (
                      <Option key={t} value={t} text={TRANSACTION_TYPE_META[t].label}>
                        {TRANSACTION_TYPE_META[t].label}
                      </Option>
                    ))}
                  </Dropdown>
                </Field>

                <Field label="Data" required>
                  <Input
                    className={sharedStyles.fullWidthControl}
                    type="date"
                    contentBefore={<CalendarRegular />}
                    value={occurredOn}
                    onChange={(_ev, data) => setOccurredOn(data.value)}
                  />
                </Field>
              </div>

              <Field label="Descrição" required>
                <Input
                  className={sharedStyles.fullWidthControl}
                  contentBefore={<EditRegular />}
                  value={description}
                  onChange={(_ev, data) => setDescription(data.value)}
                  placeholder="Ex.: Supermercado, Salário mensal, Pagamento fatura..."
                />
              </Field>

              <Field label="Valor (BRL)" required>
                <Input
                  className={sharedStyles.fullWidthControl}
                  contentBefore={<MoneyRegular />}
                  value={amountDisplay}
                  onChange={(_ev, data) => handleAmountChange(data.value)}
                />
              </Field>

              {formType === 'expense' ? (
                <Field label="Onde ocorreu a despesa?" required>
                  <RadioGroup
                    layout="horizontal"
                    value={expenseSource}
                    onChange={(_ev, data) => setExpenseSource(data.value as 'account' | 'card')}
                  >
                    <Radio value="account" label="Conta financeira" />
                    <Radio value="card" label="Cartão de crédito" />
                  </RadioGroup>
                </Field>
              ) : null}

              {showOriginAccount ? (
                <Field
                  label={
                    formType === 'transfer'
                      ? 'Conta de origem'
                      : formType === 'statement_payment'
                        ? 'Conta pagadora'
                        : 'Conta financeira'
                  }
                  required
                >
                  <Dropdown
                    className={sharedStyles.fullWidthControl}
                    placeholder="Selecione uma conta"
                    value={accountNameById.get(financialAccountId) ?? ''}
                    selectedOptions={financialAccountId ? [financialAccountId] : []}
                    onOptionSelect={(_ev, data) => handleOriginAccountChange(data.optionValue ?? '')}
                  >
                    {selectableAccounts.map((acc) => {
                      const label = acc.archivedAt ? `${acc.name} (Arquivada)` : acc.name;
                      return (
                        <Option key={acc.id} value={acc.id} text={label}>
                          {label} ({formatCentsBrl(acc.currentBalanceCents)})
                        </Option>
                      );
                    })}
                  </Dropdown>
                </Field>
              ) : null}

              {formType === 'transfer' ? (
                <Field label="Conta de destino" required>
                  <Dropdown
                    className={sharedStyles.fullWidthControl}
                    placeholder="Selecione a conta de destino"
                    value={accountNameById.get(destinationAccountId) ?? ''}
                    selectedOptions={destinationAccountId ? [destinationAccountId] : []}
                    onOptionSelect={(_ev, data) => setDestinationAccountId(data.optionValue ?? '')}
                  >
                    {selectableAccounts
                      .filter((acc) => acc.id !== financialAccountId)
                      .map((acc) => {
                        const label = acc.archivedAt ? `${acc.name} (Arquivada)` : acc.name;
                        return (
                          <Option key={acc.id} value={acc.id} text={label}>
                            {label} ({formatCentsBrl(acc.currentBalanceCents)})
                          </Option>
                        );
                      })}
                  </Dropdown>
                </Field>
              ) : null}

              {showCreditCard ? (
                <Field label="Cartão de crédito" required>
                  <Dropdown
                    className={sharedStyles.fullWidthControl}
                    placeholder="Selecione um cartão"
                    value={cardNameById.get(creditCardId) ?? ''}
                    selectedOptions={creditCardId ? [creditCardId] : []}
                    onOptionSelect={(_ev, data) => handleFormCardChange(data.optionValue ?? '')}
                  >
                    {selectableCards.map((card) => {
                      const label = card.archivedAt ? `${card.name} (Arquivado)` : card.name;
                      return (
                        <Option key={card.id} value={card.id} text={label}>
                          {label}
                        </Option>
                      );
                    })}
                  </Dropdown>
                </Field>
              ) : null}

              {formType === 'statement_payment' ? (
                <Field label="Fatura" required>
                  <Dropdown
                    className={sharedStyles.fullWidthControl}
                    placeholder="Selecione a fatura"
                    value={
                      statementId && statementById.has(statementId)
                        ? formatStatementLabel(statementById.get(statementId)!)
                        : ''
                    }
                    selectedOptions={statementId ? [statementId] : []}
                    onOptionSelect={(_ev, data) => setStatementId(data.optionValue ?? '')}
                  >
                    {formCardStatements.map((stmt) => {
                      const label = `${formatStatementLabel(stmt)} — Em aberto: ${formatCentsBrl(stmt.remainingBalanceCents)}`;
                      return (
                        <Option key={stmt.id} value={stmt.id} text={formatStatementLabel(stmt)}>
                          {label}
                        </Option>
                      );
                    })}
                  </Dropdown>
                </Field>
              ) : null}

              {showCategory ? (
                <Field label="Categoria">
                  <Dropdown
                    className={sharedStyles.fullWidthControl}
                    value={
                      categoryId
                        ? (categoryNameById.get(categoryId) ?? 'Sem categoria')
                        : 'Sem categoria'
                    }
                    selectedOptions={[categoryId]}
                    onOptionSelect={(_ev, data) => setCategoryId(data.optionValue ?? '')}
                  >
                    <Option value="" text="Sem categoria">
                      Sem categoria
                    </Option>
                    {selectableCategories.map((cat) => {
                      const label = cat.archivedAt ? `${cat.name} (Arquivada)` : cat.name;
                      return (
                        <Option key={cat.id} value={cat.id} text={label}>
                          {label}
                        </Option>
                      );
                    })}
                  </Dropdown>
                </Field>
              ) : null}
            </div>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              appearance="primary"
              icon={<CheckmarkRegular />}
              disabled={isSaving}
              onClick={() => void handleSave()}
            >
              {isSaving ? 'Salvando...' : 'Salvar transação'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
