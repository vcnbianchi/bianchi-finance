import {
  formatIsoDateBr,
  type CategoryFilter,
  type StatementDto,
  type TransactionType,
} from '@bianchi-finance/shared';

export interface TransactionTypeMeta {
  label: string;
  amountPrefix: '+ ' | '- ' | '';
  tone: 'income' | 'expense' | 'transfer' | 'payment';
  supportsCategory: boolean;
}

export const TRANSACTION_TYPE_META: Record<TransactionType, TransactionTypeMeta> = {
  income: {
    label: 'Receita',
    amountPrefix: '+ ',
    tone: 'income',
    supportsCategory: true,
  },
  expense: {
    label: 'Despesa',
    amountPrefix: '- ',
    tone: 'expense',
    supportsCategory: true,
  },
  transfer: {
    label: 'Transferência',
    amountPrefix: '',
    tone: 'transfer',
    supportsCategory: false,
  },
  statement_payment: {
    label: 'Pagamento de fatura',
    amountPrefix: '',
    tone: 'payment',
    supportsCategory: false,
  },
};

export interface TransactionFilterState {
  search: string;
  startDate: string;
  endDate: string;
  type: TransactionType | '';
  financialAccountId: string;
  creditCardId: string;
  statementId: string;
  categoryId: CategoryFilter | '';
}

export const INITIAL_TRANSACTION_FILTERS: TransactionFilterState = {
  search: '',
  startDate: '',
  endDate: '',
  type: '',
  financialAccountId: '',
  creditCardId: '',
  statementId: '',
  categoryId: '',
};

export function hasAnyActiveFilter(filters: TransactionFilterState): boolean {
  return Boolean(
    filters.search.trim() ||
      filters.startDate ||
      filters.endDate ||
      filters.type ||
      filters.financialAccountId ||
      filters.creditCardId ||
      filters.statementId ||
      filters.categoryId,
  );
}

export function getTodayIsoLocal(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatStatementLabel(stmt: StatementDto, cardName?: string): string {
  const period = `${String(stmt.referenceMonth).padStart(2, '0')}/${stmt.referenceYear}`;
  const prefix = cardName ? `${cardName} — ` : '';
  return `${prefix}Fatura ${period} (Vence ${formatIsoDateBr(stmt.dueDate)})`;
}
