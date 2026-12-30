import {
  BANK_CODES,
  BANK_LABELS,
  FINANCIAL_ACCOUNT_TYPES,
  FINANCIAL_ACCOUNT_TYPE_LABELS,
  bankCodeSchema,
  financialAccountTypeSchema,
  type BankCode,
  type FinancialAccountDto,
  type FinancialAccountType,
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
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import {
  CheckmarkRegular,
  DismissRegular,
  EditRegular,
  NumberSymbolRegular,
  SubtractRegular,
  WalletRegular,
} from '@fluentui/react-icons';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { useAppToast } from '../../../shared/providers/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { BankLogo, CurrencyInput } from '../../../shared/ui/index.js';
import { useCreateFinancialAccountMutation, useUpdateFinancialAccountMutation } from '../hooks/useAccounts.js';

const accountFormSchema = z.object({
  name: z.string().trim().min(1, 'Informe o nome da conta.').max(100, 'Máximo de 100 caracteres.'),
  type: financialAccountTypeSchema,
  bankCode: bankCodeSchema,
  branchNumber: z.string().trim().max(20, 'Máximo de 20 caracteres.'),
  accountNumber: z.string().trim().max(20, 'Máximo de 20 caracteres.'),
  accountDigit: z.string().trim().max(20, 'Máximo de 20 caracteres.'),
  initialBalanceCents: z.number().int(),
});

type AccountFormValues = z.infer<typeof accountFormSchema>;

const useStyles = makeStyles({
  bankDetailsGrid: {
    display: 'grid',
    gridTemplateColumns: '130px 1fr 95px',
    gap: tokens.spacingHorizontalM,
  },
  optionRow: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
  },
});

interface AccountFormDialogProps {
  open: boolean;
  editingAccount: FinancialAccountDto | null;
  onClose: () => void;
}

