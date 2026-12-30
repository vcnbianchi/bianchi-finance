import { DEFAULT_CURRENCY_CODE, DEFAULT_LOCALE, DEFAULT_TIMEZONE, type YearMonth } from './common.js';
import { isValidIanaTimeZone, MAX_MONEY_CENTS, toCurrencyCode } from './money.js';

const CURRENCY_FORMATTER_CACHE = new Map<string, Intl.NumberFormat>();
const ISO_DATE_FORMATTER_CACHE = new Map<string, Intl.DateTimeFormat>();
const DATE_TIME_FORMATTER_CACHE = new Map<string, Intl.DateTimeFormat>();

function getCurrencyFormatter(currencyCode: string, locale: string): Intl.NumberFormat {
  const normalizedCurrency = toCurrencyCode(currencyCode);
  const key = `${locale}|${normalizedCurrency}`;
  let formatter = CURRENCY_FORMATTER_CACHE.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: normalizedCurrency,
    });
    CURRENCY_FORMATTER_CACHE.set(key, formatter);
  }
  return formatter;
}

function getIsoDateFormatter(timeZone: string): Intl.DateTimeFormat {
  const trimmed = timeZone.trim();
  if (!isValidIanaTimeZone(trimmed)) {
    throw new RangeError(`Invalid IANA timezone: "${timeZone}".`);
  }
  let formatter = ISO_DATE_FORMATTER_CACHE.get(trimmed);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: trimmed,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    ISO_DATE_FORMATTER_CACHE.set(trimmed, formatter);
  }
  return formatter;
}

/**
 * Formats an integer cent amount in the explicitly supplied ISO 4217 currency code.
 * Rejects non-safe integers instead of silently producing imprecise output.
 */
export function formatMoneyCents(cents: number, currencyCode: string, locale: string = DEFAULT_LOCALE): string {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError('Monetary value must be a safe integer in cents.');
  }
  return getCurrencyFormatter(currencyCode, locale).format(cents / 100);
}

/**
 * Convenience wrapper for BRL formatting using explicit currency-as-data formatter.
 */
export function formatCentsBrl(cents: number): string {
  return formatMoneyCents(cents, DEFAULT_CURRENCY_CODE, DEFAULT_LOCALE);
}

/**
 * Masks raw typed input as currency with thousands separator using an explicit ISO 4217 currency code
 * and enforces the single domain ceiling (MAX_MONEY_CENTS).
 */
export function maskCurrencyInput(
  rawValue: string,
  currencyCode: string,
  locale: string = DEFAULT_LOCALE,
): { formatted: string; cents: number } {
  const isNegative = rawValue.includes('-');
  const digitsOnly = rawValue.replace(/\D/g, '');
  let safeCents = 0;
  if (digitsOnly) {
    const parsedBigInt = BigInt(digitsOnly);
    const maxBigInt = BigInt(MAX_MONEY_CENTS);
    safeCents = parsedBigInt > maxBigInt ? MAX_MONEY_CENTS : Number(parsedBigInt);
  }
  const signedCents = isNegative && safeCents > 0 ? -safeCents : safeCents;

  return {
    formatted: formatMoneyCents(signedCents, currencyCode, locale),
    cents: signedCents,
  };
}

/**
 * Masks raw typed input as Brazilian BRL currency with thousands separator (e.g. "250000" -> "R$ 2.500,00").
 */
export function maskBrlCurrencyInput(rawValue: string): { formatted: string; cents: number } {
  return maskCurrencyInput(rawValue, DEFAULT_CURRENCY_CODE, DEFAULT_LOCALE);
}

/**
 * Parses a pt-BR or decimal currency string (e.g. "1.234,56", "1234.56", "-50,00", "US$ 10,50", "EUR 20,00")
 * into integer cents without floating-point drift. Returns null if invalid or above MAX_MONEY_CENTS.
 */
export function parseCurrencyInputToCents(raw: string): number | null {
  const strippedCurrency = raw
    .replace(/^(?:\s*[A-Z]{2,3}\s+|\s*(?:R\$|US\$|CA\$|AU\$|[$€£¥])\s*)/i, '')
    .replace(/\s*(?:R\$|US\$|CA\$|AU\$|[$€£¥])\s*/gi, '')
    .replace(/\s+/g, '')
    .trim();
  if (!strippedCurrency) return null;

  const isNegative = strippedCurrency.startsWith('-');
  const unsigned = strippedCurrency.replace(/^[+-]/, '');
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
  const centsBig = BigInt(wholePart) * 100n + BigInt(paddedFrac);
  if (centsBig > BigInt(MAX_MONEY_CENTS)) return null;

  const cents = Number(centsBig);
  if (!Number.isSafeInteger(cents)) return null;

  return isNegative && cents > 0 ? -cents : cents;
}

/**
 * Parses a currency string into exact integer cents.
 */
export function parseBrlInputToCents(raw: string): number | null {
  return parseCurrencyInputToCents(raw);
}

/**
 * Returns today's calendar date (YYYY-MM-DD) in an explicit IANA timezone.
 */
export function getTodayIsoDate(timeZone: string, now: Date = new Date()): string {
  return getIsoDateFormatter(timeZone).format(now);
}

/**
 * Returns today's calendar date (YYYY-MM-DD) in Brazil time (America/Sao_Paulo).
 */
export function getTodayIsoBrt(now: Date = new Date()): string {
  return getTodayIsoDate(DEFAULT_TIMEZONE, now);
}

/**
 * Formats an ISO timestamp string in an explicit IANA timezone.
 */
export function formatDateTimeInTimeZone(
  isoTimestamp: string,
  timeZone: string,
  locale: string = DEFAULT_LOCALE,
): string {
  const trimmedTz = timeZone.trim();
  if (!isValidIanaTimeZone(trimmedTz)) {
    throw new RangeError(`Invalid IANA timezone: "${timeZone}".`);
  }
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return isoTimestamp;

  const key = `${locale}|${trimmedTz}`;
  let formatter = DATE_TIME_FORMATTER_CACHE.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: trimmedTz,
    });
    DATE_TIME_FORMATTER_CACHE.set(key, formatter);
  }
  return formatter.format(date);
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
