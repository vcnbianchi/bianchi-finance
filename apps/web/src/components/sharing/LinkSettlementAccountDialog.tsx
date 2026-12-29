import { formatCentsBrl, type FinancialAccountDto, type SettlementDto } from '@bianchi-finance/shared';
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
import { AuthApiError } from '../../services/authClient.js';
import { updateMySettlementAccount } from '../../services/sharingClient.js';
import { useLedgerPageStyles } from '../../styles/ledgerPageStyles.js';

interface LinkSettlementAccountDialogProps {
  target: SettlementDto | null;
  activeAccounts: FinancialAccountDto[];
  allAccounts: FinancialAccountDto[];
  csrfToken: string | null;
  onClose: () => void;
  onSaved: () => void;
}

export function LinkSettlementAccountDialog({
  target,
  activeAccounts,
  allAccounts,
  csrfToken,
  onClose,
  onSaved,
}: LinkSettlementAccountDialogProps) {
  const sharedStyles = useLedgerPageStyles();

  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const targetId = target?.id ?? null;
  const targetAccountId = target?.myFinancialAccountId ?? '';

  useEffect(() => {
    if (!targetId) return;
    setSelectedAccountId(targetAccountId);
    setError(null);
  }, [targetId, targetAccountId]);

  const selectableAccounts = useMemo(() => {
    if (!target?.myFinancialAccountId) return activeAccounts;
    const isAlreadyActive = activeAccounts.some((a) => a.id === target.myFinancialAccountId);
    if (isAlreadyActive) return activeAccounts;
    const archivedCurrent = allAccounts.find((a) => a.id === target.myFinancialAccountId);
    return archivedCurrent ? [archivedCurrent, ...activeAccounts] : activeAccounts;
  }, [target, activeAccounts, allAccounts]);

  const selectedLabel = selectedAccountId
    ? (() => {
        const acc = selectableAccounts.find((a) => a.id === selectedAccountId);
        if (!acc) return 'Conta selecionada';
        return acc.archivedAt ? `${acc.name} (arquivada)` : acc.name;
      })()
    : 'Nenhuma conta vinculada';

  const handleSave = async () => {
    if (!target) return;
    setIsSaving(true);
    setError(null);
    try {
      await updateMySettlementAccount(target.id, selectedAccountId || null, csrfToken);
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof AuthApiError ? err.message : 'Não foi possível atualizar a conta vinculada ao acerto.');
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
          <DialogTitle>Vincular minha conta ao acerto</DialogTitle>
          <DialogContent>
            {target && (
              <div className={sharedStyles.formGrid}>
                {error && (
                  <MessageBar intent="error">
                    <MessageBarBody>{error}</MessageBarBody>
                  </MessageBar>
                )}
                <Body1>
                  Escolha qual das suas contas financeiras recebeu ou pagou{' '}
                  <strong>{formatCentsBrl(target.amountCents)}</strong> neste acerto. A outra parte nunca vê a sua
                  conta.
                </Body1>
                <Field label="Minha conta financeira">
                  <Dropdown
                    className={sharedStyles.fullWidthControl}
                    value={selectedLabel}
                    selectedOptions={[selectedAccountId]}
                    onOptionSelect={(_e, data) => setSelectedAccountId(data.optionValue ?? '')}
                  >
                    <Option value="">Nenhuma conta vinculada</Option>
                    {selectableAccounts.map((acc) => (
                      <Option key={acc.id} value={acc.id}>
                        {acc.archivedAt ? `${acc.name} (arquivada)` : acc.name}
                      </Option>
                    ))}
                  </Dropdown>
                </Field>
              </div>
            )}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" disabled={isSaving} onClick={onClose}>
              Cancelar
            </Button>
            <Button appearance="primary" disabled={isSaving} onClick={() => void handleSave()}>
              {isSaving ? 'Salvando...' : 'Salvar conta'}
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}
