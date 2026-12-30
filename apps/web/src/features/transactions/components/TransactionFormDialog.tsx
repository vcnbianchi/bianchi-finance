import {
  MAX_INSTALLMENTS,
  MIN_INSTALLMENTS,
  TRANSACTION_TYPES,
  formatCentsBrl,
  splitInstallmentCents,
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
  NumberSymbolRegular,
} from '@fluentui/react-icons';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { useIdempotencyKey } from '../../../shared/hooks/index.js';
import {
  TRANSACTION_TYPE_META,
  formatStatementLabel,
  getTodayIsoLocal,
  includeSelectedArchived,
  selectCurrentOpenStatement,
  validateInstallmentInputs,
} from '../../../shared/model/financeMetadata.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { CurrencyInput } from '../../../shared/ui/index.js';
import type { TransactionWritePayload } from '../api/transactionsApi.js';
import {
  useCreateInstallmentPurchaseMutation,
  useCreateTransactionMutation,
  useUpdateTransactionMutation,
} from '../hooks/useTransactions.js';

interface TransactionFormValues {
  type: TransactionType;
  expenseSource: 'account' | 'card';
  cardPaymentMode: 'single' | 'installment';
  installmentsInput: string;
  description: string;
  amountCents: number;
  occurredOn: string;
  financialAccountId: string;
  destinationAccountId: string;
  creditCardId: string;
  statementId: string;
  categoryId: string;
}

export interface TransactionFormDialogProps {
  open: boolean;
  editingTx: TransactionDto | null;
  accounts: FinancialAccountDto[];
  creditCards: CreditCardDto[];
  categories: CategoryDto[];
  statementsByCard: Record<string, StatementDto[]>;
  statementById: Map<string, StatementDto>;
  onClose: () => void;
  onSaved?: () => void;
}

function buildTransactionPayload(values: TransactionFormValues): TransactionWritePayload | string {
  const description = values.description.trim();
  if (!description) return 'Informe a descrição da transação.';
  if (values.amountCents <= 0) return 'Informe um valor maior que R$ 0,00.';
  if (!values.occurredOn) return 'Informe a data da transação.';

  const base = {
    description,
    amountCents: values.amountCents,
    occurredOn: values.occurredOn,
  };

  if (values.type === 'income') {
    if (!values.financialAccountId) return 'Selecione a conta financeira da receita.';
    return {
      ...base,
      type: 'income',
      financialAccountId: values.financialAccountId,
      categoryId: values.categoryId || null,
    };
  }

  if (values.type === 'expense') {
    if (values.expenseSource === 'account') {
      if (!values.financialAccountId) return 'Selecione a conta financeira da despesa.';
      return {
        ...base,
        type: 'expense',
        financialAccountId: values.financialAccountId,
        creditCardId: null,
        statementId: null,
        categoryId: values.categoryId || null,
      };
    }
    if (!values.creditCardId) return 'Selecione o cartão de crédito da despesa.';
    return {
      ...base,
      type: 'expense',
      financialAccountId: null,
      creditCardId: values.creditCardId,
      statementId: null,
      categoryId: values.categoryId || null,
    };
  }

  if (values.type === 'transfer') {
    if (!values.financialAccountId || !values.destinationAccountId) {
      return 'Selecione a conta de origem e a conta de destino.';
    }
    if (values.financialAccountId === values.destinationAccountId) {
      return 'A conta de destino deve ser diferente da conta de origem.';
    }
    return {
      ...base,
      type: 'transfer',
      financialAccountId: values.financialAccountId,
      destinationFinancialAccountId: values.destinationAccountId,
      categoryId: null,
    };
  }

  if (!values.financialAccountId || !values.statementId) {
    return 'Selecione a conta pagadora e a fatura.';
  }
  return {
    ...base,
    type: 'statement_payment',
    financialAccountId: values.financialAccountId,
    statementId: values.statementId,
    categoryId: null,
  };
}