export function AccountFormDialog({ open, editingAccount, onClose }: AccountFormDialogProps) {
  const sharedStyles = usePageStyles();
  const styles = useStyles();
  const { showSuccess } = useAppToast();
  const createMutation = useCreateFinancialAccountMutation();
  const updateMutation = useUpdateFinancialAccountMutation();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<AccountFormValues>({
    resolver: zodResolver(accountFormSchema),
    defaultValues: {
      name: '',
      type: 'checking',
      bankCode: 'nubank',
      branchNumber: '',
      accountNumber: '',
      accountDigit: '',
      initialBalanceCents: 0,
    },
  });

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    if (editingAccount) {
      form.reset({
        name: editingAccount.name,
        type: editingAccount.type,
        bankCode: editingAccount.bankCode,
        branchNumber: editingAccount.branchNumber ?? '',
        accountNumber: editingAccount.accountNumber ?? '',
        accountDigit: editingAccount.accountDigit ?? '',
        initialBalanceCents: editingAccount.initialBalanceCents,
      });
    } else {
      form.reset({
        name: '',
        type: 'checking',
        bankCode: 'nubank',
        branchNumber: '',
        accountNumber: '',
        accountDigit: '',
        initialBalanceCents: 0,
      });
    }
  }, [open, editingAccount, form]);

  const isSaving = createMutation.isPending || updateMutation.isPending;

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    const payload = {
      name: values.name.trim(),
      type: values.type,
      bankCode: values.bankCode,
      branchNumber: values.branchNumber.trim() || null,
      accountNumber: values.accountNumber.trim() || null,
      accountDigit: values.accountDigit.trim() || null,
      initialBalanceCents: values.initialBalanceCents,
    };

    try {
      if (editingAccount) {
        await updateMutation.mutateAsync({ id: editingAccount.id, payload });
        showSuccess(`Conta "${payload.name}" atualizada.`);
      } else {
        await createMutation.mutateAsync(payload);
        showSuccess(`Conta "${payload.name}" criada.`);
      }
      onClose();
    } catch (error) {
      setServerError(resolveApiErrorMessage(error, 'Erro ao salvar conta.'));
    }
  });

  return (
    <Dialog open={open} onOpenChange={(_ev, data) => !data.open && onClose()}>
      <DialogSurface className={sharedStyles.dialogSurface}>
        <DialogBody>
          <DialogTitle
            action={<Button appearance="subtle" aria-label="Fechar" icon={<DismissRegular />} onClick={onClose} />}
          >
            {editingAccount ? 'Editar Conta Financeira' : 'Nova Conta Financeira'}
          </DialogTitle>
          <DialogContent>
            <form id="account-form" className={sharedStyles.formGrid} onSubmit={(ev) => void onSubmit(ev)}>
              {serverError ? (
                <MessageBar intent="error">
                  <MessageBarBody>{serverError}</MessageBarBody>
                </MessageBar>
              ) : null}

              <div className={sharedStyles.twoColGrid}>
                <Controller
                  control={form.control}
                  name="bankCode"
                  render={({ field }) => (
                    <Field label="Banco de origem" required>
                      <Dropdown
                        className={sharedStyles.fullWidthControl}
                        value={BANK_LABELS[field.value]}
                        selectedOptions={[field.value]}
                        onOptionSelect={(_ev, data) => {
                          if (data.optionValue) {
                            field.onChange(data.optionValue as BankCode);
                          }
                        }}
                      >
                        {BANK_CODES.map((code) => (
                          <Option key={code} value={code} text={BANK_LABELS[code]}>
                            <span className={styles.optionRow}>
                              <BankLogo bankCode={code} size={20} />
                              <span>{BANK_LABELS[code]}</span>
                            </span>
                          </Option>
                        ))}
                      </Dropdown>
                    </Field>
                  )}
                />

                <Controller
                  control={form.control}
                  name="type"
                  render={({ field }) => (
                    <Field label="Tipo de conta" required>
                      <Dropdown
                        className={sharedStyles.fullWidthControl}
                        value={FINANCIAL_ACCOUNT_TYPE_LABELS[field.value]}
                        selectedOptions={[field.value]}
                        onOptionSelect={(_ev, data) => {
                          if (data.optionValue) {
                            field.onChange(data.optionValue as FinancialAccountType);
                          }
                        }}
                      >
                        {FINANCIAL_ACCOUNT_TYPES.map((accountType) => (
                          <Option
                            key={accountType}
                            value={accountType}
                            text={FINANCIAL_ACCOUNT_TYPE_LABELS[accountType]}
                          >
                            <span className={styles.optionRow}>
                              <WalletRegular />
                              <span>{FINANCIAL_ACCOUNT_TYPE_LABELS[accountType]}</span>
                            </span>
                          </Option>
                        ))}
                      </Dropdown>
                    </Field>
                  )}
                />
              </div>

              <Controller
                control={form.control}
                name="name"
                render={({ field, fieldState }) => (
                  <Field
                    label="Nome da conta"
                    required
                    validationState={fieldState.error ? 'error' : undefined}
                    validationMessage={fieldState.error?.message}
                  >
                    <Input
                      className={sharedStyles.fullWidthControl}
                      contentBefore={<EditRegular />}
                      value={field.value}
                      onChange={(_ev, data) => field.onChange(data.value)}
                      onBlur={field.onBlur}
                      placeholder="Ex.: NuConta Principal"
                    />
                  </Field>
                )}
              />

              <div className={styles.bankDetailsGrid}>
                <Controller
                  control={form.control}
                  name="branchNumber"
                  render={({ field, fieldState }) => (
                    <Field
                      label="Agência"
                      validationState={fieldState.error ? 'error' : undefined}
                      validationMessage={fieldState.error?.message}
                    >
                      <Input
                        className={sharedStyles.fullWidthControl}
                        contentBefore={<NumberSymbolRegular />}
                        value={field.value}
                        onChange={(_ev, data) => field.onChange(data.value)}
                        placeholder="0001"
                      />
                    </Field>
                  )}
                />
                <Controller
                  control={form.control}
                  name="accountNumber"
                  render={({ field, fieldState }) => (
                    <Field
                      label="Conta"
                      validationState={fieldState.error ? 'error' : undefined}
                      validationMessage={fieldState.error?.message}
                    >
                      <Input
                        className={sharedStyles.fullWidthControl}
                        contentBefore={<NumberSymbolRegular />}
                        value={field.value}
                        onChange={(_ev, data) => field.onChange(data.value)}
                        placeholder="984512"
                      />
                    </Field>
                  )}
                />
                <Controller
                  control={form.control}
                  name="accountDigit"
                  render={({ field, fieldState }) => (
                    <Field
                      label="Dígito"
                      validationState={fieldState.error ? 'error' : undefined}
                      validationMessage={fieldState.error?.message}
                    >
                      <Input
                        className={sharedStyles.fullWidthControl}
                        contentBefore={<SubtractRegular />}
                        value={field.value}
                        onChange={(_ev, data) => field.onChange(data.value)}
                        placeholder="3"
                      />
                    </Field>
                  )}
                />
              </div>

              <Controller
                control={form.control}
                name="initialBalanceCents"
                render={({ field }) => (
                  <Field label="Saldo inicial (BRL)">
                    <CurrencyInput
                      className={sharedStyles.fullWidthControl}
                      allowNegative
                      cents={field.value}
                      onCentsChange={field.onChange}
                    />
                  </Field>
                )}
              />
            </form>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              appearance="primary"
              type="submit"
              form="account-form"
              icon={<CheckmarkRegular />}
              disabled={isSaving}
            >
              {isSaving ? 'Salvando...' : 'Salvar conta'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
