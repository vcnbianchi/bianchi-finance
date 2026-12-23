export interface StatementCycleInfo {
  referenceYear: number;
  referenceMonth: number;
  closingDate: string;
  dueDate: string;
}

const BRT_ISO_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function formatIsoDate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Returns today's calendar date (YYYY-MM-DD) in Brazil time (America/Sao_Paulo)
 * so statement closing/opening transitions match pt-BR local days instead of UTC.
 */
export function getTodayIsoBrt(now: Date = new Date()): string {
  return BRT_ISO_DATE_FORMATTER.format(now);
}

export function isValidIsoCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1) return false;
  return day <= daysInMonth(year, month);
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
