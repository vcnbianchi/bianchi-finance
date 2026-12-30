import {
  BANK_LABELS,
  FINANCIAL_ACCOUNT_TYPE_LABELS,
  formatMoneyCents,
  type DashboardResponse,
} from '@bianchi-finance/shared';
import { Button, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { BuildingBankFilled } from '@fluentui/react-icons';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { BankLogo, EmptyState, SectionCard } from '../../../shared/ui/index.js';

const useStyles = makeStyles({
  rowLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    minWidth: 0,
  },
  rowInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    minWidth: 0,
  },
  rowAmount: {
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
    whiteSpace: 'nowrap',
  },
  rowAmountNegative: {
    color: tokens.colorStatusDangerForeground1,
  },
});

interface DashboardAccountsSectionProps {
  accounts: DashboardResponse['accounts'];
  onManageAccounts: () => void;
}

export function DashboardAccountsSection({ accounts, onManageAccounts }: DashboardAccountsSectionProps) {
  const sharedStyles = usePageStyles();
  const styles = useStyles();

  return (
    <SectionCard
      title="Contas Financeiras"
      icon={<BuildingBankFilled />}
      ariaLabel="Saldos por conta financeira"
      actions={
        <Button appearance="subtle" size="small" onClick={onManageAccounts}>
          Gerenciar contas
        </Button>
      }
    >
      {accounts.length === 0 ? (
        <EmptyState message="Nenhuma conta ativa cadastrada." />
      ) : (
        accounts.map((account) => (
          <div key={account.id} className={sharedStyles.rowItem}>
            <div className={styles.rowLeft}>
              <BankLogo bankCode={account.bankCode} size={32} />
              <div className={styles.rowInfo}>
                <span className={sharedStyles.rowTitle}>{account.name}</span>
                <span className={sharedStyles.rowMeta}>
                  {BANK_LABELS[account.bankCode]} · {FINANCIAL_ACCOUNT_TYPE_LABELS[account.type]}
                </span>
              </div>
            </div>
            <span
              className={mergeClasses(styles.rowAmount, account.currentBalanceCents < 0 && styles.rowAmountNegative)}
            >
              {formatMoneyCents(account.currentBalanceCents, account.currencyCode)}
            </span>
          </div>
        ))
      )}
    </SectionCard>
  );
}
