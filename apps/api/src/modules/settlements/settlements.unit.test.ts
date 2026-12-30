import { describe, expect, it } from 'vitest';
import { calculateParticipantBalances } from './domain/services/participantBalanceCalculator.js';

describe('Settlements Domain — Participant Balance Calculator (ADR-0006)', () => {
  it('calculates net participant balances identically to legacy v_participant_balances', () => {
    const balances = calculateParticipantBalances(
      'alice',
      [
        // Alice paid R$ 100 expense; Bob confirmed R$ 50 share, R$ 10 refunded -> Bob owes Alice +4000
        {
          ownerUserId: 'alice',
          participantUserId: 'bob',
          transactionType: 'expense',
          confirmedShareAmountCents: 5000,
          refundedShareAmountCents: 1000,
        },
        // Alice received R$ 200 shared income; Bob confirmed R$ 50 share -> Alice owes Bob -5000 (net with Bob = -1000)
        {
          ownerUserId: 'alice',
          participantUserId: 'bob',
          transactionType: 'income',
          confirmedShareAmountCents: 5000,
          refundedShareAmountCents: 0,
        },
        // Carol paid R$ 90 expense; Alice confirmed R$ 30 share -> Alice owes Carol -3000
        {
          ownerUserId: 'carol',
          participantUserId: 'alice',
          transactionType: 'expense',
          confirmedShareAmountCents: 3000,
          refundedShareAmountCents: 0,
        },
      ],
      [
        // Alice paid Bob R$ 10 -> settles Bob to 0 (omitted)
        { payerUserId: 'alice', receiverUserId: 'bob', amountCents: 1000 },
        // Alice paid Carol R$ 10 -> reduces debt to Carol to -2000
        { payerUserId: 'alice', receiverUserId: 'carol', amountCents: 1000 },
      ],
    );

    expect(balances).toEqual([{ counterpartyUserId: 'carol', currencyCode: 'BRL', netBalanceCents: -2000 }]);
  });

  it('keeps balances separated by currencyCode instead of summing distinct currencies', () => {
    const balances = calculateParticipantBalances(
      'alice',
      [
        {
          ownerUserId: 'alice',
          participantUserId: 'bob',
          transactionType: 'expense',
          confirmedShareAmountCents: 5000,
          refundedShareAmountCents: 0,
          currencyCode: 'BRL',
        },
        {
          ownerUserId: 'alice',
          participantUserId: 'bob',
          transactionType: 'expense',
          confirmedShareAmountCents: 2000,
          refundedShareAmountCents: 0,
          currencyCode: 'USD',
        },
      ],
      [],
    );

    expect(balances).toEqual([
      { counterpartyUserId: 'bob', currencyCode: 'BRL', netBalanceCents: 5000 },
      { counterpartyUserId: 'bob', currencyCode: 'USD', netBalanceCents: 2000 },
    ]);
  });
});
