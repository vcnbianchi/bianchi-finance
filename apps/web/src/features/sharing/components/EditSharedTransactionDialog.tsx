import {
  PARTICIPANT_ROLE_LABELS,
  SPLIT_RULES,
  SPLIT_RULE_LABELS,
  calculateEqualSplitCents,
  calculatePercentageSplitCents,
  formatCentsBrl,
  formatCentsForInput,
  parseBrlInputToCents,
  parsePercentToBps,
  validateExactSplitSum,
  type SharedTransactionFullParticipantViewDto,
  type SharedTransactionOwnerViewDto,
  type SplitRule,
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
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { useUpdateSharedFieldsMutation } from '../hooks/useSharing.js';

export type EditableSharedTransaction = SharedTransactionOwnerViewDto | SharedTransactionFullParticipantViewDto;

const useStyles = makeStyles({
  shareRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    fontSize: tokens.fontSizeBase200,
    color: tokens.colorNeutralForeground1,
  },
});

interface EditSharedFormValues {
  description: string;
  totalAmountInput: string;
  splitRule: SplitRule;
  remainderIndex: number;
  fixedInputs: Record<string, string>;
  percentInputs: Record<string, string>;
}

export interface EditSharedTransactionDialogProps {
  target: EditableSharedTransaction | null;
  onClose: () => void;
  onSaved: () => void;
}

