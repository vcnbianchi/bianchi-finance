import {
  BANK_LABELS,
  FINANCIAL_ACCOUNT_TYPE_LABELS,
  formatMoneyCents,
  type FinancialAccountDto,
} from '@bianchi-finance/shared';
import {
  Button,
  Menu,
  MenuItem,
  MenuList,
  MenuPopover,
  MenuTrigger,
  MessageBar,
  MessageBarBody,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components';
import { AddRegular, ArchiveRegular, EditRegular, MoreVerticalRegular } from '@fluentui/react-icons';
import { useMemo, useState } from 'react';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { useAppToast } from '../../../shared/providers/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { BankLogo, EmptyState, LoadingState, PageHeader, SectionCard } from '../../../shared/ui/index.js';
import { AccountFormDialog } from '../components/AccountFormDialog.js';
import { useArchiveFinancialAccountMutation, useFinancialAccountsQuery } from '../hooks/useAccounts.js';

const EMPTY_ACCOUNTS: FinancialAccountDto[] = [];

const useStyles = makeStyles({
  rowLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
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
    gap: tokens.spacingHorizontalM,
    flexShrink: 0,
  },
  balanceBox: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: '2px',
  },
  balanceLabel: {
    fontSize: tokens.fontSizeBase100,
    color: tokens.colorNeutralForeground3,
    lineHeight: tokens.lineHeightBase100,
  },
  balanceValue: {
    fontSize: tokens.fontSizeBase400,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
    lineHeight: tokens.lineHeightBase400,
    whiteSpace: 'nowrap',
  },
  balanceNegative: {
    color: tokens.colorStatusDangerForeground1,
  },
});

function formatAccountMetadata(account: FinancialAccountDto): string {
  const parts = [BANK_LABELS[account.bankCode], FINANCIAL_ACCOUNT_TYPE_LABELS[account.type]];
  if (account.branchNumber) {
    parts.push(`Ag. ${account.branchNumber}`);
  }
  if (account.accountNumber) {
    const accLabel = account.accountDigit
      ? `Cc. ${account.accountNumber}-${account.accountDigit}`
      : `Cc. ${account.accountNumber}`;
    parts.push(accLabel);
  }
  parts.push(`Saldo inicial: ${formatMoneyCents(account.initialBalanceCents, account.currencyCode)}`);
  return parts.join(' · ');
}

export function AccountsPage() {
  const sharedStyles = usePageStyles();
  const styles = useStyles();
  const { showSuccess, showError } = useAppToast();

  const accountsQuery = useFinancialAccountsQuery();
  const archiveMutation = useArchiveFinancialAccountMutation();

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<FinancialAccountDto | null>(null);

  const accounts = accountsQuery.data ?? EMPTY_ACCOUNTS;
  const activeAccounts = useMemo(() => accounts.filter((item) => item.archivedAt === null), [accounts]);

  const errorMessage = accountsQuery.isError
    ? resolveApiErrorMessage(accountsQuery.error, 'Erro ao carregar contas.')
    : null;

  function openCreateDialog() {
    setEditingAccount(null);
    setIsDialogOpen(true);
  }

  function openEditDialog(account: FinancialAccountDto) {
    setEditingAccount(account);
    setIsDialogOpen(true);
  }

  async function handleArchive(account: FinancialAccountDto) {
    try {
      await archiveMutation.mutateAsync(account.id);
      showSuccess(`Conta "${account.name}" arquivada.`);
    } catch (error) {
      showError(resolveApiErrorMessage(error, 'Erro ao arquivar conta.'));
    }
  }

  return (
    <>
      <PageHeader
        title="Contas Financeiras"
        subtitle="Gerencie contas correntes, poupanças, dinheiro ou carteiras digitais em BRL."
        actions={
          <Button
            appearance="primary"
            icon={<AddRegular />}
            className={sharedStyles.primaryButton}
            onClick={openCreateDialog}
          >
            Adicionar conta
          </Button>
        }
      />

      {errorMessage ? (
        <MessageBar intent="error">
          <MessageBarBody>{errorMessage}</MessageBarBody>
        </MessageBar>
      ) : null}

      <SectionCard ariaLabel="Lista de contas financeiras">
        {accountsQuery.isPending ? (
          <LoadingState label="Carregando contas..." />
        ) : activeAccounts.length === 0 ? (
          <EmptyState message='Nenhuma conta cadastrada ainda. Clique em "Adicionar conta" para começar.' />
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
                  <span
                    className={mergeClasses(
                      styles.balanceValue,
                      account.currentBalanceCents < 0 && styles.balanceNegative,
                    )}
                  >
                    {formatMoneyCents(account.currentBalanceCents, account.currencyCode)}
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
                      <MenuItem icon={<ArchiveRegular />} onClick={() => void handleArchive(account)}>
                        Arquivar
                      </MenuItem>
                    </MenuList>
                  </MenuPopover>
                </Menu>
              </div>
            </div>
          ))
        )}
      </SectionCard>

      <AccountFormDialog open={isDialogOpen} editingAccount={editingAccount} onClose={() => setIsDialogOpen(false)} />
    </>
  );
}
