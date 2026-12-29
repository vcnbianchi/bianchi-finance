import { isValidIsoCalendarDate, shiftYearMonth } from '@bianchi-finance/shared';
import { ValidationError } from '../../../../shared/domain/errors/domainError.js';

export interface StatementCycleInfo {
  referenceYear: number;
  referenceMonth: number;
  closingDate: string;
  dueDate: string;
}

export interface InstallmentScheduleEntry {
  installmentNumber: number;
  occurredOn: string;
  statementCycle: StatementCycleInfo;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function clampDayToMonth(year: number, month: number, day: number): string {
  const maxDay = daysInMonth(year, month);
  const clamped = Math.min(Math.max(1, day), maxDay);
  return `${year}-${pad2(month)}-${pad2(clamped)}`;
}

function buildStatementCycle(
  closingPeriod: { year: number; month: number },
  closingDay: number,
  dueDay: number,
): StatementCycleInfo {
  const closingDate = clampDayToMonth(closingPeriod.year, closingPeriod.month, closingDay);
  const duePeriod =
    dueDay >= closingDay ? closingPeriod : shiftYearMonth(closingPeriod, 1);
  const dueDate = clampDayToMonth(duePeriod.year, duePeriod.month, dueDay);

  return {
    referenceYear: duePeriod.year,
    referenceMonth: duePeriod.month,
    closingDate,
    dueDate,
  };
}

/**
 * DDD Value Object encapsulating a Credit Card's monthly billing cycle (closingDay & dueDay)
 * and the pure domain rules for statement cycle allocation and installment schedules.
 */
export class BillingCycle {
  public readonly closingDay: number;
  public readonly dueDay: number;

  private constructor(closingDay: number, dueDay: number) {
    this.closingDay = closingDay;
    this.dueDay = dueDay;
  }

  public static create(closingDay: number, dueDay: number): BillingCycle {
    if (!Number.isInteger(closingDay) || closingDay < 1 || closingDay > 31) {
      throw new ValidationError('Dia de fechamento inválido.', 'INVALID_CARD_DAY');
    }
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
      throw new ValidationError('Dia de vencimento inválido.', 'INVALID_CARD_DAY');
    }
    return new BillingCycle(closingDay, dueDay);
  }

  public resolveCycleForDate(purchaseIsoDate: string): StatementCycleInfo {
    if (!isValidIsoCalendarDate(purchaseIsoDate)) {
      throw new ValidationError(`Data inválida: ${purchaseIsoDate}`, 'INVALID_DATE');
    }

    const [purchaseYear, purchaseMonth] = purchaseIsoDate.split('-').map(Number) as [
      number,
      number,
    ];
    const closingInPurchaseMonth = clampDayToMonth(purchaseYear, purchaseMonth, this.closingDay);
    const closingPeriod =
      purchaseIsoDate <= closingInPurchaseMonth
        ? { year: purchaseYear, month: purchaseMonth }
        : shiftYearMonth({ year: purchaseYear, month: purchaseMonth }, 1);

    return buildStatementCycle(closingPeriod, this.closingDay, this.dueDay);
  }

  public resolveInstallmentSchedule(
    purchaseIsoDate: string,
    totalInstallments: number,
  ): InstallmentScheduleEntry[] {
    if (!Number.isInteger(totalInstallments) || totalInstallments < 2) {
      throw new ValidationError(
        'Total de parcelas deve ser um número inteiro maior ou igual a 2.',
        'INVALID_INSTALLMENT_COUNT',
      );
    }

    const firstCycle = this.resolveCycleForDate(purchaseIsoDate);
    const [purchaseYear, purchaseMonth, purchaseDay] = purchaseIsoDate
      .split('-')
      .map(Number) as [number, number, number];
    const [firstClosingYear, firstClosingMonth] = firstCycle.closingDate
      .split('-')
      .map(Number) as [number, number];

    const entries: InstallmentScheduleEntry[] = [];
    for (let offset = 0; offset < totalInstallments; offset += 1) {
      const occurredPeriod = shiftYearMonth({ year: purchaseYear, month: purchaseMonth }, offset);
      const occurredOn = clampDayToMonth(occurredPeriod.year, occurredPeriod.month, purchaseDay);
      const closingPeriod = shiftYearMonth(
        { year: firstClosingYear, month: firstClosingMonth },
        offset,
      );

      entries.push({
        installmentNumber: offset + 1,
        occurredOn,
        statementCycle: buildStatementCycle(closingPeriod, this.closingDay, this.dueDay),
      });
    }

    return entries;
  }
}

export function resolveStatementCycleForDate(
  purchaseIsoDate: string,
  closingDay: number,
  dueDay: number,
): StatementCycleInfo {
  return BillingCycle.create(closingDay, dueDay).resolveCycleForDate(purchaseIsoDate);
}

export function resolveInstallmentSchedule(
  purchaseIsoDate: string,
  closingDay: number,
  dueDay: number,
  totalInstallments: number,
): InstallmentScheduleEntry[] {
  return BillingCycle.create(closingDay, dueDay).resolveInstallmentSchedule(
    purchaseIsoDate,
    totalInstallments,
  );
}
