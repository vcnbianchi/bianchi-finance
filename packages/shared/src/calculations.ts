import { MAX_INSTALLMENTS, MIN_INSTALLMENTS } from './common.js';
import { isSafeMoneyCents, MAX_MONEY_CENTS, safeAddCents, toPositiveMoneyCents } from './money.js';

/**
 * Splits a total integer amount in cents across N installments deterministically,
 * allocating any remainder cents to the first installment so the sum equals totalAmountCents exactly.
 */
export function splitInstallmentCents(totalAmountCents: number, totalInstallments: number): number[] {
  const safeTotal = toPositiveMoneyCents(totalAmountCents);
  if (
    !Number.isInteger(totalInstallments) ||
    totalInstallments < MIN_INSTALLMENTS ||
    totalInstallments > MAX_INSTALLMENTS
  ) {
    throw new RangeError(`Total installments must be an integer between ${MIN_INSTALLMENTS} and ${MAX_INSTALLMENTS}.`);
  }
  if (safeTotal < totalInstallments) {
    throw new RangeError('Total amount in cents must be at least 1 cent per installment.');
  }

  const baseCents = Math.floor(safeTotal / totalInstallments);
  const remainderCents = safeTotal % totalInstallments;

  return Array.from({ length: totalInstallments }, (_, index) =>
    index === 0 ? baseCents + remainderCents : baseCents,
  );
}

/**
 * Splits a positive integer amount in cents equally across `participantCount` participants (>= 2).
 * Remainder cents go to `remainderRecipientIndex` (default 0 = Owner) so the sum equals totalAmountCents exactly.
 */
export function calculateEqualSplitCents(
  totalAmountCents: number,
  participantCount: number,
  remainderRecipientIndex: number = 0,
): number[] {
  const safeTotal = toPositiveMoneyCents(totalAmountCents);
  if (!Number.isInteger(participantCount) || participantCount < 2) {
    throw new RangeError('Participant count must be an integer of at least 2.');
  }
  if (safeTotal < participantCount) {
    throw new RangeError('Total amount in cents must be at least 1 cent per participant.');
  }
  if (
    !Number.isInteger(remainderRecipientIndex) ||
    remainderRecipientIndex < 0 ||
    remainderRecipientIndex >= participantCount
  ) {
    throw new RangeError('Remainder recipient index is out of bounds.');
  }

  const base = Math.floor(safeTotal / participantCount);
  const remainder = safeTotal % participantCount;

  return Array.from({ length: participantCount }, (_, index) =>
    index === remainderRecipientIndex ? base + remainder : base,
  );
}

/**
 * Splits a positive integer amount in cents according to basis-point percentages (sum = 10000 = 100.00%).
 * Uses BigInt multiplication to prevent intermediate overflow across the full safe money domain.
 * Remainder cents go to `remainderRecipientIndex` (default 0 = Owner) so the sum equals totalAmountCents exactly.
 */
export function calculatePercentageSplitCents(
  totalAmountCents: number,
  percentagesBps: readonly number[],
  remainderRecipientIndex: number = 0,
): number[] {
  const safeTotal = toPositiveMoneyCents(totalAmountCents);
  if (percentagesBps.length < 2) {
    throw new RangeError('At least 2 participants are required for percentage split.');
  }
  if (
    !Number.isInteger(remainderRecipientIndex) ||
    remainderRecipientIndex < 0 ||
    remainderRecipientIndex >= percentagesBps.length
  ) {
    throw new RangeError('Remainder recipient index is out of bounds.');
  }

  let bpsSum = 0;
  for (const bps of percentagesBps) {
    if (!Number.isInteger(bps) || bps < 1 || bps > 9999) {
      throw new RangeError('Each percentage must be between 0.01% (1 bps) and 99.99% (9999 bps).');
    }
    bpsSum += bps;
  }
  if (bpsSum !== 10000) {
    throw new RangeError('Percentages must sum to exactly 100.00% (10000 bps).');
  }

  const totalBig = BigInt(safeTotal);
  const shares = percentagesBps.map((bps) => Number((totalBig * BigInt(bps)) / 10000n));
  const allocated = shares.reduce((acc, value) => safeAddCents(acc, value), 0);
  const remainder = safeTotal - allocated;
  shares[remainderRecipientIndex] = safeAddCents(shares[remainderRecipientIndex]!, remainder);

  if (shares.some((cents) => cents <= 0)) {
    throw new RangeError('Every participant share must be at least 1 cent.');
  }

  return shares;
}

