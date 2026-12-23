import {
  BANK_CODES,
  BANK_LABELS,
  FINANCIAL_ACCOUNT_TYPES,
  formatCentsBrl,
  maskBrlCurrencyInput,
  type BankCode,
  type FinancialAccountDto,
  type FinancialAccountType,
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
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  MessageBar,
  MessageBarBody,
  Option,
  Spinner,
  makeStyles,
} from '@fluentui/react-components';
import {
  AddRegular,
  ArchiveRegular,
  CheckmarkRegular,
  DismissRegular,
  EditRegular,
  MoneyRegular,
  MoreVerticalRegular,
  NumberSymbolRegular,
  SubtractRegular,
  WalletRegular,
} from '@fluentui/react-icons';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BankLogo } from '../components/BrandLogos.js';
import {
  archiveFinancialAccount,
  createFinancialAccount,
  listFinancialAccounts,
  updateFinancialAccount,
} from '../services/ledgerClient.js';
import { useLedgerPageStyles } from '../styles/ledgerPageStyles.js';

const ACCOUNT_TYPE_LABELS: Record<FinancialAccountType, string> = {
  checking: 'Conta corrente',
  savings: 'Poupança',
  cash: 'Dinheiro',
  digital_wallet: 'Carteira digital',
};

const useStyles = makeStyles({
  rowLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    minWidth: 0,
  },
  rowInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    minWidth: 0,
  },
  rowRight: {
    display: 'flex',
    alignItems: 'center',
    gap: '14px',
    flexShrink: 0,
  },
  balanceBox: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: '2px',
  },
  balanceLabel: {
    fontSize: '11px',
    color: '#616161',
    lineHeight: '14px',
  },
  balanceValue: {
    fontSize: '15px',
    fontWeight: 600,
    color: '#242424',
    lineHeight: '20px',
    whiteSpace: 'nowrap',
  },
  bankDetailsGrid: {
    display: 'grid',
    gridTemplateColumns: '130px 1fr 95px',
    gap: '12px',
  },
  optionRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
});

interface AccountsPageProps {
  csrfToken: string | null;
}

