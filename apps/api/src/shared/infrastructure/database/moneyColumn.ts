import { toSafeIntegerCents } from '@bianchi-finance/shared';
import { customType } from 'drizzle-orm/pg-core';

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
    return toSafeIntegerCents(value);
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
  return toSafeIntegerCents(raw);
}

/**
 * Safely converts an aggregated SQL `COUNT(...)` value into a non-negative JS safe integer.
 */
export function parseDbSafeIntCount(raw: unknown): number {
  if (raw === null || raw === undefined) {
    return 0;
  }
  const value = toSafeIntegerCents(raw);
  if (value < 0) {
    throw new RangeError('Database count cannot be negative.');
  }
  return value;
}
