import { CARD_BRAND_LABELS, formatCentsBrl, formatIsoDateBr, type DashboardResponse } from '@bianchi-finance/shared';
import { Button, makeStyles, tokens } from '@fluentui/react-components';
import { PaymentFilled } from '@fluentui/react-icons';
import { STATEMENT_STATUS_LABELS } from '../../../shared/model/financeMetadata.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { CardBrandLogo, EmptyState, SectionCard, StatusBadge } from '../../../shared/ui/index.js';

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
  statementRight: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: tokens.spacingVerticalXXS,
    flexShrink: 0,
  },
});

interface DashboardStatementsSectionProps {
  statements: DashboardResponse['statements'];
  totalStatementsExpensesCents: number;
  totalStatementsRemainingCents: number;
  onManageCards: () => void;
}

export function DashboardStatementsSection({
  statements,
  totalStatementsExpensesCents,
  totalStatementsRemainingCents,
  onManageCards,
}: DashboardStatementsSectionProps) {
  const sharedStyles = usePageStyles();
  const styles = useStyles();

  return (
    <SectionCard
      title="Faturas do Mês"
      icon={<PaymentFilled />}
      ariaLabel="Faturas de cartão no mês"
      actions={
        <Button appearance="subtle" size="small" onClick={onManageCards}>
          Gerenciar cartões
        </Button>
      }
    >
      {statements.length === 0 ? (
        <EmptyState message="Nenhuma fatura registrada para este mês." />
      ) : (
        <>
          {statements.map((stmt) => (
            <div key={stmt.statementId} className={sharedStyles.rowItem}>
              <div className={styles.rowLeft}>
                <CardBrandLogo brand={stmt.creditCardBrand} size={26} />
                <div className={styles.rowInfo}>
                  <span className={sharedStyles.rowTitle}>{stmt.creditCardName}</span>
                  <span className={sharedStyles.rowMeta}>
                    {CARD_BRAND_LABELS[stmt.creditCardBrand]} · Fecha {formatIsoDateBr(stmt.closingDate)} · Vence{' '}
                    {formatIsoDateBr(stmt.dueDate)}
                  </span>
                  <span className={sharedStyles.rowMeta}>
                    Compras: {formatCentsBrl(stmt.totalExpensesCents)}
                    {(stmt.refundCreditsCents ?? 0) > 0
                      ? ` · Estornos: -${formatCentsBrl(stmt.refundCreditsCents!)}`
                      : ''}{' '}
                    · Pago: {formatCentsBrl(stmt.paidAmountCents)}
                  </span>
                </div>
              </div>
              <div className={styles.statementRight}>
                <span className={styles.rowAmount}>{formatCentsBrl(stmt.remainingBalanceCents)}</span>
                <StatusBadge tone={stmt.status === 'open' ? 'brand' : stmt.status === 'paid' ? 'success' : 'neutral'}>
                  {STATEMENT_STATUS_LABELS[stmt.status]}
                </StatusBadge>
              </div>
            </div>
          ))}

          <span className={sharedStyles.rowMeta}>
            Total de compras nas faturas: {formatCentsBrl(totalStatementsExpensesCents)} · Em aberto:{' '}
            {formatCentsBrl(totalStatementsRemainingCents)}
          </span>
        </>
      )}
    </SectionCard>
  );
}
