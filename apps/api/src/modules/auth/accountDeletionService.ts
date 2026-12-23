import { ANONYMIZED_USER_LABEL } from '@bianchi-finance/shared';
import { and, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import type { DatabaseClient } from '../../db/client.js';
import {
  auditEntries,
  categories,
  creditCards,
  expenseAdjustments,
  financialAccounts,
  importBatches,
  importedDocuments,
  installmentPurchases,
  sessions,
  settlements,
  statements,
  transactionShares,
  transactions,
  users,
  type StoredAuditChanges,
} from '../../db/schema.js';
import type { FileStoragePort } from '../documents/fileStoragePort.js';
import { verifyPassword } from './crypto.js';

export class AccountDeletionError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = 'AccountDeletionError';
  }
}

function anonymizeAuditChanges(
  changes: StoredAuditChanges,
  targetUserId: string,
  targetNameLower: string,
  targetEmailNormalized: string,
  stripOwnerPrivate: boolean,
): { changed: boolean; next: StoredAuditChanges } {
  let changed = false;
  const next: StoredAuditChanges = { ...changes };

  if (stripOwnerPrivate && next.ownerPrivate !== undefined) {
    delete next.ownerPrivate;
    changed = true;
  }

  if (next.shares && next.shares.length > 0) {
    next.shares = next.shares.map((s) => {
      const displayLower = s.displayName.toLowerCase();
      const isTarget =
        s.participantUserId === targetUserId ||
        s.invitedEmail === targetEmailNormalized ||
        displayLower === targetEmailNormalized ||
        (s.participantUserId === null && displayLower === targetNameLower);
      if (!isTarget) return s;
      changed = true;
      const scrubbed = { ...s };
      scrubbed.participantUserId = null;
      scrubbed.displayName = ANONYMIZED_USER_LABEL;
      delete scrubbed.invitedEmail;
      return scrubbed;
    });
  }

  if (next.removedParticipant) {
    const rp = next.removedParticipant;
    const rpLower = rp.displayName.toLowerCase();
    if (
      rp.participantUserId === targetUserId ||
      rpLower === targetEmailNormalized ||
      (rp.participantUserId === null && rpLower === targetNameLower)
    ) {
      changed = true;
      next.removedParticipant = {
        ...rp,
        participantUserId: null,
        displayName: ANONYMIZED_USER_LABEL,
      };
    }
  }

  return { changed, next };
}

/**
 * Permanently deletes a user account and all private financial records & PDFs (SEC-10 / CA-06 / LGPD),
 * while preserving shared transactions & settlements held by other active participants with
 * anonymized references ("Usuário removido") and zero leaked name/e-mail.
 *
 * Physical PDF removal runs inside the SQL transaction right before commit (matching documentRoutes.ts)
 * so any storage outage rolls back DB state cleanly and avoids permanently orphaned binaries.
 */
