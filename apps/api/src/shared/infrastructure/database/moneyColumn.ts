import { customType } from 'drizzle-orm/pg-core';

const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

/**
 * Self-contained safe integer converter so Drizzle schemas and `pnpm db:migrate`
 * work on a fresh checkout before `@bianchi-finance/shared` is compiled.
 */
function parseSafeInteger(value: unknown): number {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) {
      throw new RangeError('Numeric value from PostgreSQL is outside JavaScript safe integer bounds.');
    }
    return value;
  }

  if (typeof value === 'bigint') {
    if (value < MIN_SAFE_BIGINT || value > MAX_SAFE_BIGINT) {
      throw new RangeError('BigInt value from PostgreSQL is outside JavaScript safe integer bounds.');
    }
    return Number(value);
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^-?\d+$/.test(trimmed)) {
      throw new RangeError(`Expected integer value from PostgreSQL, received "${trimmed}".`);
    }
    const parsed = BigInt(trimmed);
    if (parsed < MIN_SAFE_BIGINT || parsed > MAX_SAFE_BIGINT) {
      throw new RangeError('Integer string from PostgreSQL is outside JavaScript safe integer bounds.');
    }
    return Number(parsed);
  }

  throw new RangeError('Unsupported value type from PostgreSQL bigint column.');
}

/**
 * Drizzle PostgreSQL `bigint` column for monetary cent amounts that strictly validates
 * JavaScript safe integer bounds on both read (`fromDriver`) and write (`toDriver`),
 * preventing silent precision loss from raw `bigint({ mode: 'number' })` / `Number(...)`.
 */
export const safeBigintCents = customType<{ data: number; driverData: string | number | bigint }>({
  dataType() {
    return 'bigint';
  },
  toDriver(value: number): string {
    if (!Number.isSafeInteger(value)) {
      throw new RangeError('Refusing to persist unsafe integer cent value to PostgreSQL bigint.');
    }
    return String(value);
  },
  fromDriver(value: string | number | bigint): number {
    return parseSafeInteger(value);
  },
});

/**
 * Safely converts an aggregated SQL `SUM(...)` / `COALESCE(...)` value into a JS safe integer,
 * throwing if the PostgreSQL bigint exceeds `Number.MAX_SAFE_INTEGER`.
 */
export function parseDbSafeIntCents(raw: unknown): number {
  if (raw === null || raw === undefined) {
    return 0;
  }
  return parseSafeInteger(raw);
}

/**
 * Safely converts an aggregated SQL `COUNT(...)` value into a non-negative JS safe integer.
 */
export function parseDbSafeIntCount(raw: unknown): number {
  if (raw === null || raw === undefined) {
    return 0;
  }
  const value = parseSafeInteger(raw);
  if (value < 0) {
    throw new RangeError('Database count cannot be negative.');
  }
  return value;
}
