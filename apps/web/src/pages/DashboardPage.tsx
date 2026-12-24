import {
  BANK_LABELS,
  CARD_BRAND_LABELS,
  FINANCIAL_ACCOUNT_TYPE_LABELS,
  formatCentsBrl,
  formatIsoDateBr,
  shiftYearMonth,
  type AuthUser,
  type DashboardResponse,
  type YearMonth,
} from '@bianchi-finance/shared';
import {
  Body1,
  Button,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  Spinner,
  makeStyles,
  mergeClasses,
} from '@fluentui/react-components';
import {
  ArrowSwapFilled,
  BuildingBankFilled,
  ChevronLeftRegular,
  ChevronRightRegular,
  PaymentFilled,
  PeopleFilled,
  TagFilled,
} from '@fluentui/react-icons';
import { useEffect, useState } from 'react';
import { BankLogo, CardBrandLogo } from '../components/BrandLogos.js';
import { STATEMENT_STATUS_LABELS } from '../components/transactions/transactionMetadata.js';
import { fetchDashboard } from '../services/reportingClient.js';
import { useLedgerPageStyles } from '../styles/ledgerPageStyles.js';

const MONTH_NAMES_PT_BR = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

function getCurrentLocalYearMonth(): YearMonth {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

function formatMonthLabel(period: YearMonth): string {
  const name = MONTH_NAMES_PT_BR[period.month - 1] ?? String(period.month).padStart(2, '0');
  return `${name} de ${period.year}`;
}

const useStyles = makeStyles({
  headerControls: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    flexWrap: 'wrap',
  },
  monthPicker: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '6px',
    backgroundColor: '#FFFFFF',
    border: '1px solid #D1D1D1',
    borderRadius: '6px',
    paddingTop: '2px',
    paddingBottom: '2px',
    paddingLeft: '4px',
    paddingRight: '4px',
  },
  monthLabel: {
    minWidth: '140px',
    textAlign: 'center',
    fontSize: '13px',
    fontWeight: 600,
    color: '#242424',
  },
  kpiValueLarge: {
    fontSize: '22px',
    lineHeight: '28px',
  },
  twoColSections: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
    gap: '16px',
    alignItems: 'start',
  },
  sectionHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '12px',
    flexWrap: 'wrap',
  },
  sectionTitleGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  sectionIcon: {
    width: '28px',
    height: '28px',
    borderRadius: '6px',
    backgroundColor: '#EBF3FC',
    color: '#0F6CBD',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '16px',
    flexShrink: 0,
  },
  sectionTitle: {
    margin: 0,
    fontSize: '16px',
    fontWeight: 600,
    color: '#242424',
    lineHeight: '22px',
  },
  rowLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    minWidth: 0,
  },
  rowInfo: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    minWidth: 0,
  },
  rowAmount: {
    fontSize: '14px',
    fontWeight: 600,
    color: '#242424',
    whiteSpace: 'nowrap',
  },
  rowAmountNegative: {
    color: '#B10E1C',
  },
  statementRight: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: '4px',
    flexShrink: 0,
  },
  statementBadge: {
    borderRadius: '4px',
    paddingTop: '2px',
    paddingBottom: '2px',
    paddingLeft: '8px',
    paddingRight: '8px',
    fontSize: '11px',
    fontWeight: 600,
    lineHeight: '16px',
    backgroundColor: '#F5F5F5',
    border: '1px solid #E0E0E0',
    color: '#616161',
  },
  statementBadgeOpen: {
    backgroundColor: '#EBF3FC',
    border: '1px solid #B4D6FA',
    color: '#0F6CBD',
  },
  statementBadgePaid: {
    backgroundColor: '#DFF6DD',
    border: '1px solid #9FD89F',
    color: '#107C10',
  },
  categoryRow: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    backgroundColor: '#FAFAFA',
    border: '1px solid #EDEBE9',
    borderRadius: '6px',
    paddingTop: '10px',
    paddingBottom: '10px',
    paddingLeft: '14px',
    paddingRight: '14px',
  },
  categoryTop: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '12px',
  },
  progressTrack: {
    width: '100%',
    height: '6px',
    borderRadius: '999px',
    backgroundColor: '#E5E5E5',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: '999px',
    backgroundColor: '#0F6CBD',
  },
  emptyState: {
    padding: '12px',
    textAlign: 'center',
    color: '#616161',
  },
});

interface DashboardPageProps {
  user: AuthUser;
  onNavigate: (path: string) => void;
}

