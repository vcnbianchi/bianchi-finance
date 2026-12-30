import {
  DEFAULT_CURRENCY_CODE,
  formatIsoDateBr,
  formatMoneyCents,
  type ParticipantBalanceDto,
  type SettlementDto,
} from '@bianchi-finance/shared';
import { Button, makeStyles, tokens } from '@fluentui/react-components';
import { MoneyRegular } from '@fluentui/react-icons';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { EmptyState, SectionCard, StatCard, StatusBadge } from '../../../shared/ui/index.js';

const useStyles = makeStyles({
  badgesRow: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexWrap: 'wrap',
  },
  cardBody: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    minWidth: 0,
    flex: 1,
  },
  actionsRow: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    flexShrink: 0,
    flexWrap: 'wrap',
  },
});

export interface SharedBalancesSectionProps {
  currencyCode?: string;
  totalReceivableCents: number;
  totalPayableCents: number;
  participantBalances: ParticipantBalanceDto[];
  settlements: SettlementDto[];
  accountNameById: Map<string, string>;
  onRecordSettlement: (balance: ParticipantBalanceDto) => void;
  onLinkAccount: (settlement: SettlementDto) => void;
}

export function SharedBalancesSection({
  currencyCode = DEFAULT_CURRENCY_CODE,
  totalReceivableCents,
  totalPayableCents,
  participantBalances,
  settlements,
  accountNameById,
  onRecordSettlement,
  onLinkAccount,
}: SharedBalancesSectionProps) {
  const pageStyles = usePageStyles();
  const styles = useStyles();

  return (
    <>
      <section className={pageStyles.summaryGrid} aria-label="Resumo de saldos entre participantes">
        <StatCard
          label="Total a receber"
          value={formatMoneyCents(totalReceivableCents, currencyCode)}
          tone="success"
          note="Cotas aceitas que outros participantes devem a você"
        />
        <StatCard
          label="Total a pagar"
          value={formatMoneyCents(totalPayableCents, currencyCode)}
          tone="danger"
          note="Cotas aceitas que você deve a outros participantes"
        />
      </section>

      <SectionCard
        title={`Saldos entre participantes (${participantBalances.length})`}
        ariaLabel="Saldos entre participantes"
      >
        {participantBalances.length === 0 ? (
          <EmptyState message="Nenhum saldo pendente entre participantes. Quando você dividir despesas ou receitas aceitas, os valores a pagar e a receber aparecerão aqui." />
        ) : (
          participantBalances.map((balance) => {
            const isReceivable = balance.netBalanceCents > 0;
            return (
              <div key={`${balance.counterpartyUserId}-${balance.currencyCode}`} className={pageStyles.rowItem}>
                <div className={styles.cardBody}>
                  <div className={styles.badgesRow}>
                    <span className={pageStyles.rowTitle}>{balance.counterpartyName}</span>
                    <StatusBadge tone={isReceivable ? 'brand' : 'warning'}>
                      {isReceivable ? 'A receber' : 'A pagar'}
                    </StatusBadge>
                  </div>
                  <span className={pageStyles.rowMeta}>
                    Saldo líquido:{' '}
                    <strong>{formatMoneyCents(Math.abs(balance.netBalanceCents), balance.currencyCode)}</strong>
                  </span>
                </div>
                <div className={styles.actionsRow}>
                  <Button
                    appearance="primary"
                    size="small"
                    icon={<MoneyRegular />}
                    onClick={() => onRecordSettlement(balance)}
                  >
                    Registrar acerto
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </SectionCard>

      {settlements.length > 0 ? (
        <SectionCard title={`Acertos registrados (${settlements.length})`} ariaLabel="Histórico de acertos de contas">
          {settlements.map((settlement) => (
            <div key={settlement.id} className={pageStyles.rowItem}>
              <div className={styles.cardBody}>
                <div className={styles.badgesRow}>
                  <span className={pageStyles.rowTitle}>
                    {settlement.direction === 'pay'
                      ? `Pago para ${settlement.counterpartyName}`
                      : `Recebido de ${settlement.counterpartyName}`}
                  </span>
                  <StatusBadge tone="brand">
                    {formatMoneyCents(settlement.amountCents, settlement.currencyCode)}
                  </StatusBadge>
                </div>
                <span className={pageStyles.rowMeta}>
                  Data: {formatIsoDateBr(settlement.settledOn)} · Minha conta:{' '}
                  <strong>
                    {settlement.myFinancialAccountId
                      ? (accountNameById.get(settlement.myFinancialAccountId) ?? 'Conta vinculada')
                      : 'Não vinculada'}
                  </strong>
                  {settlement.notes ? ` · ${settlement.notes}` : ''}
                </span>
              </div>
              <div className={styles.actionsRow}>
                <Button appearance="secondary" size="small" onClick={() => onLinkAccount(settlement)}>
                  {settlement.myFinancialAccountId ? 'Alterar conta' : 'Vincular conta'}
                </Button>
              </div>
            </div>
          ))}
        </SectionCard>
      ) : null}
    </>
  );
}
