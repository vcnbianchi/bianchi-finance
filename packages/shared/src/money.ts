/**
 * Safe monetary arithmetic, branded MoneyCents, ISO 4217 currency codes, and IANA timezone validation.
 * Single domain ceiling prevents silent floating-point precision loss across JS, PostgreSQL BIGINT, and JSON.
 */

/**
 * Single domain ceiling for individual monetary values in minor units (cents):
 * 999,999,999,999 cents (~10 billion units of currency).
 * Stays >9,000x below Number.MAX_SAFE_INTEGER so sums and basis-point operations remain safe.
 */
export const MAX_MONEY_CENTS = 999_999_999_999 as const;
export const MIN_MONEY_CENTS = -MAX_MONEY_CENTS;

declare const moneyCentsBrand: unique symbol;
declare const currencyCodeBrand: unique symbol;

export type MoneyCents = number & { readonly [moneyCentsBrand]: 'MoneyCents' };
export type CurrencyCode = string & { readonly [currencyCodeBrand]: 'CurrencyCode' };

export interface Money {
  readonly amountCents: MoneyCents;
  readonly currencyCode: CurrencyCode;
}

const CURRENCY_CODE_REGEX = /^[A-Z]{3}$/;
const SIGNED_INTEGER_STRING_REGEX = /^[+-]?\d+$/;
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);

export function isSafeMoneyCents(value: unknown): value is MoneyCents {
  return (
    typeof value === 'number' && Number.isSafeInteger(value) && value >= MIN_MONEY_CENTS && value <= MAX_MONEY_CENTS
  );
}

export function toMoneyCents(value: number): MoneyCents {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError('Monetary value must be a safe integer in cents.');
  }
  if (value < MIN_MONEY_CENTS || value > MAX_MONEY_CENTS) {
    throw new RangeError(
      `Monetary value exceeds the supported domain ceiling (${MIN_MONEY_CENTS}..${MAX_MONEY_CENTS} cents).`,
    );
  }
  return value as MoneyCents;
}

export function toPositiveMoneyCents(value: number): MoneyCents {
  const cents = toMoneyCents(value);
  if (cents <= 0) {
    throw new RangeError('Monetary value must be a positive safe integer in cents.');
  }
  return cents;
}

export function toNonNegativeMoneyCents(value: number): MoneyCents {
  const cents = toMoneyCents(value);
  if (cents < 0) {
    throw new RangeError('Monetary value cannot be negative.');
  }
  return cents;
}

/**
 * Converts a database / wire integer representation (`number`, `string`, or `bigint`)
 * into a JS safe integer, rejecting values outside `Number.MIN_SAFE_INTEGER..Number.MAX_SAFE_INTEGER`
 * rather than silently losing precision.
 */
export function toSafeIntegerCents(value: unknown): number {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) {
      throw new RangeError('Integer cent value is outside the JavaScript safe integer range.');
    }
    return value;
  }

  if (typeof value === 'bigint') {
    if (value < MIN_SAFE_BIGINT || value > MAX_SAFE_BIGINT) {
      throw new RangeError('BigInt cent value exceeds JavaScript safe integer bounds.');
    }
    return Number(value);
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!SIGNED_INTEGER_STRING_REGEX.test(trimmed)) {
      throw new RangeError(`Invalid integer cent string: "${value}".`);
    }
    const parsed = BigInt(trimmed);
    if (parsed < MIN_SAFE_BIGINT || parsed > MAX_SAFE_BIGINT) {
      throw new RangeError('Parsed cent value exceeds JavaScript safe integer bounds.');
    }
    return Number(parsed);
  }

  throw new RangeError('Unsupported monetary cent value type.');
}

