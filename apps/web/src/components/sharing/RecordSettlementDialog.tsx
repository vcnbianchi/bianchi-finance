import {
  formatCentsBrl,
  formatCentsForInput,
  getTodayIsoBrt,
  parseBrlInputToCents,
  type FinancialAccountDto,
  type ParticipantBalanceDto,
  type SettlementDirection,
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
} from '@fluentui/react-components';
import { useEffect, useRef, useState } from 'react';
import {
  resolveApiErrorMessage,
  resolveIdempotencyKeyForPayload,
  type PayloadIdempotencySlot,
} from '../../services/httpClient.js';
import { createSettlement } from '../../services/sharingClient.js';
import { useLedgerPageStyles } from '../../styles/ledgerPageStyles.js';

interface RecordSettlementDialogProps {
  target: ParticipantBalanceDto | null;
  accounts: FinancialAccountDto[];
  csrfToken: string | null;
  onClose: () => void;
  onRecorded: () => void;
}

export function RecordSettlementDialog({
  target,
  accounts,
  csrfToken,
  onClose,
  onRecorded,
}: RecordSettlementDialogProps) {
  const sharedStyles = useLedgerPageStyles();

  const [direction, setDirection] = useState<SettlementDirection>('pay');
  const [amountInput, setAmountInput] = useState('');
  const [settledOn, setSettledOn] = useState(getTodayIsoBrt());
  const [financialAccountId, setFinancialAccountId] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initializedCounterpartyIdRef = useRef<string | null>(null);
  const idempotencySlotRef = useRef<PayloadIdempotencySlot | null>(null);

  useEffect(() => {
    if (!target) {
      initializedCounterpartyIdRef.current = null;
      idempotencySlotRef.current = null;
      return;
    }
    if (initializedCounterpartyIdRef.current === target.counterpartyUserId) {
      return;
    }
    initializedCounterpartyIdRef.current = target.counterpartyUserId;
    idempotencySlotRef.current = null;
    // If netBalanceCents > 0, counterparty owes actor -> actor receives; if < 0, actor pays.
    setDirection(target.netBalanceCents > 0 ? 'receive' : 'pay');
    setAmountInput(formatCentsForInput(Math.abs(target.netBalanceCents)));
    setSettledOn(getTodayIsoBrt());
    setFinancialAccountId(accounts[0]?.id ?? '');
    setNotes('');
    setError(null);
  }, [target, accounts]);

  const selectedAccountName = financialAccountId
    ? (accounts.find((a) => a.id === financialAccountId)?.name ?? 'Conta selecionada')
    : 'Não vincular a uma conta agora';

  const handleSave = async () => {
    if (!target) return;
    const parsedCents = parseBrlInputToCents(amountInput);
    if (parsedCents === null || parsedCents <= 0) {
      setError('Informe um valor válido maior que zero em BRL.');
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const payload = {
        direction,
        counterpartyUserId: target.counterpartyUserId,
        amountCents: parsedCents,
        settledOn,
        financialAccountId: financialAccountId || null,
        notes: notes.trim() || null,
      };
      const idempotencyKey = resolveIdempotencyKeyForPayload(idempotencySlotRef, payload);
      await createSettlement(payload, csrfToken, idempotencyKey);
      idempotencySlotRef.current = null;
      onRecorded();
      onClose();
    } catch (err) {
      setError(resolveApiErrorMessage(err, 'Não foi possível registrar o acerto de contas.'));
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
      <DialogSurface className={sharedStyles.dialogSurface}>
        <DialogBody>
          <DialogTitle>Registrar acerto de contas</DialogTitle>
          <DialogContent>
            {target && (
              <div className={sharedStyles.formGrid}>
                {error && (
                  <MessageBar intent="error">
                    <MessageBarBody>{error}</MessageBarBody>
                  </MessageBar>
                )}

                <Body1>
                  Participante: <strong>{target.counterpartyName}</strong> · Saldo atual:{' '}
                  <strong>
                    {target.netBalanceCents > 0
                      ? `${formatCentsBrl(target.netBalanceCents)} a receber`
                      : `${formatCentsBrl(Math.abs(target.netBalanceCents))} a pagar`}
                  </strong>
                </Body1>

                <MessageBar intent="info">
                  <MessageBarBody>
                    O acerto atualiza o saldo da sua conta selecionada e abate o saldo pendente com{' '}
                    {target.counterpartyName}, sem alterar seus totais de receitas ou despesas.
                  </MessageBarBody>
                </MessageBar>

                <div className={sharedStyles.twoColGrid}>
                  <Field label="Direção do acerto">
                    <Dropdown
                      className={sharedStyles.fullWidthControl}
                      value={direction === 'pay' ? 'Estou pagando' : 'Estou recebendo'}
                      selectedOptions={[direction]}
                      onOptionSelect={(_e, data) => {
                        if (data.optionValue) {
                          setDirection(data.optionValue as SettlementDirection);
                        }
                      }}
                    >
                      <Option value="pay">Estou pagando</Option>
                      <Option value="receive">Estou recebendo</Option>
                    </Dropdown>
                  </Field>

                  <Field label="Valor (BRL)">
                    <Input value={amountInput} onChange={(_e, data) => setAmountInput(data.value)} />
                  </Field>
                </div>

                <div className={sharedStyles.twoColGrid}>
                  <Field label="Data do acerto">
                    <Input type="date" value={settledOn} onChange={(_e, data) => setSettledOn(data.value)} />
                  </Field>

                  <Field label="Minha conta financeira (opcional)">
                    <Dropdown
                      className={sharedStyles.fullWidthControl}
                      value={selectedAccountName}
                      selectedOptions={[financialAccountId]}
                      onOptionSelect={(_e, data) => {
                        setFinancialAccountId(data.optionValue ?? '');
                      }}
                    >
                      <Option value="">Não vincular a uma conta agora</Option>
                      {accounts.map((acc) => (
                        <Option key={acc.id} value={acc.id}>
                          {acc.name}
                        </Option>
                      ))}
                    </Dropdown>
                  </Field>
                </div>

                <Field label="Observações (opcional)">
                  <Input
                    value={notes}
                    maxLength={500}
                    placeholder="Ex.: Pix referente ao jantar"
                    onChange={(_e, data) => setNotes(data.value)}
                  />
                </Field>
              </div>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" disabled={isSaving} onClick={onClose}>
              Cancelar
            </Button>
            <Button appearance="primary" disabled={isSaving} onClick={() => void handleSave()}>
              {isSaving ? 'Registrando...' : 'Confirmar acerto'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
