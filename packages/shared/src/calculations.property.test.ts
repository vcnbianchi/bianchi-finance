import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  calculateEqualSplitCents,
  calculatePercentageSplitCents,
  calculateProportionalRefundCents,
  splitInstallmentCents,
  validateExactSplitSum,
} from './calculations.js';
import { MAX_INSTALLMENTS, MIN_INSTALLMENTS } from './common.js';

/**
 * Arbitrary generating a valid basis-point partition of 10,000 bps across 2..12 participants
 * where every participant receives at least 1 bps (0.01%) and at most 9,999 bps (99.99%).
 */
function bpsPartitionArb(minParticipants = 2, maxParticipants = 12): fc.Arbitrary<number[]> {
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

describe('financial calculation invariants (property-based)', () => {
  it('splitInstallmentCents always conserves exact cents, keeps positive installments, and puts remainder on index 0', () => {
    fc.assert(
      fc.property(
        fc
          .integer({ min: MIN_INSTALLMENTS, max: MAX_INSTALLMENTS })
          .chain((installments) =>
            fc.tuple(fc.integer({ min: installments, max: 100_000_000 }), fc.constant(installments)),
          ),
        ([totalAmountCents, totalInstallments]) => {
          const installments = splitInstallmentCents(totalAmountCents, totalInstallments);

          expect(installments).toHaveLength(totalInstallments);
          expect(installments.every((cents) => Number.isSafeInteger(cents) && cents >= 1)).toBe(true);
          expect(installments.reduce((sum, value) => sum + value, 0)).toBe(totalAmountCents);

          const base = Math.floor(totalAmountCents / totalInstallments);
          const remainder = totalAmountCents % totalInstallments;
          expect(installments[0]).toBe(base + remainder);
          for (let i = 1; i < installments.length; i += 1) {
            expect(installments[i]).toBe(base);
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it('calculateEqualSplitCents always conserves exact cents and routes remainder exclusively to remainderRecipientIndex', () => {
    fc.assert(
      fc.property(
        fc
          .integer({ min: 2, max: 20 })
          .chain((participantCount) =>
            fc.tuple(
              fc.integer({ min: participantCount, max: 100_000_000 }),
              fc.constant(participantCount),
              fc.integer({ min: 0, max: participantCount - 1 }),
            ),
          ),
        ([totalAmountCents, participantCount, remainderRecipientIndex]) => {
          const shares = calculateEqualSplitCents(totalAmountCents, participantCount, remainderRecipientIndex);

          expect(shares).toHaveLength(participantCount);
          expect(validateExactSplitSum(totalAmountCents, shares)).toBe(true);

          const base = Math.floor(totalAmountCents / participantCount);
          const remainder = totalAmountCents % participantCount;

          shares.forEach((share, idx) => {
            expect(share).toBe(idx === remainderRecipientIndex ? base + remainder : base);
          });
        },
      ),
      { numRuns: 300 },
    );
  });

  it('calculatePercentageSplitCents always conserves exact cents whenever every participant receives at least 1 cent', () => {
    fc.assert(
      fc.property(
        bpsPartitionArb(2, 10).chain((bpsList) => {
          const minBps = Math.min(...bpsList);
          // Ensure floor(total * minBps / 10000) >= 1 so every participant is guaranteed >= 1 cent
          const minTotalCents = Math.ceil(10_000 / minBps);
          return fc.tuple(
            fc.integer({ min: minTotalCents, max: Math.max(minTotalCents, 100_000_000) }),
            fc.constant(bpsList),
            fc.integer({ min: 0, max: bpsList.length - 1 }),
          );
        }),
        ([totalAmountCents, bpsList, remainderRecipientIndex]) => {
          const shares = calculatePercentageSplitCents(totalAmountCents, bpsList, remainderRecipientIndex);

          expect(shares).toHaveLength(bpsList.length);
          expect(validateExactSplitSum(totalAmountCents, shares)).toBe(true);

          const floors = bpsList.map((bps) => Math.floor((totalAmountCents * bps) / 10_000));
          const remainder = totalAmountCents - floors.reduce((sum, v) => sum + v, 0);

          shares.forEach((share, idx) => {
            expect(share).toBe(idx === remainderRecipientIndex ? floors[idx]! + remainder : floors[idx]!);
          });
        },
      ),
      { numRuns: 300 },
    );
  });

  it('calculateProportionalRefundCents conserves exact cents, never exceeds any participant remaining share, and handles sequential partial refunds', () => {
    fc.assert(
      fc.property(
        fc
          .array(fc.integer({ min: 0, max: 5_000_000 }), { minLength: 1, maxLength: 12 })
          .filter((shares) => shares.some((s) => s > 0))
          .chain((shares) => {
            const totalRemaining = shares.reduce((sum, s) => sum + s, 0);
            return fc.tuple(
              fc.constant(shares),
              fc.integer({ min: 1, max: totalRemaining }),
              fc.integer({ min: 0, max: shares.length - 1 }),
            );
          }),
        ([remainingShares, refundAmountCents, priorityIndex]) => {
          const allocations = calculateProportionalRefundCents(refundAmountCents, remainingShares, priorityIndex);

          expect(allocations).toHaveLength(remainingShares.length);
          expect(allocations.reduce((sum, v) => sum + v, 0)).toBe(refundAmountCents);

          allocations.forEach((allocated, idx) => {
            expect(Number.isSafeInteger(allocated)).toBe(true);
            expect(allocated).toBeGreaterThanOrEqual(0);
            expect(allocated).toBeLessThanOrEqual(remainingShares[idx]!);
            if (remainingShares[idx] === 0) {
              expect(allocated).toBe(0);
            }
          });

          // Full refund after a partial refund must exhaust the exact remaining balance
          const afterFirst = remainingShares.map((s, i) => s - allocations[i]!);
          const leftTotal = afterFirst.reduce((sum, v) => sum + v, 0);
          if (leftTotal > 0) {
            const finalRefund = calculateProportionalRefundCents(leftTotal, afterFirst, priorityIndex);
            expect(finalRefund).toEqual(afterFirst);
            const combined = allocations.map((a, i) => a + finalRefund[i]!);
            expect(combined).toEqual(remainingShares);
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it('calculateProportionalRefundCents obeys Hamilton quota bounds (floor <= allocation <= ceil)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 1_000_000 }), { minLength: 2, maxLength: 8 }).chain((shares) => {
          const total = shares.reduce((a, b) => a + b, 0);
          return fc.tuple(fc.constant(shares), fc.integer({ min: 1, max: total }));
        }),
        ([shares, refund]) => {
          const totalBig = BigInt(shares.reduce((a, b) => a + b, 0));
          const refundBig = BigInt(refund);
          const allocations = calculateProportionalRefundCents(refund, shares, 0);

          allocations.forEach((alloc, idx) => {
            const num = refundBig * BigInt(shares[idx]!);
            const lower = Number(num / totalBig);
            const upper = num % totalBig === 0n ? lower : lower + 1;
            expect(alloc).toBeGreaterThanOrEqual(lower);
            expect(alloc).toBeLessThanOrEqual(upper);
          });
        },
      ),
      { numRuns: 250 },
    );
  });
});