export function TransactionFormDialog({
  open,
  editingTx,
  accounts,
  creditCards,
  categories,
  statementsByCard,
  statementById,
  onClose,
  onSaved,
}: TransactionFormDialogProps) {
  const pageStyles = usePageStyles();
  const idempotency = useIdempotencyKey();
  const createTx = useCreateTransactionMutation();
  const updateTx = useUpdateTransactionMutation();
  const createInstallment = useCreateInstallmentPurchaseMutation();
  const [formError, setFormError] = useState<string | null>(null);

  const isSaving = createTx.isPending || updateTx.isPending || createInstallment.isPending;

  const { control, handleSubmit, reset, watch, setValue } = useForm<TransactionFormValues>({
    defaultValues: {
      type: 'expense',
      expenseSource: 'account',
      cardPaymentMode: 'single',
      installmentsInput: '2',
      description: '',
      amountCents: 0,
      occurredOn: getTodayIsoLocal(),
      financialAccountId: '',
      destinationAccountId: '',
      creditCardId: '',
      statementId: '',
      categoryId: '',
    },
  });

  const formType = watch('type');
  const expenseSource = watch('expenseSource');
  const cardPaymentMode = watch('cardPaymentMode');
  const installmentsInput = watch('installmentsInput');
  const amountCents = watch('amountCents');
  const financialAccountId = watch('financialAccountId');
  const destinationAccountId = watch('destinationAccountId');
  const creditCardId = watch('creditCardId');
  const categoryId = watch('categoryId');

  const activeAccounts = useMemo(() => accounts.filter((a) => a.archivedAt === null), [accounts]);
  const activeCards = useMemo(() => creditCards.filter((c) => c.archivedAt === null), [creditCards]);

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

  const isEditingInstallment = Boolean(editingTx?.installmentPurchaseId);
  const canConfigureInstallments = !editingTx && formType === 'expense' && expenseSource === 'card';
  const isInstallmentMode = canConfigureInstallments && cardPaymentMode === 'installment';
  const parsedInstallments = Number(installmentsInput);

  const installmentPreviewText = useMemo(() => {
    if (!isInstallmentMode) return null;
    const validationError = validateInstallmentInputs(amountCents, parsedInstallments);
    if (validationError) return validationError;

    const parts = splitInstallmentCents(amountCents, parsedInstallments);
    const first = parts[0]!;
    const regular = parts[1]!;
    if (first === regular) {
      return `${parsedInstallments}x de ${formatCentsBrl(regular)} = ${formatCentsBrl(amountCents)}`;
    }
    const remainder = first - regular;
    return `1ª parcela de ${formatCentsBrl(first)} + ${parsedInstallments - 1}x de ${formatCentsBrl(regular)} = ${formatCentsBrl(amountCents)} (resto de ${formatCentsBrl(remainder)} na 1ª parcela)`;
  }, [isInstallmentMode, parsedInstallments, amountCents]);

  useEffect(() => {
    if (!open) return;
    idempotency.reset();
    setFormError(null);

    if (editingTx) {
      const resolvedCardId = editingTx.creditCardId ?? activeCards[0]?.id ?? '';
      const currentStmt = resolvedCardId ? selectCurrentOpenStatement(statementsByCard[resolvedCardId] ?? []) : null;
      reset({
        type: editingTx.type,
        expenseSource: editingTx.type === 'expense' && editingTx.statementId ? 'card' : 'account',
        cardPaymentMode: 'single',
        installmentsInput: '2',
        description: editingTx.description,
        amountCents: editingTx.amountCents,
        occurredOn: editingTx.occurredOn,
        financialAccountId: editingTx.financialAccountId ?? activeAccounts[0]?.id ?? '',
        destinationAccountId: editingTx.destinationFinancialAccountId ?? '',
        creditCardId: resolvedCardId,
        statementId: editingTx.statementId ?? currentStmt?.id ?? '',
        categoryId: editingTx.categoryId ?? '',
      });
      return;
    }

    const defaultAccountId = activeAccounts[0]?.id ?? '';
    const secondAccountId = activeAccounts[1]?.id ?? '';
    const defaultCardId = activeCards[0]?.id ?? '';
    const defaultStatement = defaultCardId ? selectCurrentOpenStatement(statementsByCard[defaultCardId] ?? []) : null;

    reset({
      type: 'expense',
      expenseSource: defaultAccountId ? 'account' : 'card',
      cardPaymentMode: 'single',
      installmentsInput: '2',
      description: '',
      amountCents: 0,
      occurredOn: getTodayIsoLocal(),
      financialAccountId: defaultAccountId,
      destinationAccountId: secondAccountId,
      creditCardId: defaultCardId,
      statementId: defaultStatement?.id ?? '',
      categoryId: '',
    });
  }, [open, editingTx, activeAccounts, activeCards, statementsByCard, reset, idempotency]);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);

    try {
      if (isEditingInstallment && editingTx) {
        if (!values.description.trim()) {
          setFormError('Informe a descrição da transação.');
          return;
        }
        await updateTx.mutateAsync({
          id: editingTx.id,
          payload: {
            description: values.description.trim(),
            categoryId: values.categoryId || null,
            expectedVersion: editingTx.version,
          },
          previousCardId: editingTx.creditCardId,
        });
      } else if (isInstallmentMode) {
        if (!values.description.trim()) {
          setFormError('Informe a descrição da compra parcelada.');
          return;
        }
        if (!values.occurredOn) {
          setFormError('Informe a data da compra.');
          return;
        }
        if (!values.creditCardId) {
          setFormError('Selecione o cartão de crédito.');
          return;
        }
        const instCount = Number(values.installmentsInput);
        const installmentError = validateInstallmentInputs(values.amountCents, instCount);
        if (installmentError) {
          setFormError(installmentError);
          return;
        }
        const installmentPayload = {
          description: values.description.trim(),
          totalAmountCents: values.amountCents,
          totalInstallments: instCount,
          purchaseDate: values.occurredOn,
          creditCardId: values.creditCardId,
          categoryId: values.categoryId || null,
        };
        const idempotencyKey = idempotency.resolveKey({ kind: 'installment', ...installmentPayload });
        await createInstallment.mutateAsync({ payload: installmentPayload, idempotencyKey });
      } else {
        const payloadOrError = buildTransactionPayload(values);
        if (typeof payloadOrError === 'string') {
          setFormError(payloadOrError);
          return;
        }
        if (editingTx) {
          await updateTx.mutateAsync({
            id: editingTx.id,
            payload: { ...payloadOrError, expectedVersion: editingTx.version },
            previousCardId: editingTx.creditCardId,
          });
        } else {
          const idempotencyKey = idempotency.resolveKey({ kind: 'transaction', ...payloadOrError });
          await createTx.mutateAsync({ payload: payloadOrError, idempotencyKey });
        }
      }

      idempotency.reset();
      onClose();
      onSaved?.();
    } catch (error) {
      setFormError(resolveApiErrorMessage(error, 'Erro ao salvar transação.'));
    }
  });

  const showOriginAccount =
    formType === 'income' ||
    (formType === 'expense' && expenseSource === 'account') ||
    formType === 'transfer' ||
    formType === 'statement_payment';
  const showCreditCard = (formType === 'expense' && expenseSource === 'card') || formType === 'statement_payment';
  const showCategory = TRANSACTION_TYPE_META[formType].supportsCategory;

  return (
    <Dialog open={open} onOpenChange={(_, data) => !data.open && !isSaving && onClose()}>
      <DialogSurface className={pageStyles.dialogSurface}>
        <form onSubmit={(e) => void onSubmit(e)}>
          <DialogBody>
            <DialogTitle
              action={
                <Button
                  type="button"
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
              <div className={pageStyles.formGrid}>
                {formError ? (
                  <MessageBar intent="error">
                    <MessageBarBody>{formError}</MessageBarBody>
                  </MessageBar>
                ) : null}

                {isEditingInstallment ? (
                  <MessageBar intent="info">
                    <MessageBarBody>
                      Esta é a Parcela {editingTx?.installmentNumber}/{editingTx?.totalInstallments} de uma compra
                      parcelada. Apenas descrição e categoria podem ser alteradas aqui.
                    </MessageBarBody>
                  </MessageBar>
                ) : null}

                <div className={pageStyles.twoColGrid}>
                  <Controller
                    name="type"
                    control={control}
                    render={({ field }) => (
                      <Field label="Tipo de movimentação" required>
                        <Dropdown
                          className={pageStyles.fullWidthControl}
                          disabled={isEditingInstallment}
                          value={TRANSACTION_TYPE_META[field.value].label}
                          selectedOptions={[field.value]}
                          onOptionSelect={(_, data) => {
                            if (data.optionValue) {
                              const nextType = data.optionValue as TransactionType;
                              field.onChange(nextType);
                              setValue('cardPaymentMode', 'single');
                              if (nextType === 'transfer' && financialAccountId === destinationAccountId) {
                                setValue('destinationAccountId', '');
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
                    )}
                  />

                  <Controller
                    name="occurredOn"
                    control={control}
                    render={({ field }) => (
                      <Field label={isInstallmentMode ? 'Data da compra' : 'Data'} required>
                        <Input
                          className={pageStyles.fullWidthControl}
                          type="date"
                          disabled={isEditingInstallment}
                          contentBefore={<CalendarRegular />}
                          value={field.value}
                          onChange={(_, data) => field.onChange(data.value)}
                        />
                      </Field>
                    )}
                  />
                </div>

                <Controller
                  name="description"
                  control={control}
                  render={({ field }) => (
                    <Field label="Descrição" required>
                      <Input
                        className={pageStyles.fullWidthControl}
                        contentBefore={<EditRegular />}
                        value={field.value}
                        onChange={(_, data) => field.onChange(data.value)}
                        placeholder="Ex.: Supermercado, Notebook, Pagamento fatura..."
                      />
                    </Field>
                  )}
                />

                <Controller
                  name="amountCents"
                  control={control}
                  render={({ field }) => (
                    <Field label={isInstallmentMode ? 'Valor total da compra (BRL)' : 'Valor (BRL)'} required>
                      <CurrencyInput
                        className={pageStyles.fullWidthControl}
                        disabled={isEditingInstallment}
                        cents={field.value}
                        onCentsChange={field.onChange}
                      />
                    </Field>
                  )}
                />

                {formType === 'expense' && !isEditingInstallment ? (
                  <Controller
                    name="expenseSource"
                    control={control}
                    render={({ field }) => (
                      <Field label="Onde ocorreu a despesa?" required>
                        <RadioGroup
                          layout="horizontal"
                          value={field.value}
                          onChange={(_, data) => {
                            const nextSource = data.value as 'account' | 'card';
                            field.onChange(nextSource);
                            if (nextSource === 'account') {
                              setValue('cardPaymentMode', 'single');
                            }
                          }}
                        >
                          <Radio value="account" label="Conta financeira" />
                          <Radio value="card" label="Cartão de crédito" />
                        </RadioGroup>
                      </Field>
                    )}
                  />
                ) : null}

                {canConfigureInstallments ? (
                  <>
                    <Controller
                      name="cardPaymentMode"
                      control={control}
                      render={({ field }) => (
                        <Field label="Forma de pagamento no cartão" required>
                          <RadioGroup
                            layout="horizontal"
                            value={field.value}
                            onChange={(_, data) => field.onChange(data.value as 'single' | 'installment')}
                          >
                            <Radio value="single" label="À vista (1x)" />
                            <Radio value="installment" label="Parcelado" />
                          </RadioGroup>
                        </Field>
                      )}
                    />

                    {cardPaymentMode === 'installment' ? (
                      <>
                        <Controller
                          name="installmentsInput"
                          control={control}
                          render={({ field }) => (
                            <Field label="Número de parcelas" required>
                              <Input
                                className={pageStyles.fullWidthControl}
                                type="number"
                                min={MIN_INSTALLMENTS}
                                max={MAX_INSTALLMENTS}
                                contentBefore={<NumberSymbolRegular />}
                                value={field.value}
                                onChange={(_, data) => field.onChange(data.value)}
                              />
                            </Field>
                          )}
                        />

                        {installmentPreviewText ? (
                          <MessageBar intent="info">
                            <MessageBarBody>{installmentPreviewText}</MessageBarBody>
                          </MessageBar>
                        ) : null}
                      </>
                    ) : null}
                  </>
                ) : null}

                {showOriginAccount ? (
                  <Controller
                    name="financialAccountId"
                    control={control}
                    render={({ field }) => (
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
                          className={pageStyles.fullWidthControl}
                          placeholder="Selecione uma conta"
                          value={accountNameById.get(field.value) ?? ''}
                          selectedOptions={field.value ? [field.value] : []}
                          onOptionSelect={(_, data) => {
                            const nextId = data.optionValue ?? '';
                            field.onChange(nextId);
                            if (nextId && nextId === destinationAccountId) {
                              setValue('destinationAccountId', '');
                            }
                          }}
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
                    )}
                  />
                ) : null}

                {formType === 'transfer' ? (
                  <Controller
                    name="destinationAccountId"
                    control={control}
                    render={({ field }) => (
                      <Field label="Conta de destino" required>
                        <Dropdown
                          className={pageStyles.fullWidthControl}
                          placeholder="Selecione a conta de destino"
                          value={accountNameById.get(field.value) ?? ''}
                          selectedOptions={field.value ? [field.value] : []}
                          onOptionSelect={(_, data) => field.onChange(data.optionValue ?? '')}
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
                    )}
                  />
                ) : null}

                {showCreditCard ? (
                  <Controller
                    name="creditCardId"
                    control={control}
                    render={({ field }) => (
                      <Field label="Cartão de crédito" required>
                        <Dropdown
                          className={pageStyles.fullWidthControl}
                          disabled={isEditingInstallment}
                          placeholder="Selecione um cartão"
                          value={cardNameById.get(field.value) ?? ''}
                          selectedOptions={field.value ? [field.value] : []}
                          onOptionSelect={(_, data) => {
                            const nextCardId = data.optionValue ?? '';
                            field.onChange(nextCardId);
                            const currentStmt = selectCurrentOpenStatement(statementsByCard[nextCardId] ?? []);
                            setValue('statementId', currentStmt?.id ?? '');
                          }}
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
                    )}
                  />
                ) : null}

                {formType === 'statement_payment' ? (
                  <Controller
                    name="statementId"
                    control={control}
                    render={({ field }) => (
                      <Field label="Fatura" required>
                        <Dropdown
                          className={pageStyles.fullWidthControl}
                          placeholder="Selecione a fatura"
                          value={
                            field.value && statementById.has(field.value)
                              ? formatStatementLabel(statementById.get(field.value)!)
                              : ''
                          }
                          selectedOptions={field.value ? [field.value] : []}
                          onOptionSelect={(_, data) => field.onChange(data.optionValue ?? '')}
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
                    )}
                  />
                ) : null}

                {showCategory ? (
                  <Controller
                    name="categoryId"
                    control={control}
                    render={({ field }) => (
                      <Field label="Categoria">
                        <Dropdown
                          className={pageStyles.fullWidthControl}
                          value={field.value ? (categoryNameById.get(field.value) ?? 'Sem categoria') : 'Sem categoria'}
                          selectedOptions={[field.value]}
                          onOptionSelect={(_, data) => field.onChange(data.optionValue ?? '')}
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
                    )}
                  />
                ) : null}
              </div>
            </DialogContent>
            <DialogActions>
              <Button type="button" appearance="secondary" onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" appearance="primary" icon={<CheckmarkRegular />} disabled={isSaving}>
                {isSaving ? 'Salvando...' : isInstallmentMode ? 'Salvar compra parcelada' : 'Salvar transação'}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}
