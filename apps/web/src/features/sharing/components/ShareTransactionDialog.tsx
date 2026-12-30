import {
  INVITABLE_PARTICIPANT_ROLES,
  PARTICIPANT_ROLE_LABELS,
  SPLIT_RULES,
  SPLIT_RULE_LABELS,
  VISIBILITY_SCOPES,
  VISIBILITY_SCOPE_LABELS,
  calculateEqualSplitCents,
  calculatePercentageSplitCents,
  formatCentsBrl,
  formatCentsForInput,
  parseBrlInputToCents,
  parsePercentToBps,
  validateExactSplitSum,
  type InvitableParticipantRole,
  type SplitRule,
  type TransactionDto,
  type VisibilityScope,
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
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { AddRegular, DeleteRegular } from '@fluentui/react-icons';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { useIdempotencyKey } from '../../../shared/hooks/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { useShareTransactionMutation } from '../hooks/useSharing.js';

const useStyles = makeStyles({
  participantCard: {
    backgroundColor: tokens.colorNeutralBackground2,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    padding: tokens.spacingHorizontalM,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
  },
  participantGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
    gap: tokens.spacingHorizontalS,
    alignItems: 'end',
  },
  summaryLine: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground1,
  },
});

interface ParticipantFormItem {
  email: string;
  role: InvitableParticipantRole;
  visibilityScope: VisibilityScope;
  fixedAmountInput: string;
  percentInput: string;
}

interface ShareFormValues {
  splitRule: SplitRule;
  remainderIndex: number;
  ownerFixedInput: string;
  ownerPercentInput: string;
  participants: ParticipantFormItem[];
}

export interface ShareTransactionDialogProps {
  transaction: TransactionDto | null;
  onClose: () => void;
  onShared?: () => void;
}

