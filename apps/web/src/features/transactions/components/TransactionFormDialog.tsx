import {
  DEFAULT_CURRENCY_CODE,
  DEFAULT_TIMEZONE,
  TRANSACTION_TYPES,
  formatMoneyCents,
  getTodayIsoDate,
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
  Input,
  MessageBar,
  MessageBarBody,
  Option,
  Radio,
  RadioGroup,
} from '@fluentui/react-components';
import { CalendarRegular, CheckmarkRegular, DismissRegular, EditRegular } from '@fluentui/react-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { useIdempotencyKey } from '../../../shared/hooks/index.js';
import {
  TRANSACTION_TYPE_META,
  formatStatementLabel,
  includeSelectedArchived,
  selectCurrentOpenStatement,
} from '../../../shared/model/financeMetadata.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { CurrencyInput, FormField } from '../../../shared/ui/index.js';
import { useOptionalAuthUser } from '../../auth/index.js';
import {
  useCreateInstallmentPurchaseMutation,
  useCreateTransactionMutation,
  useUpdateTransactionMutation,
} from '../hooks/useTransactions.js';
import {
  buildInstallmentPurchasePayload,
  buildTransactionPayload,
  createInitialTransactionFormValues,
  transactionFormSchema,
  type TransactionFormValues,
} from '../model/transactionFormModel.js';
import { InstallmentFieldsSection } from './InstallmentFieldsSection.js';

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
  const user = useOptionalAuthUser();
  const userTimeZone = user?.timezone ?? DEFAULT_TIMEZONE;
  const idempotency = useIdempotencyKey();
  const createTx = useCreateTransactionMutation();
  const updateTx = useUpdateTransactionMutation();
  const createInstallment = useCreateInstallmentPurchaseMutation();
  const [formError, setFormError] = useState<string | null>(null);
  const initializedKeyRef = useRef<string | null>(null);

  const isSaving = createTx.isPending || updateTx.isPending || createInstallment.isPending;

  const { control, handleSubmit, reset, watch, setValue } = useForm<TransactionFormValues>({
    resolver: zodResolver(transactionFormSchema),
    defaultValues: {
      type: 'expense',
      expenseSource: 'account',
      cardPaymentMode: 'single',
      installmentsInput: '2',
      description: '',
      amountCents: 0,
      occurredOn: getTodayIsoDate(userTimeZone),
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

  // Initialize once per open session / editing target so background refetches or 409 VERSION_CONFLICT
  // auto-invalidations never wipe unsaved edits, displayed error banners, or the Idempotency-Key.
  useEffect(() => {
    if (!open) {
      initializedKeyRef.current = null;
      return;
    }
    const targetKey = editingTx?.id ?? '__new__';
    if (initializedKeyRef.current === targetKey) return;
    initializedKeyRef.current = targetKey;

    idempotency.reset();
    setFormError(null);
    reset(
      createInitialTransactionFormValues({
        editingTx,
        activeAccounts,
        activeCards,
        statementsByCard,
        timeZone: userTimeZone,
      }),
    );
  }, [open, editingTx, activeAccounts, activeCards, statementsByCard, reset, idempotency, userTimeZone]);

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);

    try {
      if (isEditingInstallment && editingTx) {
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
        const installmentPayload = buildInstallmentPurchasePayload(values);
        if (typeof installmentPayload === 'string') {
          setFormError(installmentPayload);
          return;
        }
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

  const selectedCurrencyCode =
    editingTx?.currencyCode ??
    (showOriginAccount && financialAccountId
      ? accounts.find((a) => a.id === financialAccountId)?.currencyCode
      : undefined) ??
    (showCreditCard && creditCardId ? creditCards.find((c) => c.id === creditCardId)?.currencyCode : undefined) ??
    user?.defaultCurrencyCode ??
    DEFAULT_CURRENCY_CODE;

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
                      <FormField label="Tipo de movimentação" required>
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
                      </FormField>
                    )}
                  />

                  <Controller
                    name="occurredOn"
                    control={control}
                    render={({ field, fieldState }) => (
                      <FormField
                        label={isInstallmentMode ? 'Data da compra' : 'Data'}
                        required
                        error={fieldState.error}
                      >
                        <Input
                          className={pageStyles.fullWidthControl}
                          type="date"
                          disabled={isEditingInstallment}
                          contentBefore={<CalendarRegular />}
                          value={field.value}
                          onChange={(_, data) => field.onChange(data.value)}
                        />
                      </FormField>
                    )}
                  />
                </div>

                <Controller
                  name="description"
                  control={control}
                  render={({ field, fieldState }) => (
                    <FormField label="Descrição" required error={fieldState.error}>
                      <Input
                        className={pageStyles.fullWidthControl}
                        contentBefore={<EditRegular />}
                        value={field.value}
                        onChange={(_, data) => field.onChange(data.value)}
                        placeholder="Ex.: Supermercado, Notebook, Pagamento fatura..."
                      />
                    </FormField>
                  )}
                />

                <Controller
                  name="amountCents"
                  control={control}
                  render={({ field, fieldState }) => (
                    <FormField
                      label={
                        isInstallmentMode
                          ? `Valor total da compra (${selectedCurrencyCode})`
                          : `Valor (${selectedCurrencyCode})`
                      }
                      required
                      error={fieldState.error}
                    >
                      <CurrencyInput
                        className={pageStyles.fullWidthControl}
                        disabled={isEditingInstallment}
                        currencyCode={selectedCurrencyCode}
                        cents={field.value}
                        onCentsChange={field.onChange}
                      />
                    </FormField>
                  )}
                />

                {formType === 'expense' && !isEditingInstallment ? (
                  <Controller
                    name="expenseSource"
                    control={control}
                    render={({ field }) => (
                      <FormField label="Onde ocorreu a despesa?" required>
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
                      </FormField>
                    )}
                  />
                ) : null}

                {canConfigureInstallments ? (
                  <InstallmentFieldsSection
                    control={control}
                    cardPaymentMode={cardPaymentMode}
                    installmentsInput={installmentsInput}
                    amountCents={amountCents}
                  />
                ) : null}

                {showOriginAccount ? (
                  <Controller
                    name="financialAccountId"
                    control={control}
                    render={({ field }) => (
                      <FormField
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
                                {label} ({formatMoneyCents(acc.currentBalanceCents, acc.currencyCode)})
                              </Option>
                            );
                          })}
                        </Dropdown>
                      </FormField>
                    )}
                  />
                ) : null}

                {formType === 'transfer' ? (
                  <Controller
                    name="destinationAccountId"
                    control={control}
                    render={({ field }) => (
                      <FormField label="Conta de destino" required>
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
                                  {label} ({formatMoneyCents(acc.currentBalanceCents, acc.currencyCode)})
                                </Option>
                              );
                            })}
                        </Dropdown>
                      </FormField>
                    )}
                  />
                ) : null}

                {showCreditCard ? (
                  <Controller
                    name="creditCardId"
                    control={control}
                    render={({ field }) => (
                      <FormField label="Cartão de crédito" required>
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
                      </FormField>
                    )}
                  />
                ) : null}

                {formType === 'statement_payment' ? (
                  <Controller
                    name="statementId"
                    control={control}
                    render={({ field }) => (
                      <FormField label="Fatura" required>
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
                            const label = `${formatStatementLabel(stmt)} — Em aberto: ${formatMoneyCents(stmt.remainingBalanceCents, stmt.currencyCode)}`;
                            return (
                              <Option key={stmt.id} value={stmt.id} text={formatStatementLabel(stmt)}>
                                {label}
                              </Option>
                            );
                          })}
                        </Dropdown>
                      </FormField>
                    )}
                  />
                ) : null}

                {showCategory ? (
                  <Controller
                    name="categoryId"
                    control={control}
                    render={({ field }) => (
                      <FormField label="Categoria">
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
                      </FormField>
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
