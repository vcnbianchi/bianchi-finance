import {
  Button,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  Spinner,
  makeStyles,
  tokens,
} from '@fluentui/react-components';
import { ArrowSwapFilled, ChevronLeftRegular, ChevronRightRegular } from '@fluentui/react-icons';
import { useNavigate } from 'react-router';
import { resolveApiErrorMessage } from '../../../shared/api/index.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { LoadingState, PageHeader, SectionCard } from '../../../shared/ui/index.js';
import { useAuthSession } from '../../auth/index.js';
import { DashboardAccountsSection } from '../components/DashboardAccountsSection.js';
import { DashboardCategoriesSection } from '../components/DashboardCategoriesSection.js';
import { DashboardSharedBalancesSection } from '../components/DashboardSharedBalancesSection.js';
import { DashboardStatementsSection } from '../components/DashboardStatementsSection.js';
import { DashboardSummaryCards } from '../components/DashboardSummaryCards.js';
import { formatMonthLabel, useDashboardPeriod, useDashboardQuery } from '../hooks/useDashboard.js';

const useStyles = makeStyles({
  monthPicker: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalXS,
    backgroundColor: tokens.colorNeutralBackground1,
    border: `1px solid ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadiusMedium,
    paddingTop: '2px',
    paddingBottom: '2px',
    paddingLeft: tokens.spacingHorizontalXXS,
    paddingRight: tokens.spacingHorizontalXXS,
  },
  monthLabel: {
    minWidth: '140px',
    textAlign: 'center',
    fontSize: tokens.fontSizeBase200,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
  },
  twoColSections: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
    gap: tokens.spacingHorizontalL,
    alignItems: 'start',
  },
});

export function DashboardPage() {
  const sharedStyles = usePageStyles();
  const styles = useStyles();
  const navigate = useNavigate();
  const { user } = useAuthSession();

  const { period, isCurrentMonth, canGoPrevious, canGoNext, goToPreviousMonth, goToNextMonth, goToCurrentMonth } =
    useDashboardPeriod();
  const dashboardQuery = useDashboardQuery(period);

  if (!user) return null;

  const dashboard = dashboardQuery.data ?? null;
  const errorMessage = dashboardQuery.isError
    ? resolveApiErrorMessage(dashboardQuery.error, 'Erro ao carregar o dashboard.')
    : null;

  return (
    <>
      <PageHeader
        title={`Olá, ${user.name}`}
        subtitle={`Visão geral dos seus saldos, faturas e despesas mensais (${dashboard?.currencyCode ?? user.defaultCurrencyCode}).`}
        actions={
          <>
            {dashboardQuery.isFetching && dashboard ? <Spinner size="tiny" aria-label="Atualizando mês..." /> : null}
            <div className={styles.monthPicker} role="group" aria-label="Selecionar mês de referência">
              <Button
                appearance="subtle"
                size="small"
                icon={<ChevronLeftRegular />}
                aria-label="Mês anterior"
                disabled={!canGoPrevious}
                onClick={goToPreviousMonth}
              />
              <span className={styles.monthLabel}>{formatMonthLabel(period)}</span>
              <Button
                appearance="subtle"
                size="small"
                icon={<ChevronRightRegular />}
                aria-label="Próximo mês"
                disabled={!canGoNext}
                onClick={goToNextMonth}
              />
            </div>

            {!isCurrentMonth ? (
              <Button appearance="secondary" onClick={goToCurrentMonth}>
                Mês atual
              </Button>
            ) : null}

            <Button
              appearance="primary"
              icon={<ArrowSwapFilled />}
              className={sharedStyles.primaryButton}
              onClick={() => navigate('/transactions')}
            >
              Transações
            </Button>
          </>
        }
      />

      {errorMessage ? (
        <MessageBar intent="error">
          <MessageBarBody>{errorMessage}</MessageBarBody>
          <MessageBarActions>
            <Button size="small" onClick={() => void dashboardQuery.refetch()}>
              Tentar novamente
            </Button>
          </MessageBarActions>
        </MessageBar>
      ) : null}

      {dashboardQuery.isPending ? (
        <SectionCard>
          <LoadingState label="Carregando resumo financeiro..." />
        </SectionCard>
      ) : dashboard ? (
        <>
          <DashboardSummaryCards dashboard={dashboard} />

          <div className={styles.twoColSections}>
            <DashboardAccountsSection accounts={dashboard.accounts} onManageAccounts={() => navigate('/accounts')} />
            <DashboardStatementsSection
              currencyCode={dashboard.currencyCode}
              statements={dashboard.statements}
              totalStatementsExpensesCents={dashboard.totalStatementsExpensesCents}
              totalStatementsRemainingCents={dashboard.totalStatementsRemainingCents}
              onManageCards={() => navigate('/credit-cards')}
            />
          </div>

          <DashboardSharedBalancesSection
            currencyCode={dashboard.currencyCode}
            participantBalances={dashboard.participantBalances}
            totalReceivableCents={dashboard.totalReceivableCents}
            totalPayableCents={dashboard.totalPayableCents}
            onManageSharing={() => navigate('/shared')}
          />

          <DashboardCategoriesSection
            currencyCode={dashboard.currencyCode}
            expensesByCategory={dashboard.expensesByCategory}
            totalExpenseCents={dashboard.monthlySummary.totalExpenseCents}
            onManageCategories={() => navigate('/categories')}
          />
        </>
      ) : null}
    </>
  );
}
