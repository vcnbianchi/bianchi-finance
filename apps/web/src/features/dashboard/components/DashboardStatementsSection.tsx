import { CARD_BRAND_LABELS, formatIsoDateBr, formatMoneyCents, type DashboardResponse } from '@bianchi-finance/shared';
import { Button, makeStyles, tokens } from '@fluentui/react-components';
import { PaymentFilled } from '@fluentui/react-icons';
import { STATEMENT_STATUS_LABELS, STATEMENT_STATUS_TONES } from '../../../shared/model/financeMetadata.js';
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
  currencyCode: string;
  statements: DashboardResponse['statements'];
  totalStatementsExpensesCents: number;
  totalStatementsRemainingCents: number;
  onManageCards: () => void;
}

export function DashboardStatementsSection({
  currencyCode,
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
                    Compras: {formatMoneyCents(stmt.totalExpensesCents, stmt.currencyCode)}
                    {(stmt.refundCreditsCents ?? 0) > 0
                      ? ` · Estornos: -${formatMoneyCents(stmt.refundCreditsCents!, stmt.currencyCode)}`
                      : ''}{' '}
                    · Pago: {formatMoneyCents(stmt.paidAmountCents, stmt.currencyCode)}
                  </span>
                </div>
              </div>
              <div className={styles.statementRight}>
                <span className={styles.rowAmount}>
                  {formatMoneyCents(stmt.remainingBalanceCents, stmt.currencyCode)}
                </span>
                <StatusBadge tone={STATEMENT_STATUS_TONES[stmt.status]}>
                  {STATEMENT_STATUS_LABELS[stmt.status]}
                </StatusBadge>
              </div>
            </div>
          ))}

          <span className={sharedStyles.rowMeta}>
            Total de compras nas faturas: {formatMoneyCents(totalStatementsExpensesCents, currencyCode)} · Em aberto:{' '}
            {formatMoneyCents(totalStatementsRemainingCents, currencyCode)}
          </span>
        </>
      )}
    </SectionCard>
  );
}