/**
 * Validates that every share is a positive safe integer in cents within domain bounds
 * and their exact sum equals totalAmountCents without overflow.
 */
export function validateExactSplitSum(totalAmountCents: number, shareAmountsCents: readonly number[]): boolean {
  if (!isSafeMoneyCents(totalAmountCents) || totalAmountCents <= 0) return false;
  if (shareAmountsCents.length < 2) return false;
  let sum = 0n;
  for (const share of shareAmountsCents) {
    if (!isSafeMoneyCents(share) || share <= 0) return false;
    sum += BigInt(share);
    if (sum > BigInt(MAX_MONEY_CENTS)) return false;
  }
  return sum === BigInt(totalAmountCents);
}

/**
 * Proportionally allocates a refund amount (in integer cents) across participant remaining net shares
 * using largest-remainder integer arithmetic (Hamilton method) with BigInt precision so the sum of
 * allocated refund cents ALWAYS equals `refundAmountCents` exactly and never exceeds any participant's
 * remaining net share. Ties break in favor of `remainderPriorityIndex` (default 0 = Owner), then index order.
 */
export function calculateProportionalRefundCents(
  refundAmountCents: number,
  remainingNetSharesCents: readonly number[],
  remainderPriorityIndex: number = 0,
): number[] {
  const safeRefund = toPositiveMoneyCents(refundAmountCents);
  if (remainingNetSharesCents.length === 0) {
    throw new RangeError('At least one share is required for proportional refund allocation.');
  }

  let totalRemaining = 0;
  for (const share of remainingNetSharesCents) {
    if (!Number.isSafeInteger(share) || share < 0 || share > MAX_MONEY_CENTS) {
      throw new RangeError('Each remaining share must be a non-negative safe integer in cents.');
    }
    totalRemaining = safeAddCents(totalRemaining, share);
  }

  if (totalRemaining <= 0 || safeRefund > totalRemaining) {
    throw new RangeError('Refund amount cannot exceed the total remaining share amount.');
  }

  if (safeRefund === totalRemaining) {
    return [...remainingNetSharesCents];
  }

  const refundBig = BigInt(safeRefund);
  const totalBig = BigInt(totalRemaining);

  const floors: number[] = [];
  const remainders: Array<{ index: number; remainder: bigint; headroom: number }> = [];
  let floorSum = 0;

  for (let i = 0; i < remainingNetSharesCents.length; i += 1) {
    const share = remainingNetSharesCents[i]!;
    const numerator = refundBig * BigInt(share);
    const floorVal = Number(numerator / totalBig);
    const rem = numerator % totalBig;
    floors.push(floorVal);
    floorSum = safeAddCents(floorSum, floorVal);
    remainders.push({
      index: i,
      remainder: rem,
      headroom: share - floorVal,
    });
  }

  let leftToDistribute = safeRefund - floorSum;
  remainders.sort((a, b) => {
    if (a.remainder !== b.remainder) {
      return a.remainder > b.remainder ? -1 : 1;
    }
    if (a.index === remainderPriorityIndex && b.index !== remainderPriorityIndex) return -1;
    if (b.index === remainderPriorityIndex && a.index !== remainderPriorityIndex) return 1;
    return a.index - b.index;
  });

  const allocations = [...floors];
  for (const item of remainders) {
    if (leftToDistribute <= 0) break;
    if (item.headroom > 0) {
      allocations[item.index] = safeAddCents(allocations[item.index]!, 1);
      leftToDistribute -= 1;
    }
  }

  return allocations;
}
