import { DEFAULT_CURRENCY_CODE, DEFAULT_LOCALE, DEFAULT_TIMEZONE, type YearMonth } from './common.js';

export function formatCentsBrl(cents: number): string {
  return new Intl.NumberFormat(DEFAULT_LOCALE, {
    style: 'currency',
    currency: DEFAULT_CURRENCY_CODE,
  }).format(cents / 100);
}

/**
 * Masks raw typed input as Brazilian BRL currency with thousands separator (e.g. "250000" -> "R$ 2.500,00").
 */
export function maskBrlCurrencyInput(rawValue: string): { formatted: string; cents: number } {
  const isNegative = rawValue.includes('-');
  const digitsOnly = rawValue.replace(/\D/g, '');
  const numericCents = digitsOnly ? Number(digitsOnly) : 0;
  const safeCents = Number.isSafeInteger(numericCents) ? numericCents : 0;
  const signedCents = isNegative && safeCents > 0 ? -safeCents : safeCents;

  return {
    formatted: formatCentsBrl(signedCents),
    cents: signedCents,
  };
}

/**
 * Parses a pt-BR or decimal currency string (e.g. "1.234,56", "1234.56", "-50,00")
 * into integer cents without floating-point drift. Returns null if invalid.
 */
export function parseBrlInputToCents(raw: string): number | null {
  const cleaned = raw.replace(/R\$/gi, '').replace(/\s+/g, '').trim();
  if (!cleaned) return null;

  const isNegative = cleaned.startsWith('-');
  const unsigned = cleaned.replace(/^[+-]/, '');
  if (!unsigned) return null;

  let normalized = unsigned;
  if (unsigned.includes(',')) {
    if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(unsigned)) {
      return null;
    }
    normalized = unsigned.replace(/\./g, '').replace(',', '.');
  } else if (!/^\d+(\.\d{1,2})?$/.test(unsigned)) {
    return null;
  }

  const [wholePart, fracPart = ''] = normalized.split('.');
  if (!wholePart) return null;

  const paddedFrac = fracPart.padEnd(2, '0');
  const cents = Number(wholePart) * 100 + Number(paddedFrac);
  if (!Number.isSafeInteger(cents)) return null;

  return isNegative ? -cents : cents;
}

const BRT_ISO_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: DEFAULT_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Returns today's calendar date (YYYY-MM-DD) in Brazil time (America/Sao_Paulo).
 */
export function getTodayIsoBrt(now: Date = new Date()): string {
  return BRT_ISO_DATE_FORMATTER.format(now);
}

/**
 * Shifts a calendar YearMonth by `delta` months (positive or negative).
 */
export function shiftYearMonth(period: YearMonth, delta: number): YearMonth {
  const zeroBased = period.year * 12 + (period.month - 1) + delta;
  const year = Math.floor(zeroBased / 12);
  const month = (((zeroBased % 12) + 12) % 12) + 1;
  return { year, month };
}

/**
 * Formats a file size in bytes into a human-readable pt-BR label (B, KB, MB).
 */
export function formatFileSizeBr(sizeBytes: number): string {
  if (!Number.isFinite(sizeBytes) || sizeBytes < 0) return '0 B';
  if (sizeBytes < 1024) return `${Math.round(sizeBytes)} B`;
  if (sizeBytes < 1024 * 1024) {
    return `${(sizeBytes / 1024).toLocaleString(DEFAULT_LOCALE, { maximumFractionDigits: 1 })} KB`;
  }
  return `${(sizeBytes / (1024 * 1024)).toLocaleString(DEFAULT_LOCALE, { maximumFractionDigits: 2 })} MB`;
}

/**
 * Formats an ISO calendar date ("YYYY-MM-DD") to pt-BR ("DD/MM/YYYY").
 */
export function formatIsoDateBr(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/**
 * Formats integer cents into a plain pt-BR decimal string for editable inputs (e.g., 12345 -> "123,45").
 */
export function formatCentsForInput(cents: number): string {
  if (!Number.isSafeInteger(cents)) return '0,00';
  return (cents / 100).toFixed(2).replace('.', ',');
}

/**
 * Parses a pt-BR or decimal percentage string ("50", "33,33", "12.5%") into integer basis points (1..9999).
 * Returns null if invalid or outside 0.01%..99.99%.
 */
export function parsePercentToBps(raw: string): number | null {
  const cleaned = raw.replace(/%/g, '').replace(/\s+/g, '').replace(',', '.').trim();
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ''] = cleaned.split('.');
  const bps = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return Number.isInteger(bps) && bps >= 1 && bps <= 9999 ? bps : null;
}
