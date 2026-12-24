import type {
  ParticipantBalanceDto,
  SettlementDirection,
  SettlementDto,
  SharedBalancesResponse,
} from '@bianchi-finance/shared';
import { and, desc, eq, inArray, ne, or, sql } from 'drizzle-orm';
import type { DatabaseClient, DbExecutor } from '../../db/client.js';
import { participantBalancesView, settlements, users } from '../../db/schema.js';
import { LedgerHttpError, assertOwnedAccount } from '../ledger/ledgerFacade.js';
import { SharingHttpError } from './sharingService.js';

async function loadParticipantBalances(
  db: DbExecutor,
  actorUserId: string,
): Promise<ParticipantBalanceDto[]> {
  const rows = await db
    .select()
    .from(participantBalancesView)
    .where(
      and(
        eq(participantBalancesView.userId, actorUserId),
        ne(participantBalancesView.netBalanceCents, 0),
      ),
    )
    .orderBy(sql`ABS(${participantBalancesView.netBalanceCents}) DESC`);

  return rows.map((row) => ({
    counterpartyUserId: row.counterpartyUserId,
    counterpartyName: row.counterpartyName,
    netBalanceCents: Number(row.netBalanceCents),
  }));
}

async function projectSettlementRows(
  db: DbExecutor,
  actorUserId: string,
  rows: Array<typeof settlements.$inferSelect>,
): Promise<SettlementDto[]> {
  if (rows.length === 0) return [];

  const counterpartyIds = Array.from(
    new Set(
      rows
        .map((r) => (r.payerUserId === actorUserId ? r.receiverUserId : r.payerUserId))
        .filter((id): id is string => id !== null),
    ),
  );

  const userNameById = new Map<string, string>();
  if (counterpartyIds.length > 0) {
    const userRows = await db
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(inArray(users.id, counterpartyIds));
    for (const u of userRows) {
      userNameById.set(u.id, u.name);
    }
  }

  return rows.map((row): SettlementDto => {
    const isPayer = row.payerUserId === actorUserId;
    const counterpartyUserId = isPayer ? row.receiverUserId : row.payerUserId;
    const counterpartyName = counterpartyUserId
      ? (userNameById.get(counterpartyUserId) ?? 'Usuário removido')
      : 'Usuário removido';

    return {
      id: row.id,
      direction: isPayer ? 'pay' : 'receive',
      counterpartyUserId,
      counterpartyName,
      transactionId: row.transactionId,
      amountCents: Number(row.amountCents),
      currencyCode: row.currencyCode,
      // Strictly project ONLY the authenticated actor's own financial account (SEC-03/SEC-04).
      myFinancialAccountId: isPayer
        ? row.payerFinancialAccountId
        : row.receiverFinancialAccountId,
      settledOn: row.settledOn,
      notes: row.notes,
      createdAt: row.createdAt.toISOString(),
    };
  });
}

export async function listSharedBalancesAndSettlements(
  db: DatabaseClient['db'],
  actorUserId: string,
): Promise<SharedBalancesResponse> {
  const [balances, settlementRows] = await Promise.all([
    loadParticipantBalances(db, actorUserId),
    db
      .select()
      .from(settlements)
      .where(or(eq(settlements.payerUserId, actorUserId), eq(settlements.receiverUserId, actorUserId)))
      .orderBy(desc(settlements.settledOn), desc(settlements.createdAt))
      .limit(100),
  ]);

  const projectedSettlements = await projectSettlementRows(db, actorUserId, settlementRows);

  const totalReceivableCents = balances.reduce(
    (sum, item) => (item.netBalanceCents > 0 ? sum + item.netBalanceCents : sum),
    0,
  );
  const totalPayableCents = balances.reduce(
    (sum, item) => (item.netBalanceCents < 0 ? sum + Math.abs(item.netBalanceCents) : sum),
    0,
  );

  return {
    totalReceivableCents,
    totalPayableCents,
    balances,
    settlements: projectedSettlements,
  };
}

export interface CreateSettlementInput {
  direction: SettlementDirection;
  counterpartyUserId: string;
  amountCents: number;
  settledOn: string;
  financialAccountId?: string | null;
  transactionId?: string | null;
  notes?: string | null;
}

