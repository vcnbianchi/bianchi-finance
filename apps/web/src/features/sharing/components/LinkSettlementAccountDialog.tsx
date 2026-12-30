import { formatMoneyCents, type FinancialAccountDto, type SettlementDto } from '@bianchi-finance/shared';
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
  MessageBar,
  MessageBarBody,
  Option,
} from '@fluentui/react-components';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { includeSelectedArchived } from '../../../shared/model/financeMetadata.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { useUpdateSettlementAccountMutation } from '../hooks/useSharing.js';

interface LinkSettlementFormValues {
  financialAccountId: string;
}

export interface LinkSettlementAccountDialogProps {
  target: SettlementDto | null;
  allAccounts: FinancialAccountDto[];
  onClose: () => void;
  onSaved: () => void;
}

export function LinkSettlementAccountDialog({
  target,
  allAccounts,
  onClose,
  onSaved,
}: LinkSettlementAccountDialogProps) {
  const pageStyles = usePageStyles();
  const updateAccount = useUpdateSettlementAccountMutation();
  const [serverError, setServerError] = useState<string | null>(null);

  const { control, handleSubmit, reset } = useForm<LinkSettlementFormValues>({
    defaultValues: { financialAccountId: '' },
  });

  const targetId = target?.id ?? null;
  const targetAccountId = target?.myFinancialAccountId ?? '';

  useEffect(() => {
    if (!targetId) return;
    reset({ financialAccountId: targetAccountId });
    setServerError(null);
  }, [targetId, targetAccountId, reset]);

  const selectableAccounts = useMemo(
    () => includeSelectedArchived(allAccounts, [target?.myFinancialAccountId]),
    [allAccounts, target?.myFinancialAccountId],
  );

  const onSubmit = handleSubmit(async (values) => {
    if (!target) return;
    setServerError(null);
    try {
      await updateAccount.mutateAsync({
        settlementId: target.id,
        financialAccountId: values.financialAccountId || null,
      });
      onSaved();
      onClose();
    } catch (err) {
      setServerError(resolveApiErrorMessage(err, 'Não foi possível atualizar a conta vinculada ao acerto.'));
    }
  });

  return (
    <Dialog
      open={Boolean(target)}
      onOpenChange={(_, data) => {
        if (!data.open && !updateAccount.isPending) onClose();
      }}
    >
      <DialogSurface className={pageStyles.dialogSurface}>
        <form onSubmit={(e) => void onSubmit(e)}>
          <DialogBody>
            <DialogTitle>Vincular minha conta ao acerto</DialogTitle>
            <DialogContent>
              {target ? (
                <div className={pageStyles.formGrid}>
                  {serverError ? (
                    <MessageBar intent="error">
                      <MessageBarBody>{serverError}</MessageBarBody>
                    </MessageBar>
                  ) : null}
                  <Body1>
                    Escolha qual das suas contas financeiras recebeu ou pagou{' '}
                    <strong>{formatMoneyCents(target.amountCents, target.currencyCode)}</strong> neste acerto. A outra
                    parte nunca vê a sua conta.
                  </Body1>
                  <Controller
                    name="financialAccountId"
                    control={control}
                    render={({ field }) => {
                      const selectedAcc = selectableAccounts.find((a) => a.id === field.value);
                      const label = !field.value
                        ? 'Nenhuma conta vinculada'
                        : selectedAcc
                          ? selectedAcc.archivedAt
                            ? `${selectedAcc.name} (arquivada)`
                            : selectedAcc.name
                          : 'Conta selecionada';

                      return (
                        <Field label="Minha conta financeira">
                          <Dropdown
                            className={pageStyles.fullWidthControl}
                            value={label}
                            selectedOptions={[field.value]}
                            onOptionSelect={(_, data) => field.onChange(data.optionValue ?? '')}
                          >
                            <Option value="">Nenhuma conta vinculada</Option>
                            {selectableAccounts.map((acc) => (
                              <Option key={acc.id} value={acc.id}>
                                {acc.archivedAt ? `${acc.name} (arquivada)` : acc.name}
                              </Option>
                            ))}
                          </Dropdown>
                        </Field>
                      );
                    }}
                  />
                </div>
              ) : null}
            </DialogContent>
            <DialogActions>
              <Button type="button" appearance="secondary" disabled={updateAccount.isPending} onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" appearance="primary" disabled={updateAccount.isPending}>
                {updateAccount.isPending ? 'Salvando...' : 'Salvar conta'}
              </Button>
            </DialogActions>
          </DialogBody>
        </form>
      </DialogSurface>
    </Dialog>
  );
}