export function DashboardPage({ user, onNavigate }: DashboardPageProps) {
  const sharedStyles = useLedgerPageStyles();
  const styles = useStyles();

  const currentMonth = getCurrentLocalYearMonth();
  const [period, setPeriod] = useState<YearMonth>(currentMonth);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isCurrentMonth =
    period.year === currentMonth.year && period.month === currentMonth.month;

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    setIsLoading(true);
    setErrorMessage(null);

    fetchDashboard(period, controller.signal)
      .then((data) => {
        if (!active) return;
        setDashboard(data);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof DOMException && error.name === 'AbortError') return;
        // Never keep a previous month's figures visible under the newly selected month on error.
        setDashboard(null);
        setErrorMessage(error instanceof Error ? error.message : 'Erro ao carregar o dashboard.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [period, reloadNonce]);

  const totalCategoryExpenses = dashboard?.monthlySummary.totalExpenseCents ?? 0;

  return (
    <>
      <div className={sharedStyles.headerRow}>
        <div className={sharedStyles.headerText}>
          <h1 className={sharedStyles.pageTitle}>Olá, {user.name}</h1>
          <span className={sharedStyles.pageSubtitle}>
            Visão geral dos seus saldos, faturas e despesas mensais em BRL.
          </span>
        </div>

        <div className={styles.headerControls}>
          {isLoading && dashboard ? <Spinner size="tiny" aria-label="Atualizando mês..." /> : null}
          <div className={styles.monthPicker} role="group" aria-label="Selecionar mês de referência">
            <Button
              appearance="subtle"
              size="small"
              icon={<ChevronLeftRegular />}
              aria-label="Mês anterior"
              disabled={period.year <= 2000 && period.month <= 1}
              onClick={() => setPeriod((p) => shiftYearMonth(p, -1))}
            />
            <span className={styles.monthLabel}>{formatMonthLabel(period)}</span>
            <Button
              appearance="subtle"
              size="small"
              icon={<ChevronRightRegular />}
              aria-label="Próximo mês"
              disabled={period.year >= 2100 && period.month >= 12}
              onClick={() => setPeriod((p) => shiftYearMonth(p, 1))}
            />
          </div>

          {!isCurrentMonth ? (
            <Button
              appearance="secondary"
              onClick={() => setPeriod(getCurrentLocalYearMonth())}
            >
              Mês atual
            </Button>
          ) : null}

          <Button
            appearance="primary"
            icon={<ArrowSwapFilled />}
            className={sharedStyles.primaryButton}
            onClick={() => onNavigate('/transactions')}
          >
            Transações
          </Button>
        </div>
      </div>

      {errorMessage ? (
        <MessageBar intent="error">
          <MessageBarBody>{errorMessage}</MessageBarBody>
          <MessageBarActions>
            <Button size="small" onClick={() => setReloadNonce((n) => n + 1)}>
              Tentar novamente
            </Button>
          </MessageBarActions>
        </MessageBar>
      ) : null}

      {isLoading && !dashboard ? (
        <section className={sharedStyles.listCard}>
          <div style={{ padding: '24px', display: 'flex', justifyContent: 'center' }}>
            <Spinner label="Carregando resumo financeiro..." />
          </div>
        </section>
      ) : dashboard ? (
        <>
          <section className={sharedStyles.summaryGrid} aria-label="Resumo financeiro do mês">
            <div className={sharedStyles.summaryCard}>
              <span className={sharedStyles.summaryLabel}>Saldo consolidado</span>
              <span
                className={mergeClasses(
                  sharedStyles.summaryValue,
                  styles.kpiValueLarge,
                  dashboard.consolidatedBalanceCents < 0
                    ? sharedStyles.summaryExpense
                    : sharedStyles.summaryBrand,
                )}
              >
                {formatCentsBrl(dashboard.consolidatedBalanceCents)}
              </span>
              <span className={sharedStyles.summaryNote}>
                {dashboard.accounts.length}{' '}
                {dashboard.accounts.length === 1 ? 'conta ativa' : 'contas ativas'}
              </span>
            </div>

            <div className={sharedStyles.summaryCard}>
              <span className={sharedStyles.summaryLabel}>Receitas do mês</span>
              <span
                className={mergeClasses(
                  sharedStyles.summaryValue,
                  styles.kpiValueLarge,
                  sharedStyles.summaryIncome,
                )}
              >
                {formatCentsBrl(dashboard.monthlySummary.totalIncomeCents)}
              </span>
              <span className={sharedStyles.summaryNote}>
                {formatMonthLabel({
                  year: dashboard.referenceYear,
                  month: dashboard.referenceMonth,
                })}
              </span>
            </div>

            <div className={sharedStyles.summaryCard}>
              <span className={sharedStyles.summaryLabel}>Despesas do mês</span>
              <span
                className={mergeClasses(
                  sharedStyles.summaryValue,
                  styles.kpiValueLarge,
                  sharedStyles.summaryExpense,
                )}
              >
                {formatCentsBrl(dashboard.monthlySummary.totalExpenseCents)}
              </span>
              <span className={sharedStyles.summaryNote}>
                Inclui compras à vista e parcelas do mês
              </span>
            </div>

            <div className={sharedStyles.summaryCard}>
              <span className={sharedStyles.summaryLabel}>Balanço líquido</span>
              <span
                className={mergeClasses(
                  sharedStyles.summaryValue,
                  styles.kpiValueLarge,
                  dashboard.monthlySummary.netBalanceCents >= 0
                    ? sharedStyles.summaryIncome
                    : sharedStyles.summaryExpense,
                )}
              >
                {formatCentsBrl(dashboard.monthlySummary.netBalanceCents)}
              </span>
              <span className={sharedStyles.summaryNote}>
                Transferências e pagamentos de fatura não distorcem este valor
              </span>
            </div>
          </section>

          <div className={styles.twoColSections}>
            <section className={sharedStyles.listCard} aria-label="Saldos por conta financeira">
              <div className={styles.sectionHeader}>
                <div className={styles.sectionTitleGroup}>
                  <span className={styles.sectionIcon} aria-hidden="true">
                    <BuildingBankFilled />
                  </span>
                  <h2 className={styles.sectionTitle}>Contas Financeiras</h2>
                </div>
                <Button appearance="subtle" size="small" onClick={() => onNavigate('/accounts')}>
                  Gerenciar contas
                </Button>
              </div>

              {dashboard.accounts.length === 0 ? (
                <div className={styles.emptyState}>
                  <Body1>Nenhuma conta ativa cadastrada.</Body1>
                </div>
              ) : (
                dashboard.accounts.map((account) => (
                  <div key={account.id} className={sharedStyles.rowItem}>
                    <div className={styles.rowLeft}>
                      <BankLogo bankCode={account.bankCode} size={32} />
                      <div className={styles.rowInfo}>
                        <span className={sharedStyles.rowTitle}>{account.name}</span>
                        <span className={sharedStyles.rowMeta}>
                          {BANK_LABELS[account.bankCode]} ·{' '}
                          {FINANCIAL_ACCOUNT_TYPE_LABELS[account.type]}
                        </span>
                      </div>
                    </div>
                    <span
                      className={mergeClasses(
                        styles.rowAmount,
                        account.currentBalanceCents < 0 && styles.rowAmountNegative,
                      )}
                    >
                      {formatCentsBrl(account.currentBalanceCents)}
                    </span>
                  </div>
                ))
              )}
            </section>

            <section className={sharedStyles.listCard} aria-label="Faturas de cartão no mês">
              <div className={styles.sectionHeader}>
                <div className={styles.sectionTitleGroup}>
                  <span className={styles.sectionIcon} aria-hidden="true">
                    <PaymentFilled />
                  </span>
                  <h2 className={styles.sectionTitle}>Faturas do Mês</h2>
                </div>
                <Button
                  appearance="subtle"
                  size="small"
                  onClick={() => onNavigate('/credit-cards')}
                >
                  Gerenciar cartões
                </Button>
              </div>

              {dashboard.statements.length === 0 ? (
                <div className={styles.emptyState}>
                  <Body1>Nenhuma fatura registrada para este mês.</Body1>
                </div>
              ) : (
                <>
                  {dashboard.statements.map((stmt) => (
                    <div key={stmt.statementId} className={sharedStyles.rowItem}>
                      <div className={styles.rowLeft}>
                        <CardBrandLogo brand={stmt.creditCardBrand} size={26} />
                        <div className={styles.rowInfo}>
                          <span className={sharedStyles.rowTitle}>{stmt.creditCardName}</span>
                          <span className={sharedStyles.rowMeta}>
                            {CARD_BRAND_LABELS[stmt.creditCardBrand]} · Fecha{' '}
                            {formatIsoDateBr(stmt.closingDate)} · Vence{' '}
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
                        <span className={styles.rowAmount}>
                          {formatCentsBrl(stmt.remainingBalanceCents)}
                        </span>
                        <span
                          className={mergeClasses(
                            styles.statementBadge,
                            stmt.status === 'open' && styles.statementBadgeOpen,
                            stmt.status === 'paid' && styles.statementBadgePaid,
                          )}
                        >
                          {STATEMENT_STATUS_LABELS[stmt.status]}
                        </span>
                      </div>
                    </div>
                  ))}

                  <span className={sharedStyles.rowMeta}>
                    Total de compras nas faturas: {formatCentsBrl(dashboard.totalStatementsExpensesCents)} · Em aberto:{' '}
                    {formatCentsBrl(dashboard.totalStatementsRemainingCents)}
                  </span>
                </>
              )}
            </section>
          </div>

          <section className={sharedStyles.listCard} aria-label="Saldos entre participantes">
            <div className={styles.sectionHeader}>
              <div className={styles.sectionTitleGroup}>
                <span className={styles.sectionIcon} aria-hidden="true">
                  <PeopleFilled />
                </span>
                <h2 className={styles.sectionTitle}>Saldos Compartilhados</h2>
              </div>
              <Button appearance="subtle" size="small" onClick={() => onNavigate('/shared')}>
                Gerenciar acertos
              </Button>
            </div>

            <span className={sharedStyles.rowMeta}>
              A receber: <strong>{formatCentsBrl(dashboard.totalReceivableCents)}</strong> · A pagar:{' '}
              <strong>{formatCentsBrl(dashboard.totalPayableCents)}</strong>
            </span>

            {dashboard.participantBalances.length === 0 ? (
              <div className={styles.emptyState}>
                <Body1>Nenhum saldo pendente entre participantes.</Body1>
              </div>
            ) : (
              dashboard.participantBalances.map((item) => {
                const isReceivable = item.netBalanceCents > 0;
                return (
                  <div key={item.counterpartyUserId} className={sharedStyles.rowItem}>
                    <div className={styles.rowInfo}>
                      <span className={sharedStyles.rowTitle}>{item.counterpartyName}</span>
                      <span className={sharedStyles.rowMeta}>
                        {isReceivable ? 'Você tem a receber' : 'Você tem a pagar'}
                      </span>
                    </div>
                    <span
                      className={mergeClasses(
                        styles.rowAmount,
                        !isReceivable && styles.rowAmountNegative,
                      )}
                    >
                      {isReceivable ? '+' : '-'}
                      {formatCentsBrl(Math.abs(item.netBalanceCents))}
                    </span>
                  </div>
                );
              })
            )}
          </section>

          <section className={sharedStyles.listCard} aria-label="Despesas por categoria no mês">
            <div className={styles.sectionHeader}>
              <div className={styles.sectionTitleGroup}>
                <span className={styles.sectionIcon} aria-hidden="true">
                  <TagFilled />
                </span>
                <h2 className={styles.sectionTitle}>Despesas por Categoria</h2>
              </div>
              <Button appearance="subtle" size="small" onClick={() => onNavigate('/categories')}>
                Gerenciar categorias
              </Button>
            </div>

            {dashboard.expensesByCategory.length === 0 ? (
              <div className={styles.emptyState}>
                <Body1>Nenhuma despesa registrada neste mês.</Body1>
              </div>
            ) : (
              dashboard.expensesByCategory.map((item) => {
                const pct =
                  totalCategoryExpenses > 0
                    ? Math.round((item.totalExpenseCents / totalCategoryExpenses) * 100)
                    : 0;
                return (
                  <div key={item.categoryId ?? 'uncategorized'} className={styles.categoryRow}>
                    <div className={styles.categoryTop}>
                      <div>
                        <span className={sharedStyles.rowTitle}>{item.categoryName}</span>{' '}
                        <span className={sharedStyles.rowMeta}>
                          ({item.transactionCount}{' '}
                          {item.transactionCount === 1 ? 'lançamento' : 'lançamentos'} · {pct}%)
                        </span>
                      </div>
                      <span className={styles.rowAmount}>
                        {formatCentsBrl(item.totalExpenseCents)}
                      </span>
                    </div>
                    <div className={styles.progressTrack} aria-hidden="true">
                      <div
                        className={styles.progressFill}
                        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </section>
        </>
      ) : null}
    </>
  );
}