export async function createSettlement(
  db: DatabaseClient['db'],
  actorUserId: string,
  input: CreateSettlementInput,
): Promise<{ settlement: SettlementDto; balances: ParticipantBalanceDto[] }> {
  if (input.counterpartyUserId === actorUserId) {
    throw new SharingHttpError(400, 'Não é possível registrar um acerto consigo mesmo.');
  }

  return db.transaction(async (tx) => {
    // Verify a direct Owner <-> Participant sharing relationship exists between actorUserId and counterpartyUserId
    // (anti-enumeration / SEC-03 / SEC-04: prevents Restricted Viewers from discovering other non-owner co-participants).
    if (input.transactionId) {
      // Lock the parent transaction row first to serialize against concurrent DP-02 removal or logical cancellation.
      const lockedTx = await tx.execute<{ id: string }>(
        sql`
          SELECT t.id
          FROM transactions t
          WHERE t.id = ${input.transactionId}
            AND t.cancelled_at IS NULL
            AND (
              (t.owner_user_id = ${actorUserId} AND EXISTS (
                SELECT 1 FROM transaction_shares ts
                WHERE ts.transaction_id = t.id
                  AND ts.role <> 'owner'
                  AND ts.participant_user_id = ${input.counterpartyUserId}
                  AND ts.invitation_status IN ('accepted', 'pending_reconfirmation')
              ))
              OR
              (t.owner_user_id = ${input.counterpartyUserId} AND EXISTS (
                SELECT 1 FROM transaction_shares ts
                WHERE ts.transaction_id = t.id
                  AND ts.role <> 'owner'
                  AND ts.participant_user_id = ${actorUserId}
                  AND ts.invitation_status IN ('accepted', 'pending_reconfirmation')
              ))
            )
          FOR UPDATE OF t
        `,
      );

      if (lockedTx.rows.length === 0) {
        throw new SharingHttpError(
          404,
          'Transação compartilhada não encontrada para os participantes informados.',
        );
      }
    } else {
      const relationship = await tx.execute<{ ok: number }>(
        sql`
          SELECT 1 AS ok
          FROM transactions t
          INNER JOIN transaction_shares ts
            ON ts.transaction_id = t.id
          WHERE t.cancelled_at IS NULL
            AND ts.role <> 'owner'
            AND ts.invitation_status IN ('accepted', 'pending_reconfirmation')
            AND (
              (t.owner_user_id = ${actorUserId} AND ts.participant_user_id = ${input.counterpartyUserId})
              OR (t.owner_user_id = ${input.counterpartyUserId} AND ts.participant_user_id = ${actorUserId})
            )
          UNION ALL
          SELECT 1 AS ok
          FROM settlements s
          WHERE (s.payer_user_id = ${actorUserId} AND s.receiver_user_id = ${input.counterpartyUserId})
             OR (s.payer_user_id = ${input.counterpartyUserId} AND s.receiver_user_id = ${actorUserId})
          LIMIT 1
        `,
      );

      if (relationship.rows.length === 0) {
        throw new SharingHttpError(
          404,
          'Participante não encontrado em suas transações compartilhadas.',
        );
      }
    }

    const accountId = input.financialAccountId ?? null;
    if (accountId !== null) {
      try {
        await assertOwnedAccount(tx, actorUserId, accountId);
      } catch (error) {
        if (error instanceof LedgerHttpError) {
          throw new SharingHttpError(error.statusCode, error.message);
        }
        throw error;
      }
    }

    const payerUserId = input.direction === 'pay' ? actorUserId : input.counterpartyUserId;
    const receiverUserId = input.direction === 'pay' ? input.counterpartyUserId : actorUserId;
    const payerFinancialAccountId = input.direction === 'pay' ? accountId : null;
    const receiverFinancialAccountId = input.direction === 'receive' ? accountId : null;
    const normalizedNotes = input.notes?.trim() ? input.notes.trim() : null;

    const [inserted] = await tx
      .insert(settlements)
      .values({
        payerUserId,
        receiverUserId,
        transactionId: input.transactionId ?? null,
        amountCents: input.amountCents,
        payerFinancialAccountId,
        receiverFinancialAccountId,
        settledOn: input.settledOn,
        notes: normalizedNotes,
        createdByUserId: actorUserId,
      })
      .returning();

    const [projected] = await projectSettlementRows(tx, actorUserId, [inserted!]);
    const balances = await loadParticipantBalances(tx, actorUserId);

    return {
      settlement: projected!,
      balances,
    };
  });
}

export async function updateMySettlementAccount(
  db: DatabaseClient['db'],
  actorUserId: string,
  settlementId: string,
  financialAccountId: string | null,
): Promise<SettlementDto> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(settlements)
      .where(
        and(
          eq(settlements.id, settlementId),
          or(eq(settlements.payerUserId, actorUserId), eq(settlements.receiverUserId, actorUserId)),
        ),
      )
      .for('update')
      .limit(1);

    if (!existing) {
      throw new SharingHttpError(404, 'Acerto de contas não encontrado.');
    }

    if (financialAccountId !== null) {
      try {
        await assertOwnedAccount(tx, actorUserId, financialAccountId);
      } catch (error) {
        if (error instanceof LedgerHttpError) {
          throw new SharingHttpError(error.statusCode, error.message);
        }
        throw error;
      }
    }

    const isPayer = existing.payerUserId === actorUserId;
    const [updated] = await tx
      .update(settlements)
      .set(
        isPayer
          ? { payerFinancialAccountId: financialAccountId }
          : { receiverFinancialAccountId: financialAccountId },
      )
      .where(eq(settlements.id, existing.id))
      .returning();

    const [projected] = await projectSettlementRows(tx, actorUserId, [updated!]);
    return projected!;
  });
}
