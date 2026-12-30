import {
  calculateEqualSplitCents,
  calculatePercentageSplitCents,
  parseCurrencyInputToCents,
  parsePercentToBps,
  validateExactSplitSum,
  type SplitRule,
} from '@bianchi-finance/shared';

export interface SplitComputationResult {
  valid: boolean;
  cents: number[];
  bps: (number | null)[];
  diffCents: number;
}

export interface ComputeSplitSharesInput {
  totalAmountCents: number;
  splitRule: SplitRule;
  participantCount: number;
  remainderIndex: number;
  fixedAmountInputs: readonly string[];
  percentInputs: readonly string[];
}

/**
 * Computes exact cent-level allocations for a shared transaction across equal,
 * fixed-amount, and percentage split rules. Shared by ShareTransactionDialog
 * and EditSharedTransactionDialog so split math has a single tested home.
 */
export function computeSplitShares(input: ComputeSplitSharesInput): SplitComputationResult {
  const { totalAmountCents, splitRule, participantCount, remainderIndex, fixedAmountInputs, percentInputs } = input;

  if (totalAmountCents <= 0 || participantCount < 1) {
    return { valid: false, cents: [], bps: [], diffCents: totalAmountCents };
  }

  if (participantCount === 1) {
    return { valid: true, cents: [totalAmountCents], bps: [null], diffCents: 0 };
  }

  const safeRemainderIndex = remainderIndex >= 0 && remainderIndex < participantCount ? remainderIndex : 0;

  if (splitRule === 'equal') {
    if (totalAmountCents < participantCount) {
      return { valid: false, cents: [], bps: [], diffCents: totalAmountCents };
    }
    try {
      const cents = calculateEqualSplitCents(totalAmountCents, participantCount, safeRemainderIndex);
      return { valid: true, cents, bps: cents.map(() => null), diffCents: 0 };
    } catch {
      return { valid: false, cents: [], bps: [], diffCents: totalAmountCents };
    }
  }

  if (splitRule === 'fixed_amount') {
    if (fixedAmountInputs.length !== participantCount) {
      return { valid: false, cents: [], bps: [], diffCents: totalAmountCents };
    }
    const parsed = fixedAmountInputs.map((raw) => parseCurrencyInputToCents(raw));
    if (parsed.some((c) => c === null)) {
      return { valid: false, cents: [], bps: [], diffCents: totalAmountCents };
    }
    const cents = parsed as number[];
    const sum = cents.reduce((a, b) => a + b, 0);
    return {
      valid: validateExactSplitSum(totalAmountCents, cents),
      cents,
      bps: cents.map(() => null),
      diffCents: totalAmountCents - sum,
    };
  }

  if (percentInputs.length !== participantCount) {
    return { valid: false, cents: [], bps: [], diffCents: totalAmountCents };
  }
  const parsedBps = percentInputs.map((raw) => parsePercentToBps(raw));
  if (parsedBps.some((b) => b === null)) {
    return { valid: false, cents: [], bps: [], diffCents: totalAmountCents };
  }
  const allBps = parsedBps as number[];
  try {
    const cents = calculatePercentageSplitCents(totalAmountCents, allBps, safeRemainderIndex);
    return { valid: true, cents, bps: allBps, diffCents: 0 };
  } catch {
    return { valid: false, cents: [], bps: allBps, diffCents: totalAmountCents };
  }
}