export function ShareTransactionDialog({ transaction, onClose, onShared }: ShareTransactionDialogProps) {
  const pageStyles = usePageStyles();
  const styles = useStyles();
  const shareMutation = useShareTransactionMutation();
  const idempotency = useIdempotencyKey();
  const [serverError, setServerError] = useState<string | null>(null);

  const { control, handleSubmit, reset, watch, setValue } = useForm<ShareFormValues>({
    defaultValues: {
      splitRule: 'equal',
      remainderIndex: 0,
      ownerFixedInput: '0,00',
      ownerPercentInput: '50',
      participants: [
        {
          email: '',
          role: 'viewer',
          visibilityScope: 'full',
          fixedAmountInput: '0,00',
          percentInput: '50',
        },
      ],
    },
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'participants' });
  const splitRule = watch('splitRule');
  const remainderIndex = watch('remainderIndex');
  const ownerFixedInput = watch('ownerFixedInput');
  const ownerPercentInput = watch('ownerPercentInput');
  const watchedParticipants = watch('participants');

  const isAmountTooSmall = transaction !== null && transaction.amountCents < 2;

  useEffect(() => {
    idempotency.reset();
    if (!transaction) return;

    if (transaction.amountCents < 2) {
      reset({
        splitRule: 'equal',
        remainderIndex: 0,
        ownerFixedInput: formatCentsForInput(transaction.amountCents),
        ownerPercentInput: '50',
        participants: [
          {
            email: '',
            role: 'viewer',
            visibilityScope: 'full',
            fixedAmountInput: '0,00',
            percentInput: '50',
          },
        ],
      });
      setServerError('O valor mínimo para compartilhar uma transação é R$ 0,02 (1 centavo por participante).');
      return;
    }

    const equal = calculateEqualSplitCents(transaction.amountCents, 2, 0);
    reset({
      splitRule: 'equal',
      remainderIndex: 0,
      ownerFixedInput: formatCentsForInput(equal[0]!),
      ownerPercentInput: '50',
      participants: [
        {
          email: '',
          role: 'viewer',
          visibilityScope: 'full',
          fixedAmountInput: formatCentsForInput(equal[1]!),
          percentInput: '50',
        },
      ],
    });
    setServerError(null);
  }, [transaction, reset, idempotency]);

  const totalCount = 1 + watchedParticipants.length;
  const safeRemainderIndex = remainderIndex < totalCount ? remainderIndex : 0;

  const computedShares = useMemo(() => {
    if (!transaction || isAmountTooSmall || watchedParticipants.length === 0) {
      return { valid: false, cents: [] as number[], bps: [] as (number | null)[], diffCents: 0 };
    }
    const total = transaction.amountCents;

    if (splitRule === 'equal') {
      try {
        const cents = calculateEqualSplitCents(total, totalCount, safeRemainderIndex);
        return { valid: true, cents, bps: cents.map(() => null), diffCents: 0 };
      } catch {
        return { valid: false, cents: [], bps: [], diffCents: total };
      }
    }

    if (splitRule === 'fixed_amount') {
      const parsedOwner = parseBrlInputToCents(ownerFixedInput);
      const parsedParts = watchedParticipants.map((p) => parseBrlInputToCents(p.fixedAmountInput));
      if (parsedOwner === null || parsedParts.some((c) => c === null)) {
        return { valid: false, cents: [], bps: [], diffCents: total };
      }
      const cents = [parsedOwner, ...(parsedParts as number[])];
      const sum = cents.reduce((a, b) => a + b, 0);
      return {
        valid: validateExactSplitSum(total, cents),
        cents,
        bps: cents.map(() => null),
        diffCents: total - sum,
      };
    }

    const ownerBps = parsePercentToBps(ownerPercentInput);
    const partBps = watchedParticipants.map((p) => parsePercentToBps(p.percentInput));
    if (ownerBps === null || partBps.some((b) => b === null)) {
      return { valid: false, cents: [], bps: [], diffCents: total };
    }
    const allBps = [ownerBps, ...(partBps as number[])];
    try {
      const cents = calculatePercentageSplitCents(total, allBps, safeRemainderIndex);
      return { valid: true, cents, bps: allBps, diffCents: 0 };
    } catch {
      return { valid: false, cents: [], bps: allBps, diffCents: total };
    }
  }, [
    transaction,
    isAmountTooSmall,
    splitRule,
    totalCount,
    safeRemainderIndex,
    ownerFixedInput,
    ownerPercentInput,
    watchedParticipants,
  ]);

  const remainderOptions = [
    { index: 0, label: 'Você (Proprietário)' },
    ...watchedParticipants.map((p, idx) => ({
      index: idx + 1,
      label: p.email.trim() || `Participante #${idx + 1}`,
    })),
  ];

  const onSubmit = handleSubmit(async (values) => {
    if (!transaction || isAmountTooSmall) return;
    if (!computedShares.valid) {
      setServerError('A soma das cotas em centavos deve fechar exatamente no valor total da transação.');
      return;
    }

    setServerError(null);
    try {
      const payload = {
        splitRule: values.splitRule,
        ownerShareAmountCents: computedShares.cents[0]!,
        ownerSharePercentageBps: computedShares.bps[0] ?? null,
        participants: values.participants.map((p, index) => ({
          email: p.email.trim(),
          role: p.role,
          visibilityScope: p.role === 'editor' ? ('full' as const) : p.visibilityScope,
          shareAmountCents: computedShares.cents[index + 1]!,
          sharePercentageBps: computedShares.bps[index + 1] ?? null,
        })),
      };
      const idempotencyKey = idempotency.resolveKey({ transactionId: transaction.id, ...payload });
      await shareMutation.mutateAsync({ transactionId: transaction.id, payload, idempotencyKey });
      idempotency.reset();
      onShared?.();
      onClose();
    } catch (err) {
      setServerError(resolveApiErrorMessage(err, 'Não foi possível compartilhar a transação.'));
    }
  });

  return (
    <Dialog
      open={Boolean(transaction)}
      onOpenChange={(_, data) => {
        if (!data.open && !shareMutation.isPending) onClose();
      }}
    >
      <DialogSurface className={pageStyles.dialogSurfaceWide}>
        <form onSubmit={(e) => void onSubmit(e)}>
          <DialogBody>
            <DialogTitle>Compartilhar transação</DialogTitle>
            <DialogContent>
              {transaction ? (
                <div className={pageStyles.formGrid}>
                  <Body1>
                    <strong>{transaction.description}</strong> — Valor total:{' '}
                    <strong>{formatCentsBrl(transaction.amountCents)}</strong>
                  </Body1>

                  {serverError ? (
                    <MessageBar intent="error">
                      <MessageBarBody>{serverError}</MessageBarBody>
                    </MessageBar>
                  ) : null}

                  {!isAmountTooSmall ? (
                    <>
                      <div className={pageStyles.twoColGrid}>
                        <Controller
                          name="splitRule"
                          control={control}
                          render={({ field }) => (
                            <Field label="Regra de divisão">
                              <Dropdown
                                className={pageStyles.fullWidthControl}
                                value={SPLIT_RULE_LABELS[field.value]}
                                selectedOptions={[field.value]}
                                onOptionSelect={(_, data) => {
                                  if (data.optionValue) {
                                    field.onChange(data.optionValue as SplitRule);
                                    setServerError(null);
                                  }
                                }}
                              >
                                {SPLIT_RULES.map((rule) => (
                                  <Option key={rule} value={rule}>
                                    {SPLIT_RULE_LABELS[rule]}
                                  </Option>
                                ))}
                              </Dropdown>
                            </Field>
                          )}
                        />

                        {splitRule !== 'fixed_amount' ? (
                          <Controller
                            name="remainderIndex"
                            control={control}
                            render={({ field }) => (
                              <Field label="Sobra de centavos para">
                                <Dropdown
                                  className={pageStyles.fullWidthControl}
                                  value={
                                    remainderOptions.find((o) => o.index === safeRemainderIndex)?.label ??
                                    'Você (Proprietário)'
                                  }
                                  selectedOptions={[String(safeRemainderIndex)]}
                                  onOptionSelect={(_, data) => {
                                    if (data.optionValue !== undefined) {
                                      field.onChange(Number(data.optionValue));
                                    }
                                  }}
                                >
                                  {remainderOptions.map((opt) => (
                                    <Option key={opt.index} value={String(opt.index)}>
                                      {opt.label}
                                    </Option>
                                  ))}
                                </Dropdown>
                              </Field>
                            )}
                          />
                        ) : null}
                      </div>

                      <div className={styles.participantCard}>
                        <div className={styles.summaryLine}>
                          <strong>Sua cota (Proprietário)</strong>
                          <span>
                            {computedShares.cents[0] !== undefined ? formatCentsBrl(computedShares.cents[0]) : '—'}
                          </span>
                        </div>
                        {splitRule === 'fixed_amount' ? (
                          <Controller
                            name="ownerFixedInput"
                            control={control}
                            render={({ field }) => (
                              <Field label="Seu valor (BRL)">
                                <Input value={field.value} onChange={(_, data) => field.onChange(data.value)} />
                              </Field>
                            )}
                          />
                        ) : null}
                        {splitRule === 'percentage' ? (
                          <Controller
                            name="ownerPercentInput"
                            control={control}
                            render={({ field }) => (
                              <Field label="Seu percentual (%)">
                                <Input value={field.value} onChange={(_, data) => field.onChange(data.value)} />
                              </Field>
                            )}
                          />
                        ) : null}
                      </div>

                      {fields.map((fieldItem, index) => {
                        const currentRole = watchedParticipants[index]?.role ?? 'viewer';
                        return (
                          <div key={fieldItem.id} className={styles.participantCard}>
                            <div className={styles.summaryLine}>
                              <strong>Participante #{index + 1}</strong>
                              <span>
                                {computedShares.cents[index + 1] !== undefined
                                  ? formatCentsBrl(computedShares.cents[index + 1]!)
                                  : '—'}
                              </span>
                            </div>

                            <div className={styles.participantGrid}>
                              <Controller
                                name={`participants.${index}.email`}
                                control={control}
                                render={({ field }) => (
                                  <Field label="E-mail do convidado">
                                    <Input
                                      type="email"
                                      placeholder="pessoa@exemplo.com"
                                      value={field.value}
                                      onChange={(_, data) => field.onChange(data.value)}
                                    />
                                  </Field>
                                )}
                              />

                              <Controller
                                name={`participants.${index}.role`}
                                control={control}
                                render={({ field }) => (
                                  <Field label="Papel">
                                    <Dropdown
                                      className={pageStyles.fullWidthControl}
                                      value={PARTICIPANT_ROLE_LABELS[field.value]}
                                      selectedOptions={[field.value]}
                                      onOptionSelect={(_, data) => {
                                        const nextRole = data.optionValue as InvitableParticipantRole | undefined;
                                        if (!nextRole) return;
                                        field.onChange(nextRole);
                                        if (nextRole === 'editor') {
                                          setValue(`participants.${index}.visibilityScope`, 'full');
                                        }
                                      }}
                                    >
                                      {INVITABLE_PARTICIPANT_ROLES.map((role) => (
                                        <Option key={role} value={role}>
                                          {PARTICIPANT_ROLE_LABELS[role]}
                                        </Option>
                                      ))}
                                    </Dropdown>
                                  </Field>
                                )}
                              />

                              {currentRole === 'viewer' ? (
                                <Controller
                                  name={`participants.${index}.visibilityScope`}
                                  control={control}
                                  render={({ field }) => (
                                    <Field label="Visibilidade">
                                      <Dropdown
                                        className={pageStyles.fullWidthControl}
                                        value={VISIBILITY_SCOPE_LABELS[field.value]}
                                        selectedOptions={[field.value]}
                                        onOptionSelect={(_, data) => {
                                          const nextScope = data.optionValue as VisibilityScope | undefined;
                                          if (nextScope) field.onChange(nextScope);
                                        }}
                                      >
                                        {VISIBILITY_SCOPES.map((scope) => (
                                          <Option key={scope} value={scope}>
                                            {VISIBILITY_SCOPE_LABELS[scope]}
                                          </Option>
                                        ))}
                                      </Dropdown>
                                    </Field>
                                  )}
                                />
                              ) : null}

                              {splitRule === 'fixed_amount' ? (
                                <Controller
                                  name={`participants.${index}.fixedAmountInput`}
                                  control={control}
                                  render={({ field }) => (
                                    <Field label="Valor (BRL)">
                                      <Input value={field.value} onChange={(_, data) => field.onChange(data.value)} />
                                    </Field>
                                  )}
                                />
                              ) : null}

                              {splitRule === 'percentage' ? (
                                <Controller
                                  name={`participants.${index}.percentInput`}
                                  control={control}
                                  render={({ field }) => (
                                    <Field label="Percentual (%)">
                                      <Input value={field.value} onChange={(_, data) => field.onChange(data.value)} />
                                    </Field>
                                  )}
                                />
                              ) : null}
                            </div>

                            {fields.length > 1 ? (
                              <div>
                                <Button
                                  type="button"
                                  appearance="subtle"
                                  size="small"
                                  icon={<DeleteRegular />}
                                  className={pageStyles.dangerMenuItem}
                                  onClick={() => remove(index)}
                                >
                                  Remover participante
                                </Button>
                              </div>
                            ) : null}
                          </div>
                        );
                      })}

                      <div>
                        <Button
                          type="button"
                          appearance="secondary"
                          size="small"
                          icon={<AddRegular />}
                          onClick={() =>
                            append({
                              email: '',
                              role: 'viewer',
                              visibilityScope: 'full',
                              fixedAmountInput: '0,00',
                              percentInput: '0',
                            })
                          }
                        >
                          Adicionar participante
                        </Button>
                      </div>

                      {!computedShares.valid ? (
                        <MessageBar intent="warning">
                          <MessageBarBody>
                            {splitRule === 'fixed_amount'
                              ? `Diferença pendente para fechar o total: ${formatCentsBrl(computedShares.diffCents)}.`
                              : 'Verifique os valores ou percentuais para que a soma feche exatamente em 100% / valor total.'}
                          </MessageBarBody>
                        </MessageBar>
                      ) : null}
                    </>
                  ) : null}
                </div>
              ) : null}
            </DialogContent>
            <DialogActions>
              <Button type="button" appearance="secondary" disabled={shareMutation.isPending} onClick={onClose}>
                Cancelar
              </Button>
              <Button
                type="submit"
                appearance="primary"
                disabled={shareMutation.isPending || isAmountTooSmall || !computedShares.valid}
              >
                {shareMutation.isPending ? 'Compartilhando...' : 'Enviar convites'}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}
