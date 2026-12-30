import { calculateEqualSplitCents, calculatePercentageSplitCents } from '@bianchi-finance/shared';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../../../shared/domain/errors/domainError.js';
import { SplitAllocation } from './splitAllocation.js';

function bpsPartitionArb(minParticipants = 2, maxParticipants = 8): fc.Arbitrary<number[]> {
  return fc.integer({ min: minParticipants, max: maxParticipants }).chain((count) =>
    fc
      .uniqueArray(fc.integer({ min: 1, max: 9_999 }), {
        minLength: count - 1,
        maxLength: count - 1,
      })
      .map((cuts) => {
        const sorted = [...cuts].sort((a, b) => a - b);
        const result: number[] = [];
        let prev = 0;
        for (const cut of sorted) {
          result.push(cut - prev);
          prev = cut;
        }
        result.push(10_000 - prev);
        return result;
      }),
  );
}

describe('SplitAllocation invariants (property-based)', () => {
  it('accepts every equal split produced by calculateEqualSplitCents and rejects any 1-cent sum drift', () => {
    fc.assert(
      fc.property(
        fc
          .integer({ min: 2, max: 12 })
          .chain((count) =>
            fc.tuple(
              fc.integer({ min: count, max: 50_000_000 }),
              fc.constant(count),
              fc.integer({ min: 0, max: count - 1 }),
            ),
          ),
        ([totalCents, count, remainderIdx]) => {
          const amounts = calculateEqualSplitCents(totalCents, count, remainderIdx);
          const allocation = SplitAllocation.create(
            totalCents,
            'equal',
            amounts.map((shareAmountCents) => ({ shareAmountCents, sharePercentageBps: null })),
          );

          expect(allocation.totalAmountCents).toBe(totalCents);
          expect(allocation.items.reduce((sum, item) => sum + item.shareAmountCents, 0)).toBe(totalCents);

          // Perturbing any share by +1 cent must fail exact-sum validation
          const drifted = allocation.items.map((item, idx) =>
            idx === 0 ? { ...item, shareAmountCents: item.shareAmountCents + 1 } : item,
          );
          expect(() => SplitAllocation.create(totalCents, 'equal', drifted)).toThrow(ValidationError);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('accepts every valid percentage split produced by calculatePercentageSplitCents', () => {
    fc.assert(
      fc.property(
        bpsPartitionArb(2, 8).chain((bpsList) => {
          const minTotal = Math.ceil(10_000 / Math.min(...bpsList));
          return fc.tuple(
            fc.integer({ min: minTotal, max: Math.max(minTotal, 50_000_000) }),
            fc.constant(bpsList),
            fc.integer({ min: 0, max: bpsList.length - 1 }),
          );
        }),
        ([totalCents, bpsList, remainderIdx]) => {
          const amounts = calculatePercentageSplitCents(totalCents, bpsList, remainderIdx);
          const allocation = SplitAllocation.create(
            totalCents,
            'percentage',
            amounts.map((shareAmountCents, idx) => ({
              shareAmountCents,
              sharePercentageBps: bpsList[idx]!,
            })),
          );

          expect(allocation.items.reduce((sum, item) => sum + item.shareAmountCents, 0)).toBe(totalCents);
          expect(allocation.items.reduce((sum, item) => sum + (item.sharePercentageBps ?? 0), 0)).toBe(10_000);
        },
      ),
      { numRuns: 200 },
    );
  });
});
