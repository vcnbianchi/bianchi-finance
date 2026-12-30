import { describe, expect, it } from 'vitest';
import { computeSplitShares } from './splitCalculation.js';

describe('computeSplitShares', () => {
  it('computes equal splits with deterministic remainder allocation', () => {
    const result = computeSplitShares({
      totalAmountCents: 1000,
      splitRule: 'equal',
      participantCount: 3,
      remainderIndex: 1,
      fixedAmountInputs: [],
      percentInputs: [],
    });

    expect(result).toEqual({
      valid: true,
      cents: [333, 334, 333],
      bps: [null, null, null],
      diffCents: 0,
    });
  });

  it('validates fixed-amount sums and reports exact cent difference when unbalanced', () => {
    const unbalanced = computeSplitShares({
      totalAmountCents: 30000,
      splitRule: 'fixed_amount',
      participantCount: 2,
      remainderIndex: 0,
      fixedAmountInputs: ['150,00', '140,00'],
      percentInputs: [],
    });
    expect(unbalanced.valid).toBe(false);
    expect(unbalanced.diffCents).toBe(1000);

    const balanced = computeSplitShares({
      totalAmountCents: 30000,
      splitRule: 'fixed_amount',
      participantCount: 2,
      remainderIndex: 0,
      fixedAmountInputs: ['180,00', '120,00'],
      percentInputs: [],
    });
    expect(balanced.valid).toBe(true);
    expect(balanced.cents).toEqual([18000, 12000]);
    expect(balanced.diffCents).toBe(0);
  });

  it('computes percentage splits and rejects percentages not summing to 100%', () => {
    const valid = computeSplitShares({
      totalAmountCents: 20000,
      splitRule: 'percentage',
      participantCount: 2,
      remainderIndex: 0,
      fixedAmountInputs: [],
      percentInputs: ['75', '25'],
    });
    expect(valid.valid).toBe(true);
    expect(valid.cents).toEqual([15000, 5000]);
    expect(valid.bps).toEqual([7500, 2500]);

    const invalid = computeSplitShares({
      totalAmountCents: 20000,
      splitRule: 'percentage',
      participantCount: 2,
      remainderIndex: 0,
      fixedAmountInputs: [],
      percentInputs: ['60', '30'],
    });
    expect(invalid.valid).toBe(false);
  });
});