export function safeAddCents(a: number, b: number): number {
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) {
    throw new RangeError('Operands for safeAddCents must be safe integers.');
  }
  const sum = BigInt(a) + BigInt(b);
  if (sum < MIN_SAFE_BIGINT || sum > MAX_SAFE_BIGINT) {
    throw new RangeError('Monetary addition overflowed JavaScript safe integer bounds.');
  }
  return Number(sum);
}

export function safeSubtractCents(a: number, b: number): number {
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) {
    throw new RangeError('Operands for safeSubtractCents must be safe integers.');
  }
  const diff = BigInt(a) - BigInt(b);
  if (diff < MIN_SAFE_BIGINT || diff > MAX_SAFE_BIGINT) {
    throw new RangeError('Monetary subtraction overflowed JavaScript safe integer bounds.');
  }
  return Number(diff);
}

export function safeSumCents(values: Iterable<number>): number {
  let acc = 0n;
  for (const value of values) {
    if (!Number.isSafeInteger(value)) {
      throw new RangeError('All values in safeSumCents must be safe integers.');
    }
    acc += BigInt(value);
  }
  if (acc < MIN_SAFE_BIGINT || acc > MAX_SAFE_BIGINT) {
    throw new RangeError('Monetary sum overflowed JavaScript safe integer bounds.');
  }
  return Number(acc);
}

export function isValidCurrencyCode(value: unknown): value is CurrencyCode {
  return typeof value === 'string' && CURRENCY_CODE_REGEX.test(value);
}

export function toCurrencyCode(value: string): CurrencyCode {
  const normalized = value.trim().toUpperCase();
  if (!CURRENCY_CODE_REGEX.test(normalized)) {
    throw new RangeError(`Invalid ISO 4217 currency code: "${value}".`);
  }
  return normalized as CurrencyCode;
}

export function createMoney(amountCents: number, currencyCode: string): Money {
  return {
    amountCents: toMoneyCents(amountCents),
    currencyCode: toCurrencyCode(currencyCode),
  };
}

export function assertSameCurrency(leftCurrency: string, rightCurrency: string): CurrencyCode {
  const left = toCurrencyCode(leftCurrency);
  const right = toCurrencyCode(rightCurrency);
  if (left !== right) {
    throw new RangeError(`Currency mismatch: cannot combine ${left} with ${right}.`);
  }
  return left;
}

export function addMoney(a: Money, b: Money): Money {
  const currencyCode = assertSameCurrency(a.currencyCode, b.currencyCode);
  return {
    amountCents: toMoneyCents(safeAddCents(a.amountCents, b.amountCents)),
    currencyCode,
  };
}

export function subtractMoney(a: Money, b: Money): Money {
  const currencyCode = assertSameCurrency(a.currencyCode, b.currencyCode);
  return {
    amountCents: toMoneyCents(safeSubtractCents(a.amountCents, b.amountCents)),
    currencyCode,
  };
}

export function sumMoney(items: readonly Money[], currencyCode: string): Money {
  const targetCurrency = toCurrencyCode(currencyCode);
  let total = 0;
  for (const item of items) {
    assertSameCurrency(targetCurrency, item.currencyCode);
    total = safeAddCents(total, item.amountCents);
  }
  return {
    amountCents: toMoneyCents(total),
    currencyCode: targetCurrency,
  };
}

const IANA_TIMEZONE_FORMAT_REGEX = /^[A-Za-z0-9_+-]+(?:\/[A-Za-z0-9_+-]+)*$/;
const VALID_TIMEZONES_CACHE = new Map<string, boolean>();

export function isValidIanaTimeZone(value: string): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 64 || !IANA_TIMEZONE_FORMAT_REGEX.test(trimmed)) {
    return false;
  }

  const cached = VALID_TIMEZONES_CACHE.get(trimmed);
  if (cached !== undefined) {
    return cached;
  }

  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: trimmed });
    VALID_TIMEZONES_CACHE.set(trimmed, true);
    return true;
  } catch {
    VALID_TIMEZONES_CACHE.set(trimmed, false);
    return false;
  }
}