export function AccountsPage({ csrfToken }: AccountsPageProps) {
  const sharedStyles = useLedgerPageStyles();
  const styles = useStyles();
  const [accounts, setAccounts] = useState<FinancialAccountDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<FinancialAccountDto | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<FinancialAccountType>('checking');
  const [bankCode, setBankCode] = useState<BankCode>('nubank');
  const [branchNumber, setBranchNumber] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountDigit, setAccountDigit] = useState('');
  const [balanceDisplay, setBalanceDisplay] = useState('R$ 0,00');
  const [balanceCents, setBalanceCents] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadAccounts = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await listFinancialAccounts();
      setAccounts(data);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Erro ao carregar contas.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  const activeAccounts = useMemo(
    () => accounts.filter((item) => item.archivedAt === null),
    [accounts],
  );

  function openCreateDialog() {
    setEditingAccount(null);
    setName('');
    setType('checking');
    setBankCode('nubank');
    setBranchNumber('');
    setAccountNumber('');
    setAccountDigit('');
    setBalanceDisplay('R$ 0,00');
    setBalanceCents(0);
    setFormError(null);
    setIsDialogOpen(true);
  }

  function openEditDialog(account: FinancialAccountDto) {
    setEditingAccount(account);
    setName(account.name);
    setType(account.type);
    setBankCode(account.bankCode);
    setBranchNumber(account.branchNumber ?? '');
    setAccountNumber(account.accountNumber ?? '');
    setAccountDigit(account.accountDigit ?? '');
    setBalanceDisplay(formatCentsBrl(account.initialBalanceCents));
    setBalanceCents(account.initialBalanceCents);
    setFormError(null);
    setIsDialogOpen(true);
  }

  function handleBalanceChange(rawValue: string) {
    const masked = maskBrlCurrencyInput(rawValue);
    setBalanceDisplay(masked.formatted);
    setBalanceCents(masked.cents);
  }

  async function handleSave() {
    if (!name.trim()) {
      setFormError('Informe o nome da conta.');
      return;
    }

    setIsSaving(true);
    setFormError(null);
    try {
      const payload = {
        name: name.trim(),
        type,
        bankCode,
        branchNumber: branchNumber.trim() || null,
        accountNumber: accountNumber.trim() || null,
        accountDigit: accountDigit.trim() || null,
        initialBalanceCents: balanceCents,
      };

      if (editingAccount) {
        await updateFinancialAccount(editingAccount.id, payload, csrfToken);
      } else {
        await createFinancialAccount(payload, csrfToken);
      }

      setIsDialogOpen(false);
      await loadAccounts();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Erro ao salvar conta.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleArchive(account: FinancialAccountDto) {
    setErrorMessage(null);
    try {
      await archiveFinancialAccount(account.id, csrfToken);
      await loadAccounts();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Erro ao arquivar conta.');
    }
  }

  function formatAccountMetadata(account: FinancialAccountDto): string {
    const parts = [BANK_LABELS[account.bankCode], ACCOUNT_TYPE_LABELS[account.type]];
    if (account.branchNumber) {
      parts.push(`Ag. ${account.branchNumber}`);
    }
    if (account.accountNumber) {
      const accLabel = account.accountDigit
        ? `Cc. ${account.accountNumber}-${account.accountDigit}`
        : `Cc. ${account.accountNumber}`;
      parts.push(accLabel);
    }
    parts.push(`Saldo inicial: ${formatCentsBrl(account.initialBalanceCents)}`);
    return parts.join(' · ');
  }

  return (
    <>
      <div className={sharedStyles.headerRow}>
        <div className={sharedStyles.headerText}>
          <h1 className={sharedStyles.pageTitle}>Contas Financeiras</h1>
          <span className={sharedStyles.pageSubtitle}>
            Gerencie contas correntes, poupanças, dinheiro ou carteiras digitais em BRL.
          </span>
        </div>

        <Button
          appearance="primary"
          icon={<AddRegular />}
          className={sharedStyles.primaryButton}
          onClick={openCreateDialog}
        >
          Adicionar conta
        </Button>
      </div>

      {errorMessage ? (
        <MessageBar intent="error">
          <MessageBarBody>{errorMessage}</MessageBarBody>
        </MessageBar>
      ) : null}

      <section className={sharedStyles.listCard} aria-label="Lista de contas financeiras">
        {isLoading ? (
          <div style={{ padding: '16px', display: 'flex', justifyContent: 'center' }}>
            <Spinner label="Carregando contas..." />
          </div>
        ) : activeAccounts.length === 0 ? (
          <div style={{ padding: '20px', textAlign: 'center', color: '#616161' }}>
            <Body1>Nenhuma conta cadastrada ainda. Clique em "Adicionar conta" para começar.</Body1>
          </div>
        ) : (
          activeAccounts.map((account) => (
            <div key={account.id} className={sharedStyles.rowItem}>
              <div className={styles.rowLeft}>
                <BankLogo bankCode={account.bankCode} size={36} />
                <div className={styles.rowInfo}>
                  <span className={sharedStyles.rowTitle}>{account.name}</span>
                  <span className={sharedStyles.rowMeta}>{formatAccountMetadata(account)}</span>
                </div>
              </div>

              <div className={styles.rowRight}>
                <div className={styles.balanceBox}>
                  <span className={styles.balanceLabel}>Saldo atual</span>
                  <span className={styles.balanceValue}>
                    {formatCentsBrl(account.currentBalanceCents)}
                  </span>
                </div>

                <Menu>
                  <MenuTrigger disableButtonEnhancement>
                    <Button
                      appearance="secondary"
                      className={sharedStyles.actionMenuButton}
                      icon={<MoreVerticalRegular />}
                      aria-label={`Ações para ${account.name}`}
                    />
                  </MenuTrigger>
                  <MenuPopover className={sharedStyles.actionPopover}>
                    <MenuList>
                      <MenuItem icon={<EditRegular />} onClick={() => openEditDialog(account)}>
                        Editar
                      </MenuItem>
                      <MenuItem
                        icon={<ArchiveRegular />}
                        onClick={() => void handleArchive(account)}
                      >
                        Arquivar
                      </MenuItem>
                    </MenuList>
                  </MenuPopover>
                </Menu>
              </div>
            </div>
          ))
        )}
      </section>

      <Dialog open={isDialogOpen} onOpenChange={(_ev, data) => setIsDialogOpen(data.open)}>
        <DialogSurface className={sharedStyles.dialogSurface}>
          <DialogBody>
            <DialogTitle
              action={
                <Button
                  appearance="subtle"
                  aria-label="Fechar"
                  icon={<DismissRegular />}
                  onClick={() => setIsDialogOpen(false)}
                />
              }
            >
              {editingAccount ? 'Editar Conta Financeira' : 'Nova Conta Financeira'}
            </DialogTitle>
            <DialogContent>
              <div className={sharedStyles.formGrid}>
                {formError ? (
                  <MessageBar intent="error">
                    <MessageBarBody>{formError}</MessageBarBody>
                  </MessageBar>
                ) : null}

                <div className={sharedStyles.twoColGrid}>
                  <Field label="Banco de origem" required>
                    <Dropdown
                      className={sharedStyles.fullWidthControl}
                      value={BANK_LABELS[bankCode]}
                      selectedOptions={[bankCode]}
                      onOptionSelect={(_ev, data) => {
                        if (data.optionValue) {
                          setBankCode(data.optionValue as BankCode);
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

                  <Field label="Tipo de conta" required>
                    <Dropdown
                      className={sharedStyles.fullWidthControl}
                      value={ACCOUNT_TYPE_LABELS[type]}
                      selectedOptions={[type]}
                      onOptionSelect={(_ev, data) => {
                        if (data.optionValue) {
                          setType(data.optionValue as FinancialAccountType);
                        }
                      }}
                    >
                      {FINANCIAL_ACCOUNT_TYPES.map((accountType) => (
                        <Option
                          key={accountType}
                          value={accountType}
                          text={ACCOUNT_TYPE_LABELS[accountType]}
                        >
                          <span className={styles.optionRow}>
                            <WalletRegular />
                            <span>{ACCOUNT_TYPE_LABELS[accountType]}</span>
                          </span>
                        </Option>
                      ))}
                    </Dropdown>
                  </Field>
                </div>

                <Field label="Nome da conta" required>
                  <Input
                    className={sharedStyles.fullWidthControl}
                    contentBefore={<EditRegular />}
                    value={name}
                    onChange={(_ev, data) => setName(data.value)}
                    placeholder="Ex.: NuConta Principal"
                  />
                </Field>

                <div className={styles.bankDetailsGrid}>
                  <Field label="Agência">
                    <Input
                      className={sharedStyles.fullWidthControl}
                      contentBefore={<NumberSymbolRegular />}
                      value={branchNumber}
                      onChange={(_ev, data) => setBranchNumber(data.value)}
                      placeholder="0001"
                    />
                  </Field>
                  <Field label="Conta">
                    <Input
                      className={sharedStyles.fullWidthControl}
                      contentBefore={<NumberSymbolRegular />}
                      value={accountNumber}
                      onChange={(_ev, data) => setAccountNumber(data.value)}
                      placeholder="984512"
                    />
                  </Field>
                  <Field label="Dígito">
                    <Input
                      className={sharedStyles.fullWidthControl}
                      contentBefore={<SubtractRegular />}
                      value={accountDigit}
                      onChange={(_ev, data) => setAccountDigit(data.value)}
                      placeholder="3"
                    />
                  </Field>
                </div>

                <Field label="Saldo inicial (BRL)">
                  <Input
                    className={sharedStyles.fullWidthControl}
                    contentBefore={<MoneyRegular />}
                    value={balanceDisplay}
                    onChange={(_ev, data) => handleBalanceChange(data.value)}
                  />
                </Field>
              </div>
            </DialogContent>
            <DialogActions>
              <Button appearance="secondary" onClick={() => setIsDialogOpen(false)}>
                Cancelar
              </Button>
              <Button
                appearance="primary"
                icon={<CheckmarkRegular />}
                disabled={isSaving}
                onClick={() => void handleSave()}
              >
                {isSaving ? 'Salvando...' : 'Salvar conta'}
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </>
  );
}
