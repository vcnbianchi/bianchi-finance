import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  calculateParticipantBalances,
  type SettlementBalanceContribution,
  type ShareBalanceContribution,
} from './participantBalanceCalculator.js';

const USER_A = 'user-a';
const USER_B = 'user-b';

const shareContributionArb: fc.Arbitrary<ShareBalanceContribution> = fc
  .tuple(
    fc.boolean(),
    fc.constantFrom<'expense' | 'income'>('expense', 'income'),
    fc.integer({ min: 1, max: 1_000_000 }),
  )
  .chain(([aIsOwner, transactionType, confirmedShareAmountCents]) =>
    fc
      .integer({ min: 0, max: transactionType === 'expense' ? confirmedShareAmountCents : 0 })
      .map((refundedShareAmountCents) => ({
        ownerUserId: aIsOwner ? USER_A : USER_B,
        participantUserId: aIsOwner ? USER_B : USER_A,
        transactionType,
        confirmedShareAmountCents,
        refundedShareAmountCents,
      })),
  );

const settlementContributionArb: fc.Arbitrary<SettlementBalanceContribution> = fc
  .tuple(fc.boolean(), fc.integer({ min: 1, max: 1_000_000 }))
  .map(([aPays, amountCents]) => ({
    payerUserId: aPays ? USER_A : USER_B,
    receiverUserId: aPays ? USER_B : USER_A,
    amountCents,
  }));

describe('calculateParticipantBalances invariants (property-based)', () => {
  it('is strictly anti-symmetric between any two participants and settles to zero on exact counter-settlement', () => {
    fc.assert(
      fc.property(
        fc.array(shareContributionArb, { maxLength: 25 }),
        fc.array(settlementContributionArb, { maxLength: 25 }),
        (shares, settlements) => {
          const fromA = calculateParticipantBalances(USER_A, shares, settlements);
          const fromB = calculateParticipantBalances(USER_B, shares, settlements);

          const netA = fromA.find((row) => row.counterpartyUserId === USER_B)?.netBalanceCents ?? 0;
          const netB = fromB.find((row) => row.counterpartyUserId === USER_A)?.netBalanceCents ?? 0;

          // Exact anti-symmetry: what B owes A === -(what A owes B)
          expect(netA + netB).toBe(0);
          // Zero balances are never emitted
          expect(fromA.every((row) => row.netBalanceCents !== 0)).toBe(true);
          expect(fromB.every((row) => row.netBalanceCents !== 0)).toBe(true);

          // Applying an exact clearing settlement eliminates the balance from both perspectives
          if (netA !== 0) {
            const clearingSettlement: SettlementBalanceContribution =
              netA > 0
                ? { payerUserId: USER_B, receiverUserId: USER_A, amountCents: netA }
                : { payerUserId: USER_A, receiverUserId: USER_B, amountCents: -netA };

            expect(calculateParticipantBalances(USER_A, shares, [...settlements, clearingSettlement])).toEqual([]);
            expect(calculateParticipantBalances(USER_B, shares, [...settlements, clearingSettlement])).toEqual([]);
          }
        },
      ),
      { numRuns: 250 },
    );
  });
});
