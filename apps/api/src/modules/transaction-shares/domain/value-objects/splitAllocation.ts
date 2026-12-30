import { safeAddCents, validateExactSplitSum, type SplitRule } from '@bianchi-finance/shared';
import { ValidationError } from '../../../../shared/domain/errors/domainError.js';
import { FULL_PERCENTAGE_BPS, PercentageBps } from './percentageBps.js';

export interface SplitAllocationItem {
  readonly shareAmountCents: number;
  readonly sharePercentageBps: number | null;
}

/**
 * Tactical DDD Value Object encapsulating a validated split allocation across >= 2 participants.
 * Enforces exact cent conservation and rule-specific invariants (equal, fixed_amount, percentage).
 */
export class SplitAllocation {
  public readonly totalAmountCents: number;
  public readonly splitRule: SplitRule;
  public readonly items: readonly SplitAllocationItem[];

  private constructor(totalAmountCents: number, splitRule: SplitRule, items: readonly SplitAllocationItem[]) {
    this.totalAmountCents = totalAmountCents;
    this.splitRule = splitRule;
    this.items = items;
  }

  public static create(
    totalAmountCents: number,
    splitRule: SplitRule,
    shares: readonly SplitAllocationItem[],
  ): SplitAllocation {
    if (shares.length < 2) {
      throw new ValidationError(
        'Uma transação compartilhada deve possuir ao menos dois participantes (incluindo o proprietário).',
        'INSUFFICIENT_PARTICIPANTS',
      );
    }

    const amounts = shares.map((s) => s.shareAmountCents);
    if (!validateExactSplitSum(totalAmountCents, amounts)) {
      throw new ValidationError(
        'A soma das cotas em centavos deve ser exatamente igual ao valor total da transação.',
        'INVALID_SPLIT_SUM',
      );
    }

    if (splitRule === 'equal') {
      const base = Math.floor(totalAmountCents / shares.length);
      if (amounts.some((amount) => amount < base)) {
        throw new ValidationError(
          'Na divisão igualitária, cada participante deve receber ao menos o valor base em centavos, distribuindo apenas a sobra.',
          'INVALID_EQUAL_SPLIT',
        );
      }
      return new SplitAllocation(
        totalAmountCents,
        splitRule,
        shares.map((s) => ({ shareAmountCents: s.shareAmountCents, sharePercentageBps: null })),
      );
    }

    if (splitRule === 'percentage') {
      let bpsSum = 0;
      const validatedBps: PercentageBps[] = [];
      for (const share of shares) {
        if (share.sharePercentageBps === null) {
          throw new ValidationError(
            'Na divisão percentual, informe percentuais válidos entre 0,01% e 99,99% para todos os participantes.',
            'INVALID_PERCENTAGE_SPLIT',
          );
        }
        const bps = PercentageBps.create(share.sharePercentageBps);
        validatedBps.push(bps);
        bpsSum += bps.toNumber();
      }

      if (bpsSum !== FULL_PERCENTAGE_BPS) {
        throw new ValidationError(
          'Os percentuais da divisão devem somar exatamente 100,00%.',
          'INVALID_PERCENTAGE_SUM',
        );
      }

      const totalBig = BigInt(totalAmountCents);
      const fullBpsBig = BigInt(FULL_PERCENTAGE_BPS);
      const baseFloors = validatedBps.map((bps) => Number((totalBig * BigInt(bps.toNumber())) / fullBpsBig));
      const maxRemainder = totalAmountCents - baseFloors.reduce((a, b) => safeAddCents(a, b), 0);
      for (let i = 0; i < shares.length; i += 1) {
        const floorCents = baseFloors[i]!;
        const actualCents = shares[i]!.shareAmountCents;
        if (actualCents < floorCents || actualCents > floorCents + maxRemainder) {
          throw new ValidationError(
            'Os valores em centavos não correspondem aos percentuais informados.',
            'PERCENTAGE_AMOUNT_MISMATCH',
          );
        }
      }

      return new SplitAllocation(
        totalAmountCents,
        splitRule,
        shares.map((s, idx) => ({
          shareAmountCents: s.shareAmountCents,
          sharePercentageBps: validatedBps[idx]!.toNumber(),
        })),
      );
    }

    return new SplitAllocation(
      totalAmountCents,
      splitRule,
      shares.map((s) => ({ shareAmountCents: s.shareAmountCents, sharePercentageBps: null })),
    );
  }
}
