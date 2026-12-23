export interface StatementCycleInfo {
  referenceYear: number;
  referenceMonth: number;
  closingDate: string;
  dueDate: string;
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

export function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
  const zeroBased = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(zeroBased / 12);
  const nextMonth = ((zeroBased % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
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
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(purchaseIsoDate);
  if (!match) {
    throw new Error(`Invalid ISO date: ${purchaseIsoDate}`);
  }

  const purchaseYear = Number(match[1]);
  const purchaseMonth = Number(match[2]);
  const purchaseDay = Number(match[3]);

  const maxDayInPurchaseMonth = daysInMonth(purchaseYear, purchaseMonth);
  if (purchaseMonth < 1 || purchaseMonth > 12 || purchaseDay < 1 || purchaseDay > maxDayInPurchaseMonth) {
    throw new Error(`Invalid calendar date: ${purchaseIsoDate}`);
  }

  const closingInPurchaseMonth = clampDayToMonth(purchaseYear, purchaseMonth, closingDay);
  const closingPeriod =
    purchaseIsoDate <= closingInPurchaseMonth
      ? { year: purchaseYear, month: purchaseMonth }
      : addMonths(purchaseYear, purchaseMonth, 1);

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
