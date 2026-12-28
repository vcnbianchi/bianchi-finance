import { ValidationError } from '../errors/domainError.js';

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export class IsoDate {
  private readonly value: string;
  public readonly year: number;
  public readonly month: number;
  public readonly day: number;

  private constructor(value: string, year: number, month: number, day: number) {
    this.value = value;
    this.year = year;
    this.month = month;
    this.day = day;
  }

  public static parse(raw: string): IsoDate {
    const trimmed = raw.trim();
    const match = ISO_DATE_PATTERN.exec(trimmed);
    if (!match) {
      throw new ValidationError('Data inválida. Use o formato YYYY-MM-DD.', 'INVALID_ISO_DATE');
    }

    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);

    const candidate = new Date(Date.UTC(year, month - 1, day));
    const isExactCalendarDate =
      candidate.getUTCFullYear() === year &&
      candidate.getUTCMonth() === month - 1 &&
      candidate.getUTCDate() === day;

    if (!isExactCalendarDate) {
      throw new ValidationError('Data de calendário inválida.', 'INVALID_ISO_DATE');
    }

    return new IsoDate(trimmed, year, month, day);
  }

  public toString(): string {
    return this.value;
  }

  public equals(other: IsoDate): boolean {
    return this.value === other.value;
  }

  public compareTo(other: IsoDate): -1 | 0 | 1 {
    if (this.value < other.value) return -1;
    if (this.value > other.value) return 1;
    return 0;
  }
}
