import { describe, expect, it } from 'vitest';
import {
  API_ERROR_CODES,
  ERROR_CODES,
  PUBLIC_DOMAIN_ERROR_CODES,
  extractCategoryInUseTransactionCount,
  isCsrfOrOriginErrorCode,
  isSessionExpiredErrorCode,
} from './errors.js';

describe('Shared API error contract', () => {
  it('uses consistent UPPER_SNAKE_CASE keys matching values across all catalog entries', () => {
    for (const [key, value] of Object.entries(API_ERROR_CODES)) {
      expect(key).toMatch(/^[A-Z][A-Z0-9_]*$/);
      expect(value).toBe(key);
    }
    expect(Object.keys(API_ERROR_CODES).length).toBe(
      Object.keys(ERROR_CODES).length + Object.keys(PUBLIC_DOMAIN_ERROR_CODES).length,
    );
  });

  it('classifies session-expired and CSRF/origin error codes accurately', () => {
    expect(isSessionExpiredErrorCode(API_ERROR_CODES.AUTH_REQUIRED)).toBe(true);
    expect(isSessionExpiredErrorCode(API_ERROR_CODES.INVALID_SESSION)).toBe(true);
    expect(isSessionExpiredErrorCode(API_ERROR_CODES.INVALID_CREDENTIALS)).toBe(false);
    expect(isSessionExpiredErrorCode(null)).toBe(false);

    expect(isCsrfOrOriginErrorCode(API_ERROR_CODES.INVALID_CSRF_TOKEN)).toBe(true);
    expect(isCsrfOrOriginErrorCode(API_ERROR_CODES.INVALID_ORIGIN)).toBe(true);
    expect(isCsrfOrOriginErrorCode(API_ERROR_CODES.FORBIDDEN)).toBe(false);
  });

  it('extracts transactionCount from CATEGORY_IN_USE details safely', () => {
    expect(extractCategoryInUseTransactionCount({ transactionCount: 4 })).toBe(4);
    expect(extractCategoryInUseTransactionCount({ transactionCount: 0 })).toBe(0);
    expect(extractCategoryInUseTransactionCount({ transactionCount: '4' })).toBeNull();
    expect(extractCategoryInUseTransactionCount(null)).toBeNull();
    expect(extractCategoryInUseTransactionCount(undefined)).toBeNull();
  });
});