export function EditSharedTransactionDialog({ target, onClose, onSaved }: EditSharedTransactionDialogProps) {
  const pageStyles = usePageStyles();
  const styles = useStyles();
  const updateSharedMutation = useUpdateSharedFieldsMutation();
  const [splitDirty, setSplitDirty] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const isOwner = target?.viewerRole === 'owner';

  const { control, handleSubmit, reset, watch, setValue } = useForm<EditSharedFormValues>({
    defaultValues: {
      description: '',
      totalAmountInput: '',
      splitRule: 'equal',
      remainderIndex: 0,
      fixedInputs: {},
      percentInputs: {},
    },
  });

  const totalAmountInput = watch('totalAmountInput');
  const splitRule = watch('splitRule');
  const remainderIndex = watch('remainderIndex');
  const fixedInputs = watch('fixedInputs');
  const percentInputs = watch('percentInputs');

  useEffect(() => {
    if (!target) return;
    const fixed: Record<string, string> = {};
    const percents: Record<string, string> = {};
    const count = Math.max(1, target.participants.length);
    const defaultPctBps = Math.floor(10000 / count);
    const pctRemainder = 10000 - defaultPctBps * count;

    target.participants.forEach((p, idx) => {
      fixed[p.shareId] = formatCentsForInput(p.shareAmountCents);
      const bps = p.sharePercentageBps ?? (idx === 0 ? defaultPctBps + pctRemainder : defaultPctBps);
      percents[p.shareId] = (bps / 100).toFixed(2).replace('.', ',');
    });

    reset({
      description: target.description,
      totalAmountInput: formatCentsForInput(target.totalAmountCents),
      splitRule: target.splitRule,
      remainderIndex: 0,
      fixedInputs: fixed,
      percentInputs: percents,
    });
    setSplitDirty(false);
    setServerError(null);
  }, [target, reset]);

  const effectiveTotalCents = useMemo(() => {
    if (!target) return 0;
    if (!isOwner) return target.totalAmountCents;
    const parsed = parseBrlInputToCents(totalAmountInput);
    return parsed !== null && parsed > 0 ? parsed : 0;
  }, [target, isOwner, totalAmountInput]);

  const totalChanged = Boolean(target && isOwner && effectiveTotalCents !== target.totalAmountCents);

  const computed = useMemo(() => {
    if (!target || effectiveTotalCents <= 0) {
      return { valid: false, cents: [] as number[], bps: [] as (number | null)[], diffCents: 0 };
    }
    const total = effectiveTotalCents;
    const count = target.participants.length;
    if (count === 1) {
      return { valid: true, cents: [total], bps: [null], diffCents: 0 };
    }
    const safeRemainder = remainderIndex < count ? remainderIndex : 0;

    if (splitRule === 'equal') {
      if (total < count) {
        return { valid: false, cents: [], bps: [], diffCents: total };
      }
      try {
        const cents = calculateEqualSplitCents(total, count, safeRemainder);
        return { valid: true, cents, bps: cents.map(() => null), diffCents: 0 };
      } catch {
        return { valid: false, cents: [], bps: [], diffCents: total };
      }
    }

    if (splitRule === 'fixed_amount') {
      const parsed = target.participants.map((p) => parseBrlInputToCents(fixedInputs[p.shareId] ?? ''));
      if (parsed.some((c) => c === null)) {
        return { valid: false, cents: [], bps: [], diffCents: total };
      }
      const cents = parsed as number[];
      const sum = cents.reduce((a, b) => a + b, 0);
      return {
        valid: validateExactSplitSum(total, cents),
        cents,
        bps: cents.map(() => null),
        diffCents: total - sum,
      };
    }

    const parsedBps = target.participants.map((p) => parsePercentToBps(percentInputs[p.shareId] ?? ''));
    if (parsedBps.some((b) => b === null)) {
      return { valid: false, cents: [], bps: [], diffCents: total };
    }
    const allBps = parsedBps as number[];
    try {
      const cents = calculatePercentageSplitCents(total, allBps, safeRemainder);
      return { valid: true, cents, bps: allBps, diffCents: 0 };
    } catch {
      return { valid: false, cents: [], bps: allBps, diffCents: total };
    }
  }, [target, effectiveTotalCents, splitRule, remainderIndex, fixedInputs, percentInputs]);

  const hasAcceptedOthers = useMemo(() => {
    if (!target) return false;
    return target.participants.some(
      (p) =>
        p.shareId !== target.myShare.id &&
        (p.invitationStatus === 'accepted' || p.invitationStatus === 'pending_reconfirmation'),
    );
  }, [target]);

  const onSubmit = handleSubmit(async (values) => {
    if (!target) return;
    const trimmedDesc = values.description.trim();
    if (!trimmedDesc) {
      setServerError('A descrição compartilhada é obrigatória.');
      return;
    }

    if (isOwner && effectiveTotalCents <= 0) {
      setServerError('Informe um valor total válido maior que zero.');
      return;
    }

    const shouldSendSplit = splitDirty || values.splitRule !== target.splitRule || totalChanged;
    if (shouldSendSplit && !computed.valid) {
      setServerError('A soma das cotas em centavos deve fechar exatamente no valor total.');
      return;
    }

    setServerError(null);
    try {
      await updateSharedMutation.mutateAsync({
        transactionId: target.id,
        payload: {
          description: trimmedDesc,
          expectedVersion: target.version,
          ...(totalChanged ? { totalAmountCents: effectiveTotalCents } : {}),
          ...(shouldSendSplit
            ? {
                splitRule: values.splitRule,
                shares: target.participants.map((p, idx) => ({
                  shareId: p.shareId,
                  shareAmountCents: computed.cents[idx]!,
                  sharePercentageBps: computed.bps[idx] ?? null,
                })),
              }
            : {}),
        },
      });
      onSaved();
      onClose();
    } catch (err) {
      setServerError(resolveApiErrorMessage(err, 'Não foi possível atualizar os campos compartilhados.'));
    }
  });

  const isSplitModified = splitDirty || splitRule !== target?.splitRule || totalChanged;

  return (
    <Dialog
      open={Boolean(target)}
      onOpenChange={(_, data) => {
        if (!data.open && !updateSharedMutation.isPending) onClose();
      }}
    >
      <DialogSurface className={pageStyles.dialogSurfaceWide}>
        <form onSubmit={(e) => void onSubmit(e)}>
          <DialogBody>
            <DialogTitle>Editar transação compartilhada</DialogTitle>
            <DialogContent>
              {target ? (
                <div className={pageStyles.formGrid}>
                  {serverError ? (
                    <MessageBar intent="error">
                      <MessageBarBody>{serverError}</MessageBarBody>
                    </MessageBar>
                  ) : null}

                  {hasAcceptedOthers ? (
                    <MessageBar intent="info">
                      <MessageBarBody>
                        Alterar o valor total ou a divisão após o aceite colocará os participantes afetados em{' '}
                        <strong>reconfirmação pendente</strong>, mantendo o saldo anterior deles até novo aceite.
                      </MessageBarBody>
                    </MessageBar>
                  ) : null}

                  <Controller
                    name="description"
                    control={control}
                    render={({ field }) => (
                      <Field label="Descrição compartilhada">
                        <Input value={field.value} onChange={(_, data) => field.onChange(data.value)} />
                      </Field>
                    )}
                  />

                  {isOwner ? (
                    <Controller
                      name="totalAmountInput"
                      control={control}
                      render={({ field }) => (
                        <Field label="Valor total da transação (BRL)">
                          <Input
                            value={field.value}
                            onChange={(_, data) => {
                              field.onChange(data.value);
                              setSplitDirty(true);
                              setServerError(null);
                            }}
                          />
                        </Field>
                      )}
                    />
                  ) : (
                    <Body1>
                      Valor total: <strong>{formatCentsBrl(target.totalAmountCents)}</strong> (apenas o proprietário
                      pode alterar o valor total)
                    </Body1>
                  )}

                  {target.participants.length >= 2 ? (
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
                                    setSplitDirty(true);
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
                                    target.participants[field.value]?.displayName ??
                                    target.participants[0]?.displayName ??
                                    ''
                                  }
                                  selectedOptions={[String(field.value)]}
                                  onOptionSelect={(_, data) => {
                                    if (data.optionValue !== undefined) {
                                      field.onChange(Number(data.optionValue));
                                      setSplitDirty(true);
                                    }
                                  }}
                                >
                                  {target.participants.map((p, idx) => (
                                    <Option key={p.shareId} value={String(idx)}>
                                      {`${p.displayName} (${PARTICIPANT_ROLE_LABELS[p.role]})`}
                                    </Option>
                                  ))}
                                </Dropdown>
                              </Field>
                            )}
                          />
                        ) : null}
                      </div>

                      {target.participants.map((p, idx) => (
                        <div key={p.shareId}>
                          {splitRule === 'equal' ? (
                            <div className={styles.shareRow}>
                              <span>
                                {p.displayName} ({PARTICIPANT_ROLE_LABELS[p.role]})
                              </span>
                              <strong>
                                {computed.cents[idx] !== undefined ? formatCentsBrl(computed.cents[idx]!) : '—'}
                              </strong>
                            </div>
                          ) : splitRule === 'fixed_amount' ? (
                            <Field label={`Cota de ${p.displayName} (${PARTICIPANT_ROLE_LABELS[p.role]}) — BRL`}>
                              <Input
                                value={fixedInputs[p.shareId] ?? ''}
                                onChange={(_, data) => {
                                  setValue('fixedInputs', { ...fixedInputs, [p.shareId]: data.value });
                                  setSplitDirty(true);
                                }}
                              />
                            </Field>
                          ) : (
                            <Field
                              label={`Percentual de ${p.displayName} (${PARTICIPANT_ROLE_LABELS[p.role]}) — ${
                                computed.cents[idx] !== undefined ? formatCentsBrl(computed.cents[idx]!) : '—'
                              }`}
                            >
                              <Input
                                value={percentInputs[p.shareId] ?? ''}
                                onChange={(_, data) => {
                                  setValue('percentInputs', { ...percentInputs, [p.shareId]: data.value });
                                  setSplitDirty(true);
                                }}
                              />
                            </Field>
                          )}
                        </div>
                      ))}

                      {isSplitModified && !computed.valid ? (
                        <MessageBar intent="warning">
                          <MessageBarBody>
                            {splitRule === 'fixed_amount'
                              ? `Diferença para fechar o total: ${formatCentsBrl(computed.diffCents)}.`
                              : 'Os percentuais devem somar exatamente 100,00%.'}
                          </MessageBarBody>
                        </MessageBar>
                      ) : null}
                    </>
                  ) : null}
                </div>
              ) : null}
            </DialogContent>
            <DialogActions>
              <Button type="button" appearance="secondary" disabled={updateSharedMutation.isPending} onClick={onClose}>
                Cancelar
              </Button>
              <Button
                type="submit"
                appearance="primary"
                disabled={updateSharedMutation.isPending || (isSplitModified && !computed.valid)}
              >
                {updateSharedMutation.isPending ? 'Salvando...' : 'Salvar alterações'}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}
