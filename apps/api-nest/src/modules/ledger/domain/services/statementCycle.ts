import {
  isValidIsoCalendarDate,
  shiftYearMonth,
  type StatementStatus,
} from '@bianchi-finance/shared';

export interface StatementCycleInfo {
  referenceYear: number;
  referenceMonth: number;
  closingDate: string;
  dueDate: string;
}

export interface StatementTotals {
  totalExpensesCents: number;
  refundCreditsCents: number;
  paidAmountCents: number;
  remainingBalanceCents: number;
  status: StatementStatus;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatIsoDate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

export function clampDayToMonth(year: number, month: number, day: number): string {
  const maxDay = daysInMonth(year, month);
  const clamped = Math.min(Math.max(1, day), maxDay);
  return formatIsoDate(year, month, clamped);
}

export function addMonths(
  year: number,
  month: number,
  delta: number,
): { year: number; month: number } {
  return shiftYearMonth({ year, month }, delta);
}

function buildStatementCycle(
  closingPeriod: { year: number; month: number },
  closingDay: number,
  dueDay: number,
): StatementCycleInfo {
  const closingDate = clampDayToMonth(closingPeriod.year, closingPeriod.month, closingDay);
  const duePeriod =
    dueDay >= closingDay ? closingPeriod : addMonths(closingPeriod.year, closingPeriod.month, 1);
  const dueDate = clampDayToMonth(duePeriod.year, duePeriod.month, dueDay);

  return {
    referenceYear: duePeriod.year,
    referenceMonth: duePeriod.month,
    closingDate,
    dueDate,
  };
}

/**
 * Resolves the Statement cycle (referenceYear/referenceMonth = due month, plus closingDate and dueDate)
 * for a purchase date given the Credit Card's closingDay and dueDay.
 */
export function resolveStatementCycleForDate(
  purchaseIsoDate: string,
  closingDay: number,
  dueDay: number,
): StatementCycleInfo {
  if (!isValidIsoCalendarDate(purchaseIsoDate)) {
    throw new Error(`Invalid calendar date: ${purchaseIsoDate}`);
  }

  const [purchaseYear, purchaseMonth] = purchaseIsoDate.split('-').map(Number) as [number, number];

  const closingInPurchaseMonth = clampDayToMonth(purchaseYear, purchaseMonth, closingDay);
  const closingPeriod =
    purchaseIsoDate <= closingInPurchaseMonth
      ? { year: purchaseYear, month: purchaseMonth }
      : addMonths(purchaseYear, purchaseMonth, 1);

  return buildStatementCycle(closingPeriod, closingDay, dueDay);
}

export interface InstallmentScheduleEntry {
  installmentNumber: number;
  occurredOn: string;
  statementCycle: StatementCycleInfo;
}

/**
 * Generates N consecutive monthly statement cycles and per-installment dates
 * starting from the purchase date and the credit card's closing/due days.
 */
export function resolveInstallmentSchedule(
  purchaseIsoDate: string,
  closingDay: number,
  dueDay: number,
  totalInstallments: number,
): InstallmentScheduleEntry[] {
  if (!Number.isInteger(totalInstallments) || totalInstallments < 2) {
    throw new RangeError('Total installments must be an integer greater than or equal to 2.');
  }

  const firstCycle = resolveStatementCycleForDate(purchaseIsoDate, closingDay, dueDay);
  const [purchaseYear, purchaseMonth, purchaseDay] = purchaseIsoDate
    .split('-')
    .map(Number) as [number, number, number];
  const [firstClosingYear, firstClosingMonth] = firstCycle.closingDate
    .split('-')
    .map(Number) as [number, number];

  const entries: InstallmentScheduleEntry[] = [];
  for (let offset = 0; offset < totalInstallments; offset += 1) {
    const occurredPeriod = addMonths(purchaseYear, purchaseMonth, offset);
    const occurredOn = clampDayToMonth(occurredPeriod.year, occurredPeriod.month, purchaseDay);
    const closingPeriod = addMonths(firstClosingYear, firstClosingMonth, offset);

    entries.push({
      installmentNumber: offset + 1,
      occurredOn,
      statementCycle: buildStatementCycle(closingPeriod, closingDay, dueDay),
    });
  }

  return entries;
}

/**
 * Single TypeScript source of truth for Credit Card Statement totals & status (ADR-0006),
 * replacing PostgreSQL v_statement_summaries.
 */
export function computeStatementTotals(input: {
  closingDate: string;
  todayIsoBrt: string;
  totalExpensesCents: number;
  refundCreditsCents: number;
  paidAmountCents: number;
}): StatementTotals {
  const remainingBalanceCents =
    input.totalExpensesCents - input.paidAmountCents - input.refundCreditsCents;

  let status: StatementStatus;
  if (
    input.totalExpensesCents > 0 &&
    input.paidAmountCents + input.refundCreditsCents >= input.totalExpensesCents
  ) {
    status = 'paid';
  } else if (input.todayIsoBrt > input.closingDate) {
    status = 'closed';
  } else {
    status = 'open';
  }

  return {
    totalExpensesCents: input.totalExpensesCents,
    refundCreditsCents: input.refundCreditsCents,
    paidAmountCents: input.paidAmountCents,
    remainingBalanceCents,
    status,
  };
}
