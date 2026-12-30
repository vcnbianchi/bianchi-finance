import {
  DEFAULT_TIMEZONE,
  formatCentsForInput,
  formatMoneyCents,
  getTodayIsoDate,
  parseCurrencyInputToCents,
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
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { useIdempotencyKey } from '../../../shared/hooks/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { useOptionalAuthUser } from '../../auth/index.js';
import { useCreateSettlementMutation } from '../hooks/useSharing.js';

const settlementFormSchema = z.object({
  direction: z.enum(['pay', 'receive']),
  amountInput: z.string().refine((raw) => {
    const parsed = parseCurrencyInputToCents(raw);
    return parsed !== null && parsed > 0;
  }, 'Informe um valor válido maior que zero.'),
  settledOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe uma data válida.'),
  financialAccountId: z.string(),
  notes: z.string().max(500),
});

type SettlementFormValues = z.infer<typeof settlementFormSchema>;

export interface RecordSettlementDialogProps {
  target: ParticipantBalanceDto | null;
  accounts: FinancialAccountDto[];
  onClose: () => void;
  onRecorded: () => void;
}

export function RecordSettlementDialog({ target, accounts, onClose, onRecorded }: RecordSettlementDialogProps) {
  const pageStyles = usePageStyles();
  const user = useOptionalAuthUser();
  const userTimeZone = user?.timezone ?? DEFAULT_TIMEZONE;
  const createSettlement = useCreateSettlementMutation();
  const idempotency = useIdempotencyKey();
  const [serverError, setServerError] = useState<string | null>(null);
  const initializedCounterpartyIdRef = useRef<string | null>(null);

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SettlementFormValues>({
    resolver: zodResolver(settlementFormSchema),
    defaultValues: {
      direction: 'pay',
      amountInput: '',
      settledOn: getTodayIsoDate(userTimeZone),
      financialAccountId: '',
      notes: '',
    },
  });

  useEffect(() => {
    if (!target) {
      initializedCounterpartyIdRef.current = null;
      idempotency.reset();
      return;
    }
    if (initializedCounterpartyIdRef.current === target.counterpartyUserId) {
      return;
    }
    initializedCounterpartyIdRef.current = target.counterpartyUserId;
    idempotency.reset();
    reset({
      direction: target.netBalanceCents > 0 ? 'receive' : 'pay',
      amountInput: formatCentsForInput(Math.abs(target.netBalanceCents)),
      settledOn: getTodayIsoDate(userTimeZone),
      financialAccountId: accounts[0]?.id ?? '',
      notes: '',
    });
    setServerError(null);
  }, [target, accounts, reset, idempotency, userTimeZone]);

  const onSubmit = handleSubmit(async (values) => {
    if (!target) return;
    const parsedCents = parseCurrencyInputToCents(values.amountInput);
    if (parsedCents === null || parsedCents <= 0) return;

    setServerError(null);
    try {
      const payload = {
        direction: values.direction as SettlementDirection,
        counterpartyUserId: target.counterpartyUserId,
        amountCents: parsedCents,
        settledOn: values.settledOn,
        financialAccountId: values.financialAccountId || null,
        notes: values.notes.trim() || null,
      };
      const idempotencyKey = idempotency.resolveKey(payload);
      await createSettlement.mutateAsync({ payload, idempotencyKey });
      idempotency.reset();
      onRecorded();
      onClose();
    } catch (err) {
      setServerError(resolveApiErrorMessage(err, 'Não foi possível registrar o acerto de contas.'));
    }
  });

  return (
    <Dialog
      open={Boolean(target)}
      onOpenChange={(_, data) => {
        if (!data.open && !createSettlement.isPending) onClose();
      }}
    >
      <DialogSurface className={pageStyles.dialogSurface}>
        <form onSubmit={(e) => void onSubmit(e)}>
          <DialogBody>
            <DialogTitle>Registrar acerto de contas</DialogTitle>
            <DialogContent>
              {target ? (
                <div className={pageStyles.formGrid}>
                  {serverError ? (
                    <MessageBar intent="error">
                      <MessageBarBody>{serverError}</MessageBarBody>
                    </MessageBar>
                  ) : null}

                  <Body1>
                    Participante: <strong>{target.counterpartyName}</strong> · Saldo atual:{' '}
                    <strong>
                      {target.netBalanceCents > 0
                        ? `${formatMoneyCents(target.netBalanceCents, target.currencyCode)} a receber`
                        : `${formatMoneyCents(Math.abs(target.netBalanceCents), target.currencyCode)} a pagar`}
                    </strong>
                  </Body1>

                  <MessageBar intent="info">
                    <MessageBarBody>
                      O acerto atualiza o saldo da sua conta selecionada e abate o saldo pendente com{' '}
                      {target.counterpartyName}, sem alterar seus totais de receitas ou despesas.
                    </MessageBarBody>
                  </MessageBar>

                  <div className={pageStyles.twoColGrid}>
                    <Controller
                      name="direction"
                      control={control}
                      render={({ field }) => (
                        <Field label="Direção do acerto">
                          <Dropdown
                            className={pageStyles.fullWidthControl}
                            value={field.value === 'pay' ? 'Estou pagando' : 'Estou recebendo'}
                            selectedOptions={[field.value]}
                            onOptionSelect={(_, data) => {
                              if (data.optionValue) field.onChange(data.optionValue);
                            }}
                          >
                            <Option value="pay">Estou pagando</Option>
                            <Option value="receive">Estou recebendo</Option>
                          </Dropdown>
                        </Field>
                      )}
                    />

                    <Controller
                      name="amountInput"
                      control={control}
                      render={({ field }) => (
                        <Field
                          label={`Valor (${target.currencyCode})`}
                          validationMessage={errors.amountInput?.message}
                          validationState={errors.amountInput ? 'error' : undefined}
                        >
                          <Input value={field.value} onChange={(_, data) => field.onChange(data.value)} />
                        </Field>
                      )}
                    />
                  </div>

                  <div className={pageStyles.twoColGrid}>
                    <Controller
                      name="settledOn"
                      control={control}
                      render={({ field }) => (
                        <Field
                          label="Data do acerto"
                          validationMessage={errors.settledOn?.message}
                          validationState={errors.settledOn ? 'error' : undefined}
                        >
                          <Input type="date" value={field.value} onChange={(_, data) => field.onChange(data.value)} />
                        </Field>
                      )}
                    />

                    <Controller
                      name="financialAccountId"
                      control={control}
                      render={({ field }) => {
                        const selectedAccountName = field.value
                          ? (accounts.find((a) => a.id === field.value)?.name ?? 'Conta selecionada')
                          : 'Não vincular a uma conta agora';

                        return (
                          <Field label="Minha conta financeira (opcional)">
                            <Dropdown
                              className={pageStyles.fullWidthControl}
                              value={selectedAccountName}
                              selectedOptions={[field.value]}
                              onOptionSelect={(_, data) => field.onChange(data.optionValue ?? '')}
                            >
                              <Option value="">Não vincular a uma conta agora</Option>
                              {accounts.map((acc) => (
                                <Option key={acc.id} value={acc.id}>
                                  {acc.name}
                                </Option>
                              ))}
                            </Dropdown>
                          </Field>
                        );
                      }}
                    />
                  </div>

                  <Controller
                    name="notes"
                    control={control}
                    render={({ field }) => (
                      <Field label="Observações (opcional)">
                        <Input
                          value={field.value}
                          maxLength={500}
                          placeholder="Ex.: Pix referente ao jantar"
                          onChange={(_, data) => field.onChange(data.value)}
                        />
                      </Field>
                    )}
                  />
                </div>
              ) : null}
            </DialogContent>
            <DialogActions>
              <Button type="button" appearance="secondary" disabled={createSettlement.isPending} onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" appearance="primary" disabled={createSettlement.isPending}>
                {createSettlement.isPending ? 'Registrando...' : 'Confirmar acerto'}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}
