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
  mergeClasses,
} from '@fluentui/react-components';
import { AddRegular, DeleteRegular } from '@fluentui/react-icons';
import { useEffect, useMemo, useState } from 'react';
import { AuthApiError } from '../../services/authClient.js';
import { shareTransaction } from '../../services/sharingClient.js';
import { useLedgerPageStyles } from '../../styles/ledgerPageStyles.js';

const useStyles = makeStyles({
  wideDialog: {
    maxWidth: '680px',
  },
  participantCard: {
    backgroundColor: '#FAFAFA',
    border: '1px solid #E0E0E0',
    borderRadius: '6px',
    padding: '12px',
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
  },
  participantGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
    gap: '10px',
    alignItems: 'end',
  },
  summaryLine: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '8px',
    fontSize: '13px',
    color: '#242424',
  },
});

interface ParticipantDraft {
  key: string;
  email: string;
  role: InvitableParticipantRole;
  visibilityScope: VisibilityScope;
  fixedAmountInput: string;
  percentInput: string;
}

interface ShareTransactionDialogProps {
  transaction: TransactionDto | null;
  csrfToken: string | null;
  onClose: () => void;
  onShared: () => void;
}

export function ShareTransactionDialog({
  transaction,
  csrfToken,
  onClose,
  onShared,
}: ShareTransactionDialogProps) {
  const sharedStyles = useLedgerPageStyles();
  const styles = useStyles();

  const [splitRule, setSplitRule] = useState<SplitRule>('equal');
  const [remainderIndex, setRemainderIndex] = useState(0);
  const [ownerFixedInput, setOwnerFixedInput] = useState('');
  const [ownerPercentInput, setOwnerPercentInput] = useState('50');
  const [participants, setParticipants] = useState<ParticipantDraft[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isAmountTooSmall = transaction !== null && transaction.amountCents < 2;

  useEffect(() => {
    if (!transaction) return;
    setSplitRule('equal');
    setRemainderIndex(0);
    setOwnerPercentInput('50');
    if (transaction.amountCents < 2) {
      setOwnerFixedInput(formatCentsForInput(transaction.amountCents));
      setParticipants([
        {
          key: 'p-1',
          email: '',
          role: 'viewer',
          visibilityScope: 'full',
          fixedAmountInput: '0,00',
          percentInput: '50',
        },
      ]);
      setError('O valor mínimo para compartilhar uma transação é R$ 0,02 (1 centavo por participante).');
      return;
    }

    const equal = calculateEqualSplitCents(transaction.amountCents, 2, 0);
    setOwnerFixedInput(formatCentsForInput(equal[0]!));
    setParticipants([
      {
        key: 'p-1',
        email: '',
        role: 'viewer',
        visibilityScope: 'full',
        fixedAmountInput: formatCentsForInput(equal[1]!),
        percentInput: '50',
      },
    ]);
    setError(null);
  }, [transaction]);

  const totalCount = 1 + participants.length;
  const safeRemainderIndex = remainderIndex < totalCount ? remainderIndex : 0;

  const computedShares = useMemo(() => {
    if (!transaction || isAmountTooSmall || participants.length === 0) {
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
      const parsedParts = participants.map((p) => parseBrlInputToCents(p.fixedAmountInput));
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
    const partBps = participants.map((p) => parsePercentToBps(p.percentInput));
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
    participants,
  ]);

  const handleAddParticipant = () => {
    setParticipants((prev) => [
      ...prev,
      {
        key: `p-${Date.now()}-${prev.length + 1}`,
        email: '',
        role: 'viewer',
        visibilityScope: 'full',
        fixedAmountInput: '0,00',
        percentInput: '0',
      },
    ]);
  };

  const handleRemoveParticipant = (key: string) => {
    setParticipants((prev) => (prev.length <= 1 ? prev : prev.filter((p) => p.key !== key)));
  };

  const handleSubmit = async () => {
    if (!transaction || isAmountTooSmall) return;
    if (!computedShares.valid) {
      setError('A soma das cotas em centavos deve fechar exatamente no valor total da transação.');
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      await shareTransaction(
        transaction.id,
        {
          splitRule,
          ownerShareAmountCents: computedShares.cents[0]!,
          ownerSharePercentageBps: computedShares.bps[0] ?? null,
          participants: participants.map((p, index) => ({
            email: p.email.trim(),
            role: p.role,
            visibilityScope: p.role === 'editor' ? 'full' : p.visibilityScope,
            shareAmountCents: computedShares.cents[index + 1]!,
            sharePercentageBps: computedShares.bps[index + 1] ?? null,
          })),
        },
        csrfToken,
      );
      onShared();
      onClose();
    } catch (err) {
      setError(
        err instanceof AuthApiError
          ? err.message
          : 'Não foi possível compartilhar a transação.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const remainderOptions = [
    { index: 0, label: 'Você (Proprietário)' },
    ...participants.map((p, idx) => ({
      index: idx + 1,
      label: p.email.trim() || `Participante #${idx + 1}`,
    })),
  ];

  return (
    <Dialog
      open={Boolean(transaction)}
      onOpenChange={(_event, data) => {
        if (!data.open && !isSaving) onClose();
      }}
    >
      <DialogSurface className={mergeClasses(sharedStyles.dialogSurface, styles.wideDialog)}>
        <DialogBody>
          <DialogTitle>Compartilhar transação</DialogTitle>
          <DialogContent>
            {transaction && (
              <div className={sharedStyles.formGrid}>
                <Body1>
                  <strong>{transaction.description}</strong> — Valor total:{' '}
                  <strong>{formatCentsBrl(transaction.amountCents)}</strong>
                </Body1>

                {error && (
                  <MessageBar intent="error">
                    <MessageBarBody>{error}</MessageBarBody>
                  </MessageBar>
                )}

                {!isAmountTooSmall && (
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
                              remainderOptions.find((o) => o.index === safeRemainderIndex)?.label ??
                              'Você (Proprietário)'
                            }
                            selectedOptions={[String(safeRemainderIndex)]}
                            onOptionSelect={(_e, data) => {
                              if (data.optionValue !== undefined) {
                                setRemainderIndex(Number(data.optionValue));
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
                    </div>

                    <div className={styles.participantCard}>
                      <div className={styles.summaryLine}>
                        <strong>Sua cota (Proprietário)</strong>
                        <span>
                          {computedShares.cents[0] !== undefined
                            ? formatCentsBrl(computedShares.cents[0])
                            : '—'}
                        </span>
                      </div>
                      {splitRule === 'fixed_amount' && (
                        <Field label="Seu valor (BRL)">
                          <Input
                            value={ownerFixedInput}
                            onChange={(_e, data) => setOwnerFixedInput(data.value)}
                          />
                        </Field>
                      )}
                      {splitRule === 'percentage' && (
                        <Field label="Seu percentual (%)">
                          <Input
                            value={ownerPercentInput}
                            onChange={(_e, data) => setOwnerPercentInput(data.value)}
                          />
                        </Field>
                      )}
                    </div>

                    {participants.map((participant, index) => (
                      <div key={participant.key} className={styles.participantCard}>
                        <div className={styles.summaryLine}>
                          <strong>Participante #{index + 1}</strong>
                          <span>
                            {computedShares.cents[index + 1] !== undefined
                              ? formatCentsBrl(computedShares.cents[index + 1]!)
                              : '—'}
                          </span>
                        </div>

                        <div className={styles.participantGrid}>
                          <Field label="E-mail do convidado">
                            <Input
                              type="email"
                              placeholder="pessoa@exemplo.com"
                              value={participant.email}
                              onChange={(_e, data) =>
                                setParticipants((prev) =>
                                  prev.map((item) =>
                                    item.key === participant.key
                                      ? { ...item, email: data.value }
                                      : item,
                                  ),
                                )
                              }
                            />
                          </Field>

                          <Field label="Papel">
                            <Dropdown
                              className={sharedStyles.fullWidthControl}
                              value={PARTICIPANT_ROLE_LABELS[participant.role]}
                              selectedOptions={[participant.role]}
                              onOptionSelect={(_e, data) => {
                                const nextRole = data.optionValue as
                                  | InvitableParticipantRole
                                  | undefined;
                                if (!nextRole) return;
                                setParticipants((prev) =>
                                  prev.map((item) =>
                                    item.key === participant.key
                                      ? {
                                          ...item,
                                          role: nextRole,
                                          visibilityScope:
                                            nextRole === 'editor' ? 'full' : item.visibilityScope,
                                        }
                                      : item,
                                  ),
                                );
                              }}
                            >
                              {INVITABLE_PARTICIPANT_ROLES.map((role) => (
                                <Option key={role} value={role}>
                                  {PARTICIPANT_ROLE_LABELS[role]}
                                </Option>
                              ))}
                            </Dropdown>
                          </Field>

                          {participant.role === 'viewer' && (
                            <Field label="Visibilidade">
                              <Dropdown
                                className={sharedStyles.fullWidthControl}
                                value={VISIBILITY_SCOPE_LABELS[participant.visibilityScope]}
                                selectedOptions={[participant.visibilityScope]}
                                onOptionSelect={(_e, data) => {
                                  const nextScope = data.optionValue as VisibilityScope | undefined;
                                  if (!nextScope) return;
                                  setParticipants((prev) =>
                                    prev.map((item) =>
                                      item.key === participant.key
                                        ? { ...item, visibilityScope: nextScope }
                                        : item,
                                    ),
                                  );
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

                          {splitRule === 'fixed_amount' && (
                            <Field label="Valor (BRL)">
                              <Input
                                value={participant.fixedAmountInput}
                                onChange={(_e, data) =>
                                  setParticipants((prev) =>
                                    prev.map((item) =>
                                      item.key === participant.key
                                        ? { ...item, fixedAmountInput: data.value }
                                        : item,
                                    ),
                                  )
                                }
                              />
                            </Field>
                          )}

                          {splitRule === 'percentage' && (
                            <Field label="Percentual (%)">
                              <Input
                                value={participant.percentInput}
                                onChange={(_e, data) =>
                                  setParticipants((prev) =>
                                    prev.map((item) =>
                                      item.key === participant.key
                                        ? { ...item, percentInput: data.value }
                                        : item,
                                    ),
                                  )
                                }
                              />
                            </Field>
                          )}
                        </div>

                        {participants.length > 1 && (
                          <div>
                            <Button
                              appearance="subtle"
                              size="small"
                              icon={<DeleteRegular />}
                              className={sharedStyles.dangerMenuItem}
                              onClick={() => handleRemoveParticipant(participant.key)}
                            >
                              Remover participante
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}

                    <div>
                      <Button
                        appearance="secondary"
                        size="small"
                        icon={<AddRegular />}
                        onClick={handleAddParticipant}
                      >
                        Adicionar participante
                      </Button>
                    </div>

                    {!computedShares.valid && (
                      <MessageBar intent="warning">
                        <MessageBarBody>
                          {splitRule === 'fixed_amount'
                            ? `Diferença pendente para fechar o total: ${formatCentsBrl(computedShares.diffCents)}.`
                            : 'Verifique os valores ou percentuais para que a soma feche exatamente em 100% / valor total.'}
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
              disabled={isSaving || isAmountTooSmall || !computedShares.valid}
              onClick={() => void handleSubmit()}
            >
              {isSaving ? 'Compartilhando...' : 'Enviar convites'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
