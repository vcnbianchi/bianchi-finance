import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../shared/domain/errors/domainError.js';
import { InstallmentPurchase } from './index.js';

describe('InstallmentPurchases Module — Pure DDD Domain (unit)', () => {
  it('enforces entity invariants on InstallmentPurchase', () => {
    const now = new Date('2026-06-01T12:00:00Z');
    expect(() =>
      InstallmentPurchase.create({
        ownerUserId: 'u1',
        creditCardId: 'c1',
        categoryId: null,
        description: 'Notebook',
        totalAmountCents: 2,
        totalInstallments: 3,
        purchaseDate: '2026-06-01',
        now,
      }),
    ).toThrow(ValidationError);
  });
});
