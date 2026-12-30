import { safeAddCents } from '@bianchi-finance/shared';
import { and, desc, eq, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import { parseDbSafeIntCents } from '../../../../shared/infrastructure/database/moneyColumn.js';
import type { Settlement } from '../../domain/entities/settlement.js';
import type { SettlementRepository } from '../../domain/repositories/settlementRepository.js';
import { SettlementMapper } from '../mappers/settlementMapper.js';
import { settlements } from '../schema.js';

export class DrizzleSettlementRepository implements SettlementRepository {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async create(settlement: Settlement): Promise<Settlement> {
    const db = this.unitOfWork.getExecutor();
    const [inserted] = await db
      .insert(settlements)
      .values({
        payerUserId: settlement.payerUserId,
        receiverUserId: settlement.receiverUserId,
        transactionId: settlement.transactionId,
        amountCents: settlement.amountCents,
        currencyCode: settlement.currencyCode,
        payerFinancialAccountId: settlement.payerFinancialAccountId,
        receiverFinancialAccountId: settlement.receiverFinancialAccountId,
        settledOn: settlement.settledOn,
        notes: settlement.notes,
        createdByUserId: settlement.createdByUserId,
        createdAt: settlement.createdAt,
      })
      .returning();

    return SettlementMapper.toDomain(inserted!);
  }

  public async findByIdForPartyForUpdate(settlementId: string, partyUserId: string): Promise<Settlement | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(settlements)
      .where(
        and(
          eq(settlements.id, settlementId),
          or(eq(settlements.payerUserId, partyUserId), eq(settlements.receiverUserId, partyUserId)),
        ),
      )
      .for('update')
      .limit(1);

    return row ? SettlementMapper.toDomain(row) : null;
  }

  public async findRecentByParty(partyUserId: string, limit: number): Promise<Settlement[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(settlements)
      .where(or(eq(settlements.payerUserId, partyUserId), eq(settlements.receiverUserId, partyUserId)))
      .orderBy(desc(settlements.settledOn), desc(settlements.createdAt))
      .limit(limit);

    return rows.map((row) => SettlementMapper.toDomain(row));
  }

  public async findAllActiveBetweenPartiesForUser(userId: string): Promise<Settlement[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(settlements)
      .where(
        and(
          isNotNull(settlements.payerUserId),
          isNotNull(settlements.receiverUserId),
          or(eq(settlements.payerUserId, userId), eq(settlements.receiverUserId, userId)),
        ),
      );

    return rows.map((row) => SettlementMapper.toDomain(row));
  }

  public async existsLinkedToTransactionAndParticipant(
    transactionId: string,
    participantUserId: string | null,
  ): Promise<boolean> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select({ id: settlements.id })
      .from(settlements)
      .where(
        and(
          eq(settlements.transactionId, transactionId),
          participantUserId !== null
            ? or(eq(settlements.payerUserId, participantUserId), eq(settlements.receiverUserId, participantUserId))
            : or(isNull(settlements.payerUserId), isNull(settlements.receiverUserId)),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  public async hasAnyBetweenUsers(userA: string, userB: string): Promise<boolean> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select({ id: settlements.id })
      .from(settlements)
      .where(
        or(
          and(eq(settlements.payerUserId, userA), eq(settlements.receiverUserId, userB)),
          and(eq(settlements.payerUserId, userB), eq(settlements.receiverUserId, userA)),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  public async updatePartyFinancialAccount(
    settlementId: string,
    isPayer: boolean,
    financialAccountId: string | null,
  ): Promise<Settlement> {
    const db = this.unitOfWork.getExecutor();
    const [updated] = await db
      .update(settlements)
      .set(
        isPayer ? { payerFinancialAccountId: financialAccountId } : { receiverFinancialAccountId: financialAccountId },
      )
      .where(eq(settlements.id, settlementId))
      .returning();

    return SettlementMapper.toDomain(updated!);
  }

  /**
   * Computes Financial Account balance deltas strictly from Settlements (ADR-0006),
   * registered on AccountBalanceFlowRegistry.
   */
  public async getAccountFlowDeltas(ownerUserId: string, accountId?: string): Promise<Map<string, number>> {
    const db = this.unitOfWork.getExecutor();

    const payerWhere: SQL[] = [
      eq(settlements.payerUserId, ownerUserId),
      accountId ? eq(settlements.payerFinancialAccountId, accountId) : isNotNull(settlements.payerFinancialAccountId),
    ];

    const receiverWhere: SQL[] = [
      eq(settlements.receiverUserId, ownerUserId),
      accountId
        ? eq(settlements.receiverFinancialAccountId, accountId)
        : isNotNull(settlements.receiverFinancialAccountId),
    ];

    const [payerRows, receiverRows] = await Promise.all([
      db
        .select({
          accountId: settlements.payerFinancialAccountId,
          delta: sql<string>`COALESCE(SUM(-${settlements.amountCents}), 0)`,
        })
        .from(settlements)
        .where(and(...payerWhere))
        .groupBy(settlements.payerFinancialAccountId),
      db
        .select({
          accountId: settlements.receiverFinancialAccountId,
          delta: sql<string>`COALESCE(SUM(${settlements.amountCents}), 0)`,
        })
        .from(settlements)
        .where(and(...receiverWhere))
        .groupBy(settlements.receiverFinancialAccountId),
    ]);

    const deltas = new Map<string, number>();
    const add = (id: string | null, amount: number) => {
      if (!id) return;
      deltas.set(id, safeAddCents(deltas.get(id) ?? 0, amount));
    };

    for (const r of payerRows) add(r.accountId, parseDbSafeIntCents(r.delta));
    for (const r of receiverRows) add(r.accountId, parseDbSafeIntCents(r.delta));

    return deltas;
  }

  public async deleteOrphansForDeletedUser(userId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .delete(settlements)
      .where(
        or(
          and(eq(settlements.payerUserId, userId), isNull(settlements.receiverUserId)),
          and(eq(settlements.receiverUserId, userId), isNull(settlements.payerUserId)),
        ),
      );
  }

  public async anonymizeUserLinks(userId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .update(settlements)
      .set({
        payerUserId: null,
        payerFinancialAccountId: null,
      })
      .where(eq(settlements.payerUserId, userId));

    await db
      .update(settlements)
      .set({
        receiverUserId: null,
        receiverFinancialAccountId: null,
      })
      .where(eq(settlements.receiverUserId, userId));

    await db.update(settlements).set({ createdByUserId: null }).where(eq(settlements.createdByUserId, userId));
  }
}
