import { formatMoneyCents, type DashboardResponse } from '@bianchi-finance/shared';
import { Button, makeStyles, tokens } from '@fluentui/react-components';
import { TagFilled } from '@fluentui/react-icons';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { EmptyState, SectionCard } from '../../../shared/ui/index.js';

const useStyles = makeStyles({
  categoryRow: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    backgroundColor: tokens.colorNeutralBackground2,
    border: `1px solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusMedium,
    paddingTop: tokens.spacingVerticalS,
    paddingBottom: tokens.spacingVerticalS,
    paddingLeft: tokens.spacingHorizontalM,
    paddingRight: tokens.spacingHorizontalM,
  },
  categoryTop: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: tokens.spacingHorizontalM,
  },
  rowAmount: {
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    color: tokens.colorNeutralForeground1,
    whiteSpace: 'nowrap',
  },
  progressTrack: {
    width: '100%',
    height: '6px',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralBackground4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorBrandBackground,
  },
});

interface DashboardCategoriesSectionProps {
  currencyCode: string;
  expensesByCategory: DashboardResponse['expensesByCategory'];
  totalExpenseCents: number;
  onManageCategories: () => void;
}

export function DashboardCategoriesSection({
  currencyCode,
  expensesByCategory,
  totalExpenseCents,
  onManageCategories,
}: DashboardCategoriesSectionProps) {
  const sharedStyles = usePageStyles();
  const styles = useStyles();

  return (
    <SectionCard
      title="Despesas por Categoria"
      icon={<TagFilled />}
      ariaLabel="Despesas por categoria no mês"
      actions={
        <Button appearance="subtle" size="small" onClick={onManageCategories}>
          Gerenciar categorias
        </Button>
      }
    >
      {expensesByCategory.length === 0 ? (
        <EmptyState message="Nenhuma despesa registrada neste mês." />
      ) : (
        expensesByCategory.map((item) => {
          const pct = totalExpenseCents > 0 ? Math.round((item.totalExpenseCents / totalExpenseCents) * 100) : 0;
          return (
            <div key={item.categoryId ?? 'uncategorized'} className={styles.categoryRow}>
              <div className={styles.categoryTop}>
                <div>
                  <span className={sharedStyles.rowTitle}>{item.categoryName}</span>{' '}
                  <span className={sharedStyles.rowMeta}>
                    ({item.transactionCount} {item.transactionCount === 1 ? 'lançamento' : 'lançamentos'} · {pct}%)
                  </span>
                </div>
                <span className={styles.rowAmount}>{formatMoneyCents(item.totalExpenseCents, currencyCode)}</span>
              </div>
              <div className={styles.progressTrack} aria-hidden="true">
                <div className={styles.progressFill} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
              </div>
            </div>
          );
        })
      )}
    </SectionCard>
  );
}
