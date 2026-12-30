import {
  DEFAULT_LOCALE,
  DEFAULT_TIMEZONE,
  MAX_INSTALLMENTS,
  MIN_INSTALLMENTS,
  formatIsoDateBr,
  type CategoryFilter,
  type StatementDto,
  type StatementStatus,
  type TransactionType,
  type YearMonth,
} from '@bianchi-finance/shared';
import type { StatusBadgeTone } from '../ui/StatusBadge.js';

export const MONTH_NAMES_PT_BR = [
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

export function getCurrentLocalYearMonth(): YearMonth {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export function formatMonthLabel(period: YearMonth): string {
  const name = MONTH_NAMES_PT_BR[period.month - 1] ?? String(period.month).padStart(2, '0');
  return `${name} de ${period.year}`;
}

const BRT_DATETIME_FORMATTER = new Intl.DateTimeFormat(DEFAULT_LOCALE, {
  timeZone: DEFAULT_TIMEZONE,
  dateStyle: 'short',
  timeStyle: 'short',
});

export function formatDateTimeBrt(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return isoTimestamp;
  return BRT_DATETIME_FORMATTER.format(parsed);
}

export const STATEMENT_STATUS_LABELS: Record<StatementStatus, string> = {
  open: 'Aberta',
  closed: 'Fechada',
  paid: 'Paga',
};

export const STATEMENT_STATUS_TONES: Record<StatementStatus, StatusBadgeTone> = {
  open: 'brand',
  closed: 'neutral',
  paid: 'success',
};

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

export function formatStatementLabel(stmt: StatementDto, cardName?: string): string {
  const period = `${String(stmt.referenceMonth).padStart(2, '0')}/${stmt.referenceYear}`;
  const prefix = cardName ? `${cardName} — ` : '';
  return `${prefix}Fatura ${period} (Vence ${formatIsoDateBr(stmt.dueDate)})`;
}

/**
 * Selects the nearest open Statement (smallest referenceYear/referenceMonth) so future
 * installment statements do not hide the current month's open statement.
 * Falls back to the most recent statement when none are open.
 */
export function selectCurrentOpenStatement(statements: readonly StatementDto[]): StatementDto | null {
  if (statements.length === 0) return null;

  const openStatements = statements.filter((s) => s.status === 'open');
  if (openStatements.length > 0) {
    return openStatements.reduce((earliest, candidate) => {
      if (candidate.referenceYear !== earliest.referenceYear) {
        return candidate.referenceYear < earliest.referenceYear ? candidate : earliest;
      }
      return candidate.referenceMonth < earliest.referenceMonth ? candidate : earliest;
    });
  }

  return statements.reduce((latest, candidate) => {
    if (candidate.referenceYear !== latest.referenceYear) {
      return candidate.referenceYear > latest.referenceYear ? candidate : latest;
    }
    return candidate.referenceMonth > latest.referenceMonth ? candidate : latest;
  });
}

export function validateInstallmentInputs(totalAmountCents: number, totalInstallments: number): string | null {
  if (
    !Number.isInteger(totalInstallments) ||
    totalInstallments < MIN_INSTALLMENTS ||
    totalInstallments > MAX_INSTALLMENTS
  ) {
    return `Informe entre ${MIN_INSTALLMENTS} e ${MAX_INSTALLMENTS} parcelas.`;
  }
  if (totalAmountCents < totalInstallments) {
    return 'O valor total deve ser suficiente para gerar ao menos R$ 0,01 por parcela.';
  }
  return null;
}

export function includeSelectedArchived<T extends { id: string; archivedAt: string | null }>(
  allItems: readonly T[],
  selectedIds: Array<string | null | undefined>,
): T[] {
  const selectedSet = new Set(selectedIds.filter((id): id is string => Boolean(id)));
  return allItems.filter((item) => item.archivedAt === null || selectedSet.has(item.id));
}
