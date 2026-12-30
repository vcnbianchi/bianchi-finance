import {
  DEFAULT_TIMEZONE,
  EXPENSE_ADJUSTMENT_KINDS,
  EXPENSE_ADJUSTMENT_KIND_LABELS,
  formatCentsForInput,
  formatIsoDateBr,
  formatMoneyCents,
  getTodayIsoDate,
  parseCurrencyInputToCents,
  type CreditCardDto,
  type ExpenseAdjustmentKind,
  type FinancialAccountDto,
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
  Dropdown,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Option,
  Spinner,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { useIdempotencyKey } from '../../../shared/hooks/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { FormField } from '../../../shared/ui/index.js';
import { useOptionalAuthUser } from '../../auth/index.js';
import { useCreateExpenseAdjustmentMutation, useExpenseAdjustmentsQuery } from '../hooks/useTransactions.js';

type AdjustmentDestination =
  { kind: 'original' } | { kind: 'account'; id: string } | { kind: 'card'; id: string } | { kind: 'none' };

function serializeAdjustmentDestination(dest: AdjustmentDestination): string {
  if (dest.kind === 'original') return 'original';
  if (dest.kind === 'none') return '';
  return `${dest.kind}:${dest.id}`;
}

function parseAdjustmentDestination(raw: string): AdjustmentDestination {
  if (raw === 'original') return { kind: 'original' };
  const sep = raw.indexOf(':');
  if (sep <= 0) return { kind: 'none' };
  const kind = raw.slice(0, sep);
  const id = raw.slice(sep + 1);
  if (!id) return { kind: 'none' };
  if (kind === 'account') return { kind: 'account', id };
  if (kind === 'card') return { kind: 'card', id };
  return { kind: 'none' };
}

const useStyles = makeStyles({
  summaryBox: {
    display: 'flex',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalM,
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
    borderRadius: tokens.borderRadiusMedium,
    backgroundColor: tokens.colorNeutralBackground2,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground1,
  },
  historyList: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    marginTop: tokens.spacingVerticalXXS,
  },
  historyItem: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}`,
    borderRadius: tokens.borderRadiusSmall,
    backgroundColor: tokens.colorNeutralBackground3,
    color: tokens.colorNeutralForeground1,
  },
});

const adjustmentFormSchema = z.object({
  kind: z.enum(EXPENSE_ADJUSTMENT_KINDS),
  description: z.string().trim().min(1, 'Informe uma descrição para o ajuste.').max(200),
  amountInput: z.string().refine((raw) => {
    const parsed = parseCurrencyInputToCents(raw);
    return parsed !== null && parsed > 0;
  }, 'Informe um valor válido maior que zero.'),
  occurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe uma data válida.'),
  destinationKey: z.string(),
});

type AdjustmentFormValues = z.infer<typeof adjustmentFormSchema>;

export interface ExpenseAdjustmentDialogProps {
  transaction: TransactionDto | null;
  accounts: FinancialAccountDto[];
  creditCards: CreditCardDto[];
  onClose: () => void;
  onSaved?: () => void;
}

export function ExpenseAdjustmentDialog({
  transaction,
  accounts,
  creditCards,
  onClose,
  onSaved,
}: ExpenseAdjustmentDialogProps) {
  const pageStyles = usePageStyles();
  const styles = useStyles();
  const user = useOptionalAuthUser();
  const userTimeZone = user?.timezone ?? DEFAULT_TIMEZONE;
  const idempotency = useIdempotencyKey();
  const adjustmentsQuery = useExpenseAdjustmentsQuery(transaction?.id ?? null);
  const createAdjustment = useCreateExpenseAdjustmentMutation();
  const [serverError, setServerError] = useState<string | null>(null);
  const initializedTxIdRef = useRef<string | null>(null);

  const activeAccounts = useMemo(() => accounts.filter((a) => !a.archivedAt), [accounts]);
  const activeCards = useMemo(() => creditCards.filter((c) => !c.archivedAt), [creditCards]);

  const {
    control,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<AdjustmentFormValues>({
    resolver: zodResolver(adjustmentFormSchema),
    defaultValues: {
      kind: 'refund',
      description: '',
      amountInput: '',
      occurredOn: getTodayIsoDate(userTimeZone),
      destinationKey: 'original',
    },
  });

  const kind = watch('kind');
  const destinationKey = watch('destinationKey');

  useEffect(() => {
    if (!transaction) {
      initializedTxIdRef.current = null;
      return;
    }
    if (initializedTxIdRef.current === transaction.id) return;
    initializedTxIdRef.current = transaction.id;

    idempotency.reset();

    const remaining =
      transaction.netAmountCents ??
      Math.max(
        0,
        transaction.amountCents - (transaction.refundedAmountCents ?? 0) - (transaction.reimbursedAmountCents ?? 0),
      );

    reset({
      kind: 'refund',
      description: `Estorno — ${transaction.description}`,
      amountInput: formatCentsForInput(remaining),
      occurredOn: getTodayIsoDate(userTimeZone),
      destinationKey: transaction.statementId || transaction.financialAccountId ? 'original' : '',
    });
    setServerError(null);
  }, [transaction, reset, idempotency, userTimeZone]);

  const adjustments = adjustmentsQuery.data;

  const totals = useMemo(() => {
    if (!transaction) return { refunded: 0, reimbursed: 0, remaining: 0 };
    const list = adjustments ?? [];
    const refunded = list.filter((a) => a.kind === 'refund').reduce((sum, a) => sum + a.amountCents, 0);
    const reimbursed = list.filter((a) => a.kind === 'reimbursement').reduce((sum, a) => sum + a.amountCents, 0);
    return {
      refunded,
      reimbursed,
      remaining: Math.max(0, transaction.amountCents - refunded - reimbursed),
    };
  }, [transaction, adjustments]);

  const parsedDestination = useMemo(() => parseAdjustmentDestination(destinationKey), [destinationKey]);

  const handleKindChange = (nextKind: ExpenseAdjustmentKind) => {
    setValue('kind', nextKind);
    setServerError(null);
    if (transaction) {
      setValue('description', `${EXPENSE_ADJUSTMENT_KIND_LABELS[nextKind]} — ${transaction.description}`);
    }
    if (nextKind === 'reimbursement') {
      const defaultAcc = transaction?.financialAccountId ?? activeAccounts[0]?.id ?? '';
      setValue(
        'destinationKey',
        serializeAdjustmentDestination(defaultAcc ? { kind: 'account', id: defaultAcc } : { kind: 'none' }),
      );
    } else {
      setValue('destinationKey', serializeAdjustmentDestination({ kind: 'original' }));
    }
  };

  const destinationLabel = useMemo(() => {
    if (parsedDestination.kind === 'original' && kind === 'refund') {
      return transaction?.statementId ? 'Mesma fatura do cartão original' : 'Mesma conta financeira original';
    }
    if (parsedDestination.kind === 'account') {
      return `Conta: ${accounts.find((a) => a.id === parsedDestination.id)?.name ?? 'Selecionada'}`;
    }
    if (parsedDestination.kind === 'card') {
      return `Cartão: ${creditCards.find((c) => c.id === parsedDestination.id)?.name ?? 'Selecionado'}`;
    }
    return 'Selecione o destino';
  }, [parsedDestination, kind, transaction, accounts, creditCards]);

  const onSubmit = handleSubmit(async (values) => {
    if (!transaction) return;
    const parsedCents = parseCurrencyInputToCents(values.amountInput);
    if (parsedCents === null || parsedCents <= 0) return;

    const destination = parseAdjustmentDestination(values.destinationKey);
    let financialAccountId: string | null = null;
    let creditCardId: string | null = null;
    let statementId: string | null = null;

    if (destination.kind === 'original' && values.kind === 'refund') {
      financialAccountId = transaction.financialAccountId;
      statementId = transaction.statementId;
    } else if (destination.kind === 'account') {
      financialAccountId = destination.id;
    } else if (destination.kind === 'card') {
      creditCardId = destination.id;
    }

    if (values.kind === 'reimbursement' && !financialAccountId) {
      setServerError('Selecione a conta financeira onde o reembolso foi recebido.');
      return;
    }

    setServerError(null);
    try {
      const payload = {
        kind: values.kind,
        description: values.description.trim(),
        amountCents: parsedCents,
        occurredOn: values.occurredOn,
        financialAccountId,
        creditCardId,
        statementId,
      };
      const idempotencyKey = idempotency.resolveKey({ transactionId: transaction.id, ...payload });
      await createAdjustment.mutateAsync({ transactionId: transaction.id, payload, idempotencyKey });
      idempotency.reset();
      onSaved?.();
      onClose();
    } catch (err) {
      setServerError(resolveApiErrorMessage(err, 'Não foi possível registrar o estorno/reembolso.'));
    }
  });

  return (
    <Dialog
      open={Boolean(transaction)}
      onOpenChange={(_, data) => {
        if (!data.open && !createAdjustment.isPending) onClose();
      }}
    >
      <DialogSurface className={pageStyles.dialogSurfaceWide}>
        <form onSubmit={(e) => void onSubmit(e)}>
          <DialogBody>
            <DialogTitle>Estorno / Reembolso da Despesa</DialogTitle>
            <DialogContent>
              {transaction ? (
                <div className={pageStyles.formGrid}>
                  {serverError ? (
                    <MessageBar intent="error">
                      <MessageBarBody>{serverError}</MessageBarBody>
                    </MessageBar>
                  ) : null}

                  {adjustmentsQuery.isError ? (
                    <MessageBar intent="warning">
                      <MessageBarBody>
                        {resolveApiErrorMessage(
                          adjustmentsQuery.error,
                          'Não foi possível carregar os ajustes já registrados.',
                        )}
                      </MessageBarBody>
                    </MessageBar>
                  ) : null}

                  <div className={styles.summaryBox}>
                    <span>
                      Bruto: <strong>{formatMoneyCents(transaction.amountCents, transaction.currencyCode)}</strong>
                    </span>
                    <span>
                      Estornado: <strong>{formatMoneyCents(totals.refunded, transaction.currencyCode)}</strong>
                    </span>
                    <span>
                      Reembolsado: <strong>{formatMoneyCents(totals.reimbursed, transaction.currencyCode)}</strong>
                    </span>
                    <span>
                      Líquido: <strong>{formatMoneyCents(totals.remaining, transaction.currencyCode)}</strong>
                    </span>
                  </div>

                  <MessageBar intent="info">
                    <MessageBarBody>
                      {kind === 'refund'
                        ? 'O estorno reduz o gasto líquido sem gerar receita, preserva o lançamento original na fatura/extrato e, em despesas compartilhadas, recalcula proporcionalmente as cotas.'
                        : 'O reembolso de terceiro externo entra no saldo da conta financeira escolhida e abate seu gasto líquido na categoria, sem inflar suas receitas.'}
                    </MessageBarBody>
                  </MessageBar>

                  {totals.remaining > 0 ? (
                    <>
                      <div className={pageStyles.twoColGrid}>
                        <Field label="Tipo de ajuste">
                          <Dropdown
                            className={pageStyles.fullWidthControl}
                            value={EXPENSE_ADJUSTMENT_KIND_LABELS[kind]}
                            selectedOptions={[kind]}
                            onOptionSelect={(_, data) => {
                              if (data.optionValue) {
                                handleKindChange(data.optionValue as ExpenseAdjustmentKind);
                              }
                            }}
                          >
                            {EXPENSE_ADJUSTMENT_KINDS.map((k) => (
                              <Option key={k} value={k}>
                                {EXPENSE_ADJUSTMENT_KIND_LABELS[k]}
                              </Option>
                            ))}
                          </Dropdown>
                        </Field>

                        <Controller
                          name="amountInput"
                          control={control}
                          render={({ field }) => (
                            <FormField label={`Valor (${transaction.currencyCode})`} error={errors.amountInput}>
                              <Input value={field.value} onChange={(_, data) => field.onChange(data.value)} />
                            </FormField>
                          )}
                        />
                      </div>

                      <Controller
                        name="description"
                        control={control}
                        render={({ field }) => (
                          <FormField label="Descrição" error={errors.description}>
                            <Input
                              value={field.value}
                              maxLength={200}
                              onChange={(_, data) => field.onChange(data.value)}
                            />
                          </FormField>
                        )}
                      />

                      <div className={pageStyles.twoColGrid}>
                        <Controller
                          name="occurredOn"
                          control={control}
                          render={({ field }) => (
                            <FormField label="Data" error={errors.occurredOn}>
                              <Input
                                type="date"
                                value={field.value}
                                onChange={(_, data) => field.onChange(data.value)}
                              />
                            </FormField>
                          )}
                        />

                        <Controller
                          name="destinationKey"
                          control={control}
                          render={({ field }) => (
                            <Field
                              label={
                                kind === 'refund' ? 'Onde o estorno foi creditado' : 'Conta financeira do reembolso'
                              }
                            >
                              <Dropdown
                                className={pageStyles.fullWidthControl}
                                value={destinationLabel}
                                selectedOptions={[field.value]}
                                onOptionSelect={(_, data) => {
                                  if (data.optionValue) field.onChange(data.optionValue);
                                }}
                              >
                                {kind === 'refund' && (transaction.statementId || transaction.financialAccountId) ? (
                                  <Option value="original">
                                    {transaction.statementId
                                      ? 'Mesma fatura do cartão original'
                                      : 'Mesma conta financeira original'}
                                  </Option>
                                ) : null}
                                {activeAccounts.map((acc) => (
                                  <Option key={acc.id} value={`account:${acc.id}`}>
                                    {`Conta: ${acc.name}`}
                                  </Option>
                                ))}
                                {kind === 'refund'
                                  ? activeCards.map((card) => (
                                      <Option key={card.id} value={`card:${card.id}`}>
                                        {`Cartão: ${card.name}`}
                                      </Option>
                                    ))
                                  : null}
                              </Dropdown>
                            </Field>
                          )}
                        />
                      </div>
                    </>
                  ) : (
                    <Body1>Esta despesa já foi integralmente estornada/reembolsada.</Body1>
                  )}

                  {adjustmentsQuery.isPending ? (
                    <Spinner size="tiny" label="Carregando histórico de ajustes..." />
                  ) : adjustments && adjustments.length > 0 ? (
                    <div className={styles.historyList}>
                      <span className={pageStyles.rowMeta}>Ajustes já registrados:</span>
                      {adjustments.map((adj) => (
                        <div key={adj.id} className={styles.historyItem}>
                          <span>
                            <strong>{EXPENSE_ADJUSTMENT_KIND_LABELS[adj.kind]}</strong> · {adj.description} (
                            {formatIsoDateBr(adj.occurredOn)})
                          </span>
                          <strong>-{formatMoneyCents(adj.amountCents, adj.currencyCode)}</strong>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </DialogContent>
            <DialogActions>
              <Button type="button" appearance="secondary" disabled={createAdjustment.isPending} onClick={onClose}>
                Fechar
              </Button>
              {totals.remaining > 0 ? (
                <Button type="submit" appearance="primary" disabled={createAdjustment.isPending}>
                  {createAdjustment.isPending ? 'Registrando...' : `Registrar ${EXPENSE_ADJUSTMENT_KIND_LABELS[kind]}`}
                </Button>
              ) : null}
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}
