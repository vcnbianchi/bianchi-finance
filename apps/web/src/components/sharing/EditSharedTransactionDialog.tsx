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
  type SharedTransactionViewDto,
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
  mergeClasses,
} from '@fluentui/react-components';
import { useEffect, useMemo, useState } from 'react';
import { AuthApiError } from '../../services/authClient.js';
import { updateSharedTransactionFields } from '../../services/sharingClient.js';
import { useLedgerPageStyles } from '../../styles/ledgerPageStyles.js';

export type EditableSharedTransaction =
  | SharedTransactionOwnerViewDto
  | SharedTransactionFullParticipantViewDto;

const useStyles = makeStyles({
  wideDialog: {
    maxWidth: '640px',
  },
  shareRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '10px',
    fontSize: '13px',
  },
});

interface EditSharedTransactionDialogProps {
  target: EditableSharedTransaction | null;
  csrfToken: string | null;
  onClose: () => void;
  onSaved: (updated: SharedTransactionViewDto) => void;
}

export function EditSharedTransactionDialog({
  target,
  csrfToken,
  onClose,
  onSaved,
}: EditSharedTransactionDialogProps) {
  const sharedStyles = useLedgerPageStyles();
  const styles = useStyles();

  const [description, setDescription] = useState('');
  const [totalAmountInput, setTotalAmountInput] = useState('');
  const [splitRule, setSplitRule] = useState<SplitRule>('equal');
  const [remainderIndex, setRemainderIndex] = useState(0);
  const [fixedInputs, setFixedInputs] = useState<Record<string, string>>({});
  const [percentInputs, setPercentInputs] = useState<Record<string, string>>({});
  const [splitDirty, setSplitDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isOwner = target?.viewerRole === 'owner';

  useEffect(() => {
    if (!target) return;
    setDescription(target.description);
    setTotalAmountInput(formatCentsForInput(target.totalAmountCents));
    setSplitRule(target.splitRule);
    setRemainderIndex(0);
    setSplitDirty(false);
    setError(null);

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

    setFixedInputs(fixed);
    setPercentInputs(percents);
  }, [target]);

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
      const parsed = target.participants.map((p) =>
        parseBrlInputToCents(fixedInputs[p.shareId] ?? ''),
      );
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

    const parsedBps = target.participants.map((p) =>
      parsePercentToBps(percentInputs[p.shareId] ?? ''),
    );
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

  const handleSave = async () => {
    if (!target) return;
    const trimmedDesc = description.trim();
    if (!trimmedDesc) {
      setError('A descrição compartilhada é obrigatória.');
      return;
    }

    if (isOwner && effectiveTotalCents <= 0) {
      setError('Informe um valor total válido maior que zero.');
      return;
    }

    const shouldSendSplit = splitDirty || splitRule !== target.splitRule || totalChanged;
    if (shouldSendSplit && !computed.valid) {
      setError('A soma das cotas em centavos deve fechar exatamente no valor total.');
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const updated = await updateSharedTransactionFields(
        target.id,
        {
          description: trimmedDesc,
          ...(totalChanged ? { totalAmountCents: effectiveTotalCents } : {}),
          ...(shouldSendSplit
            ? {
                splitRule,
                shares: target.participants.map((p, idx) => ({
                  shareId: p.shareId,
                  shareAmountCents: computed.cents[idx]!,
                  sharePercentageBps: computed.bps[idx] ?? null,
                })),
              }
            : {}),
        },
        csrfToken,
      );
      onSaved(updated);
      onClose();
    } catch (err) {
      setError(
        err instanceof AuthApiError
          ? err.message
          : 'Não foi possível atualizar os campos compartilhados.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog
      open={Boolean(target)}
      onOpenChange={(_e, data) => {
        if (!data.open && !isSaving) onClose();
      }}
    >
      <DialogSurface className={mergeClasses(sharedStyles.dialogSurface, styles.wideDialog)}>
        <DialogBody>
          <DialogTitle>Editar transação compartilhada</DialogTitle>
          <DialogContent>
            {target && (
              <div className={sharedStyles.formGrid}>
                {error && (
                  <MessageBar intent="error">
                    <MessageBarBody>{error}</MessageBarBody>
                  </MessageBar>
                )}

                {hasAcceptedOthers && (
                  <MessageBar intent="info">
                    <MessageBarBody>
                      Alterar o valor total ou a divisão após o aceite colocará os participantes
                      afetados em <strong>reconfirmação pendente</strong>, mantendo o saldo
                      anterior deles até novo aceite.
                    </MessageBarBody>
                  </MessageBar>
                )}

                <Field label="Descrição compartilhada">
                  <Input value={description} onChange={(_e, data) => setDescription(data.value)} />
                </Field>

                {isOwner ? (
                  <Field label="Valor total da transação (BRL)">
                    <Input
                      value={totalAmountInput}
                      onChange={(_e, data) => {
                        setTotalAmountInput(data.value);
                        setSplitDirty(true);
                        setError(null);
                      }}
                    />
                  </Field>
                ) : (
                  <Body1>
                    Valor total: <strong>{formatCentsBrl(target.totalAmountCents)}</strong> (apenas
                    o proprietário pode alterar o valor total)
                  </Body1>
                )}

                {target.participants.length >= 2 && (
                  <>
                    <div className={sharedStyles.twoColGrid}>
                      <Field label="Regra de divisão">
                        <Dropdown
                          className={sharedStyles.fullWidthControl}
                          value={SPLIT_RULE_LABELS[splitRule]}
                          selectedOptions={[splitRule]}
                          onOptionSelect={(_e, data) => {
                            if (data.optionValue) {
                              setSplitRule(data.optionValue as SplitRule);
                              setSplitDirty(true);
                              setError(null);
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

                      {splitRule !== 'fixed_amount' && (
                        <Field label="Sobra de centavos para">
                          <Dropdown
                            className={sharedStyles.fullWidthControl}
                            value={
                              target.participants[remainderIndex]?.displayName ??
                              target.participants[0]?.displayName ??
                              ''
                            }
                            selectedOptions={[String(remainderIndex)]}
                            onOptionSelect={(_e, data) => {
                              if (data.optionValue !== undefined) {
                                setRemainderIndex(Number(data.optionValue));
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
                    </div>

                    {target.participants.map((p, idx) => (
                      <div key={p.shareId}>
                        {splitRule === 'equal' ? (
                          <div className={styles.shareRow}>
                            <span>
                              {p.displayName} ({PARTICIPANT_ROLE_LABELS[p.role]})
                            </span>
                            <strong>
                              {computed.cents[idx] !== undefined
                                ? formatCentsBrl(computed.cents[idx]!)
                                : '—'}
                            </strong>
                          </div>
                        ) : splitRule === 'fixed_amount' ? (
                          <Field
                            label={`Cota de ${p.displayName} (${PARTICIPANT_ROLE_LABELS[p.role]}) — BRL`}
                          >
                            <Input
                              value={fixedInputs[p.shareId] ?? ''}
                              onChange={(_e, data) => {
                                setFixedInputs((prev) => ({ ...prev, [p.shareId]: data.value }));
                                setSplitDirty(true);
                              }}
                            />
                          </Field>
                        ) : (
                          <Field
                            label={`Percentual de ${p.displayName} (${PARTICIPANT_ROLE_LABELS[p.role]}) — ${
                              computed.cents[idx] !== undefined
                                ? formatCentsBrl(computed.cents[idx]!)
                                : '—'
                            }`}
                          >
                            <Input
                              value={percentInputs[p.shareId] ?? ''}
                              onChange={(_e, data) => {
                                setPercentInputs((prev) => ({
                                  ...prev,
                                  [p.shareId]: data.value,
                                }));
                                setSplitDirty(true);
                              }}
                            />
                          </Field>
                        )}
                      </div>
                    ))}

                    {(splitDirty || splitRule !== target.splitRule || totalChanged) &&
                      !computed.valid && (
                        <MessageBar intent="warning">
                          <MessageBarBody>
                            {splitRule === 'fixed_amount'
                              ? `Diferença para fechar o total: ${formatCentsBrl(computed.diffCents)}.`
                              : 'Os percentuais devem somar exatamente 100,00%.'}
                          </MessageBarBody>
                        </MessageBar>
                      )}
                  </>
                )}
              </div>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" disabled={isSaving} onClick={onClose}>
              Cancelar
            </Button>
            <Button
              appearance="primary"
              disabled={
                isSaving ||
                ((splitDirty || splitRule !== target?.splitRule || totalChanged) && !computed.valid)
              }
              onClick={() => void handleSave()}
            >
              {isSaving ? 'Salvando...' : 'Salvar alterações'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
