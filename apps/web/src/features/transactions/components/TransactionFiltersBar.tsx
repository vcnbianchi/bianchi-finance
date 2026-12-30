import {
  TRANSACTION_TYPES,
  UNCATEGORIZED_CATEGORY_FILTER,
  type CategoryDto,
  type CategoryFilter,
  type CreditCardDto,
  type FinancialAccountDto,
  type StatementDto,
  type TransactionType,
} from '@bianchi-finance/shared';
import { Button, Dropdown, Field, Input, Option, makeStyles, tokens } from '@fluentui/react-components';
import { FilterDismissRegular, SearchRegular } from '@fluentui/react-icons';
import {
  TRANSACTION_TYPE_META,
  formatStatementLabel,
  hasAnyActiveFilter,
  type TransactionFilterState,
} from '../../../shared/model/financeMetadata.js';
import { usePageStyles } from '../../../shared/styles/pageStyles.js';
import { SectionCard } from '../../../shared/ui/index.js';

const useStyles = makeStyles({
  filtersGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
    gap: tokens.spacingHorizontalM,
    alignItems: 'end',
  },
  filtersActions: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalM,
  },
});

export interface TransactionFiltersBarProps {
  filters: TransactionFilterState;
  totalItems: number;
  accounts: FinancialAccountDto[];
  creditCards: CreditCardDto[];
  categories: CategoryDto[];
  statementOptions: StatementDto[];
  accountNameById: Map<string, string>;
  cardNameById: Map<string, string>;
  categoryNameById: Map<string, string>;
  statementById: Map<string, StatementDto>;
  onPatchFilters: (patch: Partial<TransactionFilterState>) => void;
  onClearFilters: () => void;
}

export function TransactionFiltersBar({
  filters,
  totalItems,
  accounts,
  creditCards,
  categories,
  statementOptions,
  accountNameById,
  cardNameById,
  categoryNameById,
  statementById,
  onPatchFilters,
  onClearFilters,
}: TransactionFiltersBarProps) {
  const pageStyles = usePageStyles();
  const styles = useStyles();
  const activeFilters = hasAnyActiveFilter(filters);

  return (
    <SectionCard ariaLabel="Filtros de transações">
      <div className={styles.filtersGrid}>
        <Field label="Buscar na descrição">
          <Input
            className={pageStyles.fullWidthControl}
            contentBefore={<SearchRegular />}
            value={filters.search}
            onChange={(_, data) => onPatchFilters({ search: data.value })}
            placeholder="Ex.: Mercado, Salário..."
          />
        </Field>

        <Field label="Data inicial">
          <Input
            className={pageStyles.fullWidthControl}
            type="date"
            value={filters.startDate}
            onChange={(_, data) => onPatchFilters({ startDate: data.value })}
          />
        </Field>

        <Field label="Data final">
          <Input
            className={pageStyles.fullWidthControl}
            type="date"
            value={filters.endDate}
            onChange={(_, data) => onPatchFilters({ endDate: data.value })}
          />
        </Field>

        <Field label="Tipo">
          <Dropdown
            className={pageStyles.fullWidthControl}
            value={filters.type ? TRANSACTION_TYPE_META[filters.type].label : 'Todos'}
            selectedOptions={[filters.type]}
            onOptionSelect={(_, data) => onPatchFilters({ type: (data.optionValue ?? '') as TransactionType | '' })}
          >
            <Option value="" text="Todos">
              Todos
            </Option>
            {TRANSACTION_TYPES.map((t) => (
              <Option key={t} value={t} text={TRANSACTION_TYPE_META[t].label}>
                {TRANSACTION_TYPE_META[t].label}
              </Option>
            ))}
          </Dropdown>
        </Field>

        <Field label="Conta financeira">
          <Dropdown
            className={pageStyles.fullWidthControl}
            value={filters.financialAccountId ? (accountNameById.get(filters.financialAccountId) ?? 'Todas') : 'Todas'}
            selectedOptions={[filters.financialAccountId]}
            onOptionSelect={(_, data) => onPatchFilters({ financialAccountId: data.optionValue ?? '' })}
          >
            <Option value="" text="Todas">
              Todas
            </Option>
            {accounts.map((acc) => (
              <Option key={acc.id} value={acc.id} text={acc.name}>
                {acc.name}
              </Option>
            ))}
          </Dropdown>
        </Field>

        <Field label="Cartão de crédito">
          <Dropdown
            className={pageStyles.fullWidthControl}
            value={filters.creditCardId ? (cardNameById.get(filters.creditCardId) ?? 'Todos') : 'Todos'}
            selectedOptions={[filters.creditCardId]}
            onOptionSelect={(_, data) => onPatchFilters({ creditCardId: data.optionValue ?? '', statementId: '' })}
          >
            <Option value="" text="Todos">
              Todos
            </Option>
            {creditCards.map((card) => (
              <Option key={card.id} value={card.id} text={card.name}>
                {card.name}
              </Option>
            ))}
          </Dropdown>
        </Field>

        <Field label="Fatura">
          <Dropdown
            className={pageStyles.fullWidthControl}
            value={
              filters.statementId && statementById.has(filters.statementId)
                ? formatStatementLabel(
                    statementById.get(filters.statementId)!,
                    filters.creditCardId
                      ? undefined
                      : cardNameById.get(statementById.get(filters.statementId)!.creditCardId),
                  )
                : 'Todas'
            }
            selectedOptions={[filters.statementId]}
            onOptionSelect={(_, data) => onPatchFilters({ statementId: data.optionValue ?? '' })}
          >
            <Option value="" text="Todas">
              Todas
            </Option>
            {statementOptions.map((stmt) => {
              const label = formatStatementLabel(
                stmt,
                filters.creditCardId ? undefined : cardNameById.get(stmt.creditCardId),
              );
              return (
                <Option key={stmt.id} value={stmt.id} text={label}>
                  {label}
                </Option>
              );
            })}
          </Dropdown>
        </Field>

        <Field label="Categoria">
          <Dropdown
            className={pageStyles.fullWidthControl}
            value={
              filters.categoryId === UNCATEGORIZED_CATEGORY_FILTER
                ? 'Sem categoria'
                : filters.categoryId
                  ? (categoryNameById.get(filters.categoryId) ?? 'Todas')
                  : 'Todas'
            }
            selectedOptions={[filters.categoryId]}
            onOptionSelect={(_, data) =>
              onPatchFilters({ categoryId: (data.optionValue ?? '') as CategoryFilter | '' })
            }
          >
            <Option value="" text="Todas">
              Todas
            </Option>
            <Option value={UNCATEGORIZED_CATEGORY_FILTER} text="Sem categoria">
              Sem categoria
            </Option>
            {categories.map((cat) => (
              <Option key={cat.id} value={cat.id} text={cat.name}>
                {cat.name}
              </Option>
            ))}
          </Dropdown>
        </Field>
      </div>

      <div className={styles.filtersActions}>
        <span className={pageStyles.rowMeta}>
          {totalItems} {totalItems === 1 ? 'transação encontrada' : 'transações encontradas'}
        </span>
        {activeFilters ? (
          <Button appearance="subtle" icon={<FilterDismissRegular />} onClick={onClearFilters}>
            Limpar filtros
          </Button>
        ) : null}
      </div>
    </SectionCard>
  );
}
