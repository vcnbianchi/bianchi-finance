import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { getPgErrorCode } from '../../../../db/pgErrors.js';
import { ConflictError } from '../../../../shared/domain/errors/domainError.js';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import type { TransactionShare } from '../../domain/entities/transactionShare.js';
import type {
  ShareAmountPatch,
  TransactionShareRepository,
} from '../../domain/repositories/transactionShareRepository.js';
import { TransactionShareMapper } from '../mappers/sharingMappers.js';
import { transactionShares } from '../schema.js';

export class DrizzleTransactionShareRepository implements TransactionShareRepository {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async createMany(shares: readonly TransactionShare[]): Promise<TransactionShare[]> {
    if (shares.length === 0) return [];
    const db = this.unitOfWork.getExecutor();
    try {
      const inserted = await db
        .insert(transactionShares)
        .values(
          shares.map((s) => ({
            transactionId: s.transactionId,
            ownerUserId: s.ownerUserId,
            participantUserId: s.participantUserId,
            invitedEmailNormalized: s.invitedEmailNormalized,
            role: s.role,
            visibilityScope: s.visibilityScope,
            invitationStatus: s.invitationStatus,
            shareAmountCents: s.shareAmountCents,
            confirmedShareAmountCents: s.confirmedShareAmountCents,
            refundedShareAmountCents: s.refundedShareAmountCents,
            sharePercentageBps: s.sharePercentageBps,
            currencyCode: s.currencyCode,
            categoryId: s.categoryId,
            privateNotes: s.privateNotes,
            respondedAt: s.respondedAt,
            createdAt: s.createdAt,
            updatedAt: s.updatedAt,
          })),
        )
        .returning();

      return inserted.map((row) => TransactionShareMapper.toDomain(row));
    } catch (error) {
      if (getPgErrorCode(error) === '23505') {
        throw new ConflictError(
          'Esta transação já possui compartilhamento configurado.',
          'TRANSACTION_ALREADY_SHARED',
        );
      }
      throw error;
    }
  }

