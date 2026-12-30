import { formatMoneyCents, type DashboardResponse } from '@bianchi-finance/shared';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { StatCard } from '../../../shared/ui/index.js';
import { formatMonthLabel } from '../hooks/useDashboard.js';

interface DashboardSummaryCardsProps {
  dashboard: DashboardResponse;
}

export function DashboardSummaryCards({ dashboard }: DashboardSummaryCardsProps) {
  const sharedStyles = usePageStyles();

  return (
    <section className={sharedStyles.summaryGrid} aria-label="Resumo financeiro do mês">
      <StatCard
        label="Saldo consolidado"
        value={formatMoneyCents(dashboard.consolidatedBalanceCents, dashboard.currencyCode)}
        note={`${dashboard.accounts.length} ${dashboard.accounts.length === 1 ? 'conta ativa' : 'contas ativas'}`}
        tone={dashboard.consolidatedBalanceCents < 0 ? 'danger' : 'brand'}
        large
      />
      <StatCard
        label="Receitas do mês"
        value={formatMoneyCents(dashboard.monthlySummary.totalIncomeCents, dashboard.currencyCode)}
        note={formatMonthLabel({
          year: dashboard.referenceYear,
          month: dashboard.referenceMonth,
        })}
        tone="success"
        large
      />
      <StatCard
        label="Despesas do mês"
        value={formatMoneyCents(dashboard.monthlySummary.totalExpenseCents, dashboard.currencyCode)}
        note="Inclui compras à vista e parcelas do mês"
        tone="danger"
        large
      />
      <StatCard
        label="Balanço líquido"
        value={formatMoneyCents(dashboard.monthlySummary.netBalanceCents, dashboard.currencyCode)}
        note="Transferências e pagamentos de fatura não distorcem este valor"
        tone={dashboard.monthlySummary.netBalanceCents >= 0 ? 'success' : 'danger'}
        large
      />
    </section>
  );
}
