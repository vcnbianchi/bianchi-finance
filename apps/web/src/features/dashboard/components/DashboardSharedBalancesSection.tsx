import { formatCentsBrl, type DashboardResponse } from '@bianchi-finance/shared';
import { Button, makeStyles, mergeClasses, tokens } from '@fluentui/react-components';
import { PeopleFilled } from '@fluentui/react-icons';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { EmptyState, SectionCard } from '../../../shared/ui/index.js';

const useStyles = makeStyles({
  rowInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    minWidth: 0,
  },
  rowAmount: {
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorStatusSuccessForeground1,
    whiteSpace: 'nowrap',
  },
  rowAmountNegative: {
    color: tokens.colorStatusDangerForeground1,
  },
});

interface DashboardSharedBalancesSectionProps {
  participantBalances: DashboardResponse['participantBalances'];
  totalReceivableCents: number;
  totalPayableCents: number;
  onManageSharing: () => void;
}

export function DashboardSharedBalancesSection({
  participantBalances,
  totalReceivableCents,
  totalPayableCents,
  onManageSharing,
}: DashboardSharedBalancesSectionProps) {
  const sharedStyles = usePageStyles();
  const styles = useStyles();

  return (
    <SectionCard
      title="Saldos Compartilhados"
      icon={<PeopleFilled />}
      ariaLabel="Saldos entre participantes"
      actions={
        <Button appearance="subtle" size="small" onClick={onManageSharing}>
          Gerenciar acertos
        </Button>
      }
    >
      <span className={sharedStyles.rowMeta}>
        A receber: <strong>{formatCentsBrl(totalReceivableCents)}</strong> · A pagar:{' '}
        <strong>{formatCentsBrl(totalPayableCents)}</strong>
      </span>

      {participantBalances.length === 0 ? (
        <EmptyState message="Nenhum saldo pendente entre participantes." />
      ) : (
        participantBalances.map((item) => {
          const isReceivable = item.netBalanceCents > 0;
          return (
            <div key={item.counterpartyUserId} className={sharedStyles.rowItem}>
              <div className={styles.rowInfo}>
                <span className={sharedStyles.rowTitle}>{item.counterpartyName}</span>
                <span className={sharedStyles.rowMeta}>{isReceivable ? 'Você tem a receber' : 'Você tem a pagar'}</span>
              </div>
              <span className={mergeClasses(styles.rowAmount, !isReceivable && styles.rowAmountNegative)}>
                {isReceivable ? '+' : '-'}
                {formatCentsBrl(Math.abs(item.netBalanceCents))}
              </span>
            </div>
          );
        })
      )}
    </SectionCard>
  );
}