  public async findById(shareId: string): Promise<TransactionShare | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(transactionShares)
      .where(eq(transactionShares.id, shareId))
      .limit(1);
    return row ? TransactionShareMapper.toDomain(row) : null;
  }

  public async findByIdAndParticipantNonOwnerForUpdate(
    shareId: string,
    participantUserId: string,
  ): Promise<TransactionShare | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(transactionShares)
      .where(
        and(
          eq(transactionShares.id, shareId),
          eq(transactionShares.participantUserId, participantUserId),
          ne(transactionShares.role, 'owner'),
        ),
      )
      .for('update')
      .limit(1);
    return row ? TransactionShareMapper.toDomain(row) : null;
  }

  public async findByTransactionIdAndParticipantForUpdate(
    transactionId: string,
    participantUserId: string,
  ): Promise<TransactionShare | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(transactionShares)
      .where(
        and(
          eq(transactionShares.transactionId, transactionId),
          eq(transactionShares.participantUserId, participantUserId),
        ),
      )
      .for('update')
      .limit(1);
    return row ? TransactionShareMapper.toDomain(row) : null;
  }

  public async findByTransactionIds(transactionIds: readonly string[]): Promise<TransactionShare[]> {
    const unique = Array.from(new Set(transactionIds));
    if (unique.length === 0) return [];
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(transactionShares)
      .where(inArray(transactionShares.transactionId, unique))
      .orderBy(asc(transactionShares.createdAt));
    return rows.map((row) => TransactionShareMapper.toDomain(row));
  }

  public async findPendingByParticipant(participantUserId: string): Promise<TransactionShare[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(transactionShares)
      .where(
        and(
          eq(transactionShares.participantUserId, participantUserId),
          eq(transactionShares.invitationStatus, 'pending'),
          ne(transactionShares.role, 'owner'),
        ),
      )
      .orderBy(desc(transactionShares.createdAt));
    return rows.map((row) => TransactionShareMapper.toDomain(row));
  }

  public async findActiveByParticipant(participantUserId: string): Promise<TransactionShare[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(transactionShares)
      .where(
        and(
          eq(transactionShares.participantUserId, participantUserId),
          inArray(transactionShares.invitationStatus, ['accepted', 'pending_reconfirmation']),
        ),
      );
    return rows.map((row) => TransactionShareMapper.toDomain(row));
  }

  public async findNonOwnerActiveSharesBetween(
    userA: string,
    userB: string,
  ): Promise<TransactionShare[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(transactionShares)
      .where(
        and(
          ne(transactionShares.role, 'owner'),
          inArray(transactionShares.invitationStatus, ['accepted', 'pending_reconfirmation']),
          or(
            and(
              eq(transactionShares.ownerUserId, userA),
              eq(transactionShares.participantUserId, userB),
            ),
            and(
              eq(transactionShares.ownerUserId, userB),
              eq(transactionShares.participantUserId, userA),
            ),
          ),
        ),
      );
    return rows.map((row) => TransactionShareMapper.toDomain(row));
  }

  public async findConfirmedNonOwnerSharesInvolvingUser(
    userId: string,
  ): Promise<TransactionShare[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(transactionShares)
      .where(
        and(
          ne(transactionShares.role, 'owner'),
          isNotNull(transactionShares.participantUserId),
          inArray(transactionShares.invitationStatus, ['accepted', 'pending_reconfirmation']),
          isNotNull(transactionShares.confirmedShareAmountCents),
          or(
            eq(transactionShares.ownerUserId, userId),
            eq(transactionShares.participantUserId, userId),
          ),
        ),
      );
    return rows.map((row) => TransactionShareMapper.toDomain(row));
  }

  public async findConfirmedNonOwnerSharesByTransactionIds(
    transactionIds: readonly string[],
  ): Promise<TransactionShare[]> {
    const unique = Array.from(new Set(transactionIds));
    if (unique.length === 0) return [];
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(transactionShares)
      .where(
        and(
          inArray(transactionShares.transactionId, unique),
          ne(transactionShares.role, 'owner'),
          inArray(transactionShares.invitationStatus, ['accepted', 'pending_reconfirmation']),
          isNotNull(transactionShares.confirmedShareAmountCents),
        ),
      );
    return rows.map((row) => TransactionShareMapper.toDomain(row));
  }

  public async findTransactionIdsByParticipantOrEmail(
    userId: string,
    emailNormalized: string,
  ): Promise<string[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select({ transactionId: transactionShares.transactionId })
      .from(transactionShares)
      .where(
        or(
          eq(transactionShares.participantUserId, userId),
          eq(transactionShares.invitedEmailNormalized, emailNormalized),
        ),
      );
    return Array.from(new Set(rows.map((r) => r.transactionId)));
  }

  public async findPreservedOwnedSharedTransactionIds(ownerUserId: string): Promise<string[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .selectDistinct({ transactionId: transactionShares.transactionId })
      .from(transactionShares)
      .where(
        and(
          eq(transactionShares.ownerUserId, ownerUserId),
          ne(transactionShares.role, 'owner'),
          isNotNull(transactionShares.participantUserId),
          ne(transactionShares.participantUserId, ownerUserId),
          inArray(transactionShares.invitationStatus, ['accepted', 'pending_reconfirmation']),
        ),
      );
    return rows.map((r) => r.transactionId);
  }

  public async findOwnerlessOrphanTransactionIds(): Promise<string[]> {
    const db = this.unitOfWork.getExecutor();
    const result = await db.execute<{ transaction_id: string }>(
      sql`
        SELECT transaction_id
        FROM transaction_shares
        WHERE owner_user_id IS NULL
        GROUP BY transaction_id
        HAVING COUNT(*) FILTER (WHERE participant_user_id IS NOT NULL) = 0
      `,
    );
    return result.rows.map((r) => r.transaction_id);
  }

  public async updateById(shareId: string, patch: ShareAmountPatch): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .update(transactionShares)
      .set(patch)
      .where(eq(transactionShares.id, shareId));
  }

  public async commitAcceptedGuestConfirmedAmounts(
    transactionId: string,
    updatedAt: Date,
  ): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .update(transactionShares)
      .set({
        confirmedShareAmountCents: sql`${transactionShares.shareAmountCents}`,
        updatedAt,
      })
      .where(
        and(
          eq(transactionShares.transactionId, transactionId),
          eq(transactionShares.invitationStatus, 'accepted'),
          ne(transactionShares.role, 'owner'),
        ),
      );
  }

  public async deleteByIdAndTransaction(shareId: string, transactionId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .delete(transactionShares)
      .where(
        and(
          eq(transactionShares.id, shareId),
          eq(transactionShares.transactionId, transactionId),
        ),
      );
  }

  public async linkPendingByEmail(
    userId: string,
    emailNormalized: string,
    updatedAt: Date,
  ): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .update(transactionShares)
      .set({
        participantUserId: userId,
        updatedAt,
      })
      .where(
        and(
          eq(transactionShares.invitedEmailNormalized, emailNormalized),
          isNull(transactionShares.participantUserId),
        ),
      );
  }

  public async anonymizeOwnerSharesForTransactions(
    transactionIds: readonly string[],
    updatedAt: Date,
  ): Promise<void> {
    if (transactionIds.length === 0) return;
    const db = this.unitOfWork.getExecutor();
    const ids = [...transactionIds];

    await db
      .update(transactionShares)
      .set({
        ownerUserId: null,
        updatedAt,
      })
      .where(inArray(transactionShares.transactionId, ids));

    await db
      .update(transactionShares)
      .set({
        participantUserId: null,
        invitedEmailNormalized: sql`'removed-' || ${transactionShares.id}::text || '@anonymized.local'`,
        invitationStatus: 'accepted',
        categoryId: null,
        privateNotes: null,
        updatedAt,
      })
      .where(
        and(
          inArray(transactionShares.transactionId, ids),
          eq(transactionShares.role, 'owner'),
        ),
      );
  }

  public async anonymizeNonOwnerSharesForUser(
    userId: string,
    emailNormalized: string,
    updatedAt: Date,
  ): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .update(transactionShares)
      .set({
        participantUserId: null,
        invitedEmailNormalized: sql`'removed-' || ${transactionShares.id}::text || '@anonymized.local'`,
        categoryId: null,
        privateNotes: null,
        updatedAt,
      })
      .where(
        and(
          ne(transactionShares.role, 'owner'),
          or(
            eq(transactionShares.participantUserId, userId),
            eq(transactionShares.invitedEmailNormalized, emailNormalized),
          ),
        ),
      );
  }

  public async hasAcceptedGuestShares(transactionIds: readonly string[]): Promise<boolean> {
    const unique = Array.from(new Set(transactionIds));
    if (unique.length === 0) return false;
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select({ id: transactionShares.id })
      .from(transactionShares)
      .where(
        and(
          inArray(transactionShares.transactionId, unique),
          ne(transactionShares.role, 'owner'),
          inArray(transactionShares.invitationStatus, ['accepted', 'pending_reconfirmation']),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  public async findNonOwnerCategorizedShares(
    participantUserId: string,
    categoryId?: string,
  ): Promise<Array<{ transactionId: string; categoryId: string }>> {
    const db = this.unitOfWork.getExecutor();
    const conditions: SQL[] = [
      eq(transactionShares.participantUserId, participantUserId),
      ne(transactionShares.role, 'owner'),
      inArray(transactionShares.invitationStatus, ['accepted', 'pending_reconfirmation']),
      categoryId
        ? eq(transactionShares.categoryId, categoryId)
        : isNotNull(transactionShares.categoryId),
    ];

    const rows = await db
      .select({
        transactionId: transactionShares.transactionId,
        categoryId: transactionShares.categoryId,
      })
      .from(transactionShares)
      .where(and(...conditions));

    return rows
      .filter((r): r is { transactionId: string; categoryId: string } => r.categoryId !== null);
  }

  public async syncOwnerShareCategory(
    ownerUserId: string,
    transactionId: string,
    categoryId: string | null,
    updatedAt: Date,
  ): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .update(transactionShares)
      .set({
        categoryId,
        updatedAt,
      })
      .where(
        and(
          eq(transactionShares.transactionId, transactionId),
          eq(transactionShares.ownerUserId, ownerUserId),
          eq(transactionShares.role, 'owner'),
        ),
      );
  }

  public async reassignCategory(
    participantUserId: string,
    deletedCategoryId: string,
    replacementCategoryId: string | null,
    updatedAt: Date,
  ): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .update(transactionShares)
      .set({
        categoryId: replacementCategoryId,
        updatedAt,
      })
      .where(
        and(
          eq(transactionShares.participantUserId, participantUserId),
          eq(transactionShares.categoryId, deletedCategoryId),
        ),
      );
  }
}