export async function deleteUserAccountPermanently(
  db: DatabaseClient['db'],
  fileStorage: FileStoragePort,
  actorUserId: string,
  password: string,
): Promise<void> {
  const [userCheck] = await db
    .select({
      id: users.id,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(eq(users.id, actorUserId))
    .limit(1);

  if (!userCheck) {
    throw new AccountDeletionError(401, 'Sessão inválida ou expirada.');
  }

  const passwordValid = await verifyPassword(userCheck.passwordHash, password);
  if (!passwordValid) {
    throw new AccountDeletionError(
      401,
      'Senha incorreta. Confirme sua senha atual para excluir a conta.',
    );
  }

  await db.transaction(async (tx) => {
    // 1. Lock user row and immediately revoke all active sessions to prevent concurrent uploads/mutations.
    const [lockedUser] = await tx
      .select({
        id: users.id,
        name: users.name,
        emailNormalized: users.emailNormalized,
      })
      .from(users)
      .where(eq(users.id, actorUserId))
      .for('update')
      .limit(1);

    if (!lockedUser) {
      throw new AccountDeletionError(401, 'Sessão inválida ou expirada.');
    }

    await tx.delete(sessions).where(eq(sessions.userId, actorUserId));

    // Allow LGPD PII scrubbing inside audit_entries strictly within this transaction.
    await tx.execute(sql`SET LOCAL bianchi.anonymizing_user = 'on'`);

    // 2. Collect all shared transaction IDs involving this user (owned or guest) before mutations.
    const guestTxRows = await tx
      .select({ transactionId: transactionShares.transactionId })
      .from(transactionShares)
      .where(
        or(
          eq(transactionShares.participantUserId, actorUserId),
          eq(transactionShares.invitedEmailNormalized, lockedUser.emailNormalized),
        ),
      );

    // 3. Find and lock shared transactions owned by this user that have at least one other active participant.
    const preservedOwnedSharedRows = await tx.execute<{ id: string }>(
      sql`
        SELECT t.id
        FROM transactions t
        WHERE t.owner_user_id = ${actorUserId}
          AND t.split_rule IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM transaction_shares ts
            WHERE ts.transaction_id = t.id
              AND ts.role <> 'owner'
              AND ts.participant_user_id IS NOT NULL
              AND ts.participant_user_id <> ${actorUserId}
              AND ts.invitation_status IN ('accepted', 'pending_reconfirmation')
          )
        FOR UPDATE
      `,
    );
    const preservedOwnedSharedIds = preservedOwnedSharedRows.rows.map((r) => r.id);

    // 4. Detach all private Owner fields from preserved shared transactions & anonymize Owner share.
    const now = new Date();
    if (preservedOwnedSharedIds.length > 0) {
      // Delete Owner's private adjustment rows while preserving proportional refunds on participants' shares.
      await tx
        .delete(expenseAdjustments)
        .where(
          and(
            eq(expenseAdjustments.ownerUserId, actorUserId),
            inArray(expenseAdjustments.originalTransactionId, preservedOwnedSharedIds),
          ),
        );

      await tx
        .update(transactions)
        .set({
          ownerUserId: null,
          financialAccountId: null,
          destinationFinancialAccountId: null,
          statementId: null,
          categoryId: null,
          installmentPurchaseId: null,
          installmentNumber: null,
          totalInstallments: null,
          importedDocumentId: null,
          privateNotes: null,
          cancelledByUserId: sql`CASE WHEN ${transactions.cancelledByUserId} = ${actorUserId} THEN NULL ELSE ${transactions.cancelledByUserId} END`,
          updatedAt: now,
        })
        .where(inArray(transactions.id, preservedOwnedSharedIds));

      await tx
        .update(transactionShares)
        .set({
          ownerUserId: null,
          updatedAt: now,
        })
        .where(inArray(transactionShares.transactionId, preservedOwnedSharedIds));

      await tx
        .update(transactionShares)
        .set({
          participantUserId: null,
          invitedEmailNormalized: sql`'removed-' || ${transactionShares.id}::text || '@anonymized.local'`,
          invitationStatus: 'accepted',
          categoryId: null,
          privateNotes: null,
          updatedAt: now,
        })
        .where(
          and(
            inArray(transactionShares.transactionId, preservedOwnedSharedIds),
            eq(transactionShares.role, 'owner'),
          ),
        );
    }

    // 5. Anonymize all non-owner shares referencing this user or their e-mail.
    await tx
      .update(transactionShares)
      .set({
        participantUserId: null,
        invitedEmailNormalized: sql`'removed-' || ${transactionShares.id}::text || '@anonymized.local'`,
        categoryId: null,
        privateNotes: null,
        updatedAt: now,
      })
      .where(
        and(
          ne(transactionShares.role, 'owner'),
          or(
            eq(transactionShares.participantUserId, actorUserId),
            eq(transactionShares.invitedEmailNormalized, lockedUser.emailNormalized),
          ),
        ),
      );

    // 6. Scrub PII of this user from audit_entries scoped strictly to candidate transactions & actor rows.
    const candidateTxIds = Array.from(
      new Set([...preservedOwnedSharedIds, ...guestTxRows.map((r) => r.transactionId)]),
    );
    const preservedAuditRows = await tx
      .select({
        id: auditEntries.id,
        transactionId: auditEntries.transactionId,
        actorUserId: auditEntries.actorUserId,
        changes: auditEntries.changes,
      })
      .from(auditEntries)
      .where(
        candidateTxIds.length > 0
          ? or(
              eq(auditEntries.actorUserId, actorUserId),
              inArray(auditEntries.transactionId, candidateTxIds),
            )
          : eq(auditEntries.actorUserId, actorUserId),
      );

    const preservedOwnedSet = new Set(preservedOwnedSharedIds);
    const targetNameLower = lockedUser.name.trim().toLowerCase();
    for (const entry of preservedAuditRows) {
      const stripOwnerPrivate =
        entry.transactionId !== null && preservedOwnedSet.has(entry.transactionId);
      const { changed, next } = anonymizeAuditChanges(
        entry.changes,
        actorUserId,
        targetNameLower,
        lockedUser.emailNormalized,
        stripOwnerPrivate,
      );
      if (changed || entry.actorUserId === actorUserId) {
        await tx
          .update(auditEntries)
          .set({
            actorUserId: entry.actorUserId === actorUserId ? null : entry.actorUserId,
            changes: next,
          })
          .where(eq(auditEntries.id, entry.id));
      }
    }

    // 7. Delete ALL remaining transactions owned by this user (private + shared without active other participants)
    // AND purge ownerless shared transactions whose final surviving active participant just deleted their account.
    await tx.delete(transactions).where(eq(transactions.ownerUserId, actorUserId));
    await tx.execute(
      sql`
        DELETE FROM transactions t
        WHERE t.owner_user_id IS NULL
          AND NOT EXISTS (
            SELECT 1
            FROM transaction_shares ts
            WHERE ts.transaction_id = t.id
              AND ts.participant_user_id IS NOT NULL
          )
      `,
    );

    // 8. Delete orphan settlements where the counterparty is already deleted, and scrub actor links on surviving ones.
    await tx
      .delete(settlements)
      .where(
        or(
          and(eq(settlements.payerUserId, actorUserId), isNull(settlements.receiverUserId)),
          and(eq(settlements.receiverUserId, actorUserId), isNull(settlements.payerUserId)),
        ),
      );

    await tx
      .update(settlements)
      .set({
        payerUserId: null,
        payerFinancialAccountId: null,
      })
      .where(eq(settlements.payerUserId, actorUserId));

    await tx
      .update(settlements)
      .set({
        receiverUserId: null,
        receiverFinancialAccountId: null,
      })
      .where(eq(settlements.receiverUserId, actorUserId));

    await tx
      .update(settlements)
      .set({ createdByUserId: null })
      .where(eq(settlements.createdByUserId, actorUserId));

    // 9. Delete private resources, capturing ALL non-deleted storage keys atomically via RETURNING.
    await tx.delete(importBatches).where(eq(importBatches.ownerUserId, actorUserId));
    const deletedDocs = await tx
      .delete(importedDocuments)
      .where(eq(importedDocuments.ownerUserId, actorUserId))
      .returning({
        storageKey: importedDocuments.storageKey,
        deletedAt: importedDocuments.deletedAt,
      });
    const storageKeysToDelete = deletedDocs
      .filter((d) => d.deletedAt === null)
      .map((d) => d.storageKey);

    await tx.delete(installmentPurchases).where(eq(installmentPurchases.ownerUserId, actorUserId));
    await tx.delete(statements).where(eq(statements.ownerUserId, actorUserId));
    await tx.delete(creditCards).where(eq(creditCards.ownerUserId, actorUserId));
    await tx.delete(financialAccounts).where(eq(financialAccounts.ownerUserId, actorUserId));
    await tx.delete(categories).where(eq(categories.ownerUserId, actorUserId));
    await tx.delete(users).where(eq(users.id, actorUserId));

    // 10. Physically delete every PDF binary from private MinIO/S3 BEFORE committing DB transaction (SEC-10).
    for (const key of storageKeysToDelete) {
      await fileStorage.deleteObject(key);
    }
  });
}
