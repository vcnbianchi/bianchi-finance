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

const ACCOUNT_TYPE_LABELS: Record<FinancialAccountType, string> = {
  checking: 'Conta corrente',
  savings: 'Poupança',
  cash: 'Dinheiro',
  digital_wallet: 'Carteira digital',
};

const useStyles = makeStyles({
  headerRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '12px',
  },
  headerText: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  pageTitle: {
    margin: 0,
    color: '#242424',
    fontSize: '24px',
    fontWeight: 600,
    lineHeight: '32px',
  },
  pageSubtitle: {
    color: '#616161',
    fontSize: '13px',
    lineHeight: '18px',
  },
  primaryButton: {
    height: '36px',
    borderRadius: '4px',
    fontSize: '13px',
    fontWeight: 600,
  },
  listCard: {
    backgroundColor: '#FFFFFF',
    border: '1px solid #E0E0E0',
    borderRadius: '8px',
    boxShadow: '0px 2px 4px rgba(0, 0, 0, 0.06)',
    padding: '24px',
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  rowItem: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FAFAFA',
    border: '1px solid #EDEBE9',
    borderRadius: '6px',
    paddingTop: '12px',
    paddingBottom: '12px',
    paddingLeft: '16px',
    paddingRight: '16px',
    gap: '12px',
  },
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
  rowTitle: {
    color: '#242424',
    fontWeight: 600,
    fontSize: '14px',
    lineHeight: '18px',
  },
  rowMeta: {
    fontSize: '12px',
    color: '#616161',
    lineHeight: '16px',
  },
  actionMenuButton: {
    width: '32px',
    minWidth: '32px',
    height: '32px',
    padding: 0,
    backgroundColor: '#FFFFFF',
    border: '1px solid #D1D1D1',
    borderRadius: '4px',
    color: '#424242',
  },
  actionPopover: {
    minWidth: '170px',
    padding: '6px',
    borderRadius: '6px',
    border: '1px solid #E0E0E0',
    boxShadow: '0px 6px 16px rgba(0, 0, 0, 0.14)',
  },
  dialogSurface: {
    maxWidth: '560px',
    width: '100%',
    padding: '24px',
    borderRadius: '8px',
    border: '1px solid #D1D1D1',
    boxShadow: '0px 16px 36px rgba(0, 0, 0, 0.24)',
  },
  formGrid: {
    display: 'flex',
    flexDirection: 'column',
    gap: '14px',
    paddingTop: '8px',
  },
  twoColGrid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '12px',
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
  fullWidthControl: {
    width: '100%',
    minWidth: 0,
  },
});

interface AccountsPageProps {
  csrfToken: string | null;
}

export function AccountsPage({ csrfToken }: AccountsPageProps) {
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
      <div className={styles.headerRow}>
        <div className={styles.headerText}>
          <h1 className={styles.pageTitle}>Contas Financeiras</h1>
          <span className={styles.pageSubtitle}>
            Gerencie contas correntes, poupanças, dinheiro ou carteiras digitais em BRL.
          </span>
        </div>

        <Button
          appearance="primary"
          icon={<AddRegular />}
          className={styles.primaryButton}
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

      <section className={styles.listCard} aria-label="Lista de contas financeiras">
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
            <div key={account.id} className={styles.rowItem}>
              <div className={styles.rowLeft}>
                <BankLogo bankCode={account.bankCode} size={36} />
                <div className={styles.rowInfo}>
                  <span className={styles.rowTitle}>{account.name}</span>
                  <span className={styles.rowMeta}>{formatAccountMetadata(account)}</span>
                </div>
              </div>

              <Menu>
                <MenuTrigger disableButtonEnhancement>
                  <Button
                    appearance="secondary"
                    className={styles.actionMenuButton}
                    icon={<MoreVerticalRegular />}
                    aria-label={`Ações para ${account.name}`}
                  />
                </MenuTrigger>
                <MenuPopover className={styles.actionPopover}>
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
          ))
        )}
      </section>

      <Dialog open={isDialogOpen} onOpenChange={(_ev, data) => setIsDialogOpen(data.open)}>
        <DialogSurface className={styles.dialogSurface}>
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
              <div className={styles.formGrid}>
                {formError ? (
                  <MessageBar intent="error">
                    <MessageBarBody>{formError}</MessageBarBody>
                  </MessageBar>
                ) : null}

                <div className={styles.twoColGrid}>
                  <Field label="Banco de origem" required>
                    <Dropdown
                      className={styles.fullWidthControl}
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
                      className={styles.fullWidthControl}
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
                    className={styles.fullWidthControl}
                    contentBefore={<EditRegular />}
                    value={name}
                    onChange={(_ev, data) => setName(data.value)}
                    placeholder="Ex.: NuConta Principal"
                  />
                </Field>

                <div className={styles.bankDetailsGrid}>
                  <Field label="Agência">
                    <Input
                      className={styles.fullWidthControl}
                      contentBefore={<NumberSymbolRegular />}
                      value={branchNumber}
                      onChange={(_ev, data) => setBranchNumber(data.value)}
                      placeholder="0001"
                    />
                  </Field>
                  <Field label="Conta">
                    <Input
                      className={styles.fullWidthControl}
                      contentBefore={<NumberSymbolRegular />}
                      value={accountNumber}
                      onChange={(_ev, data) => setAccountNumber(data.value)}
                      placeholder="984512"
                    />
                  </Field>
                  <Field label="Dígito">
                    <Input
                      className={styles.fullWidthControl}
                      contentBefore={<SubtractRegular />}
                      value={accountDigit}
                      onChange={(_ev, data) => setAccountDigit(data.value)}
                      placeholder="3"
                    />
                  </Field>
                </div>

                <Field label="Saldo inicial (BRL)">
                  <Input
                    className={styles.fullWidthControl}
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
