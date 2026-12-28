import {
  ANONYMIZED_USER_LABEL,
  calculateEqualSplitCents,
  calculatePercentageSplitCents,
  isAnonymizedPlaceholderEmail,
  validateExactSplitSum,
  type AuditAction,
  type InvitableParticipantRole,
  type InvitationStatus,
  type ParticipantRole,
  type ShareInvitationDto,
  type ShareableTransactionType,
  type SharedAuditEntryDto,
  type SharedTransactionViewDto,
  type SplitRule,
  type VisibilityScope,
} from '@bianchi-finance/shared';
import { and, asc, desc, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { recordAuditEntry } from '../../db/auditWriter.js';
import type { DatabaseClient, DbExecutor } from '../../db/client.js';
import { getPgErrorCode } from '../../db/pgErrors.js';
import {
  auditEntries,
  expenseAdjustments,
  settlements,
  statements,
  transactionShares,
  transactions,
  users,
  type StoredAuditChanges,
  type StoredAuditShareDiff,
} from '../../db/schema.js';
import {
  LedgerHttpError,
  assertOwnedCategory,
  reconcileStatementStatusForOwner,
} from '../ledger/ledgerFacade.js';
import {
  authorizeSharedTransactionAccess,
  projectAuditEntries,
  projectShareInvitation,
  projectSharedTransaction,
  type ShareRecordWithUser,
  type SharedTransactionProjectionSource,
} from './fieldProjector.js';

export class SharingHttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = 'SharingHttpError';
  }
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function getAuditShareDisplayName(share: {
  participantUserId?: string | null;
  invitationStatus: InvitationStatus;
  participantName: string | null;
  invitedEmailNormalized: string;
}): string {
  if (
    share.participantUserId === null &&
    isAnonymizedPlaceholderEmail(share.invitedEmailNormalized)
  ) {
    return ANONYMIZED_USER_LABEL;
  }
  if (
    share.invitationStatus === 'accepted' ||
    share.invitationStatus === 'pending_reconfirmation'
  ) {
    return share.participantName ?? ANONYMIZED_USER_LABEL;
  }
  return share.invitedEmailNormalized;
}

export interface SplitValidationItem {
  shareAmountCents: number;
  sharePercentageBps: number | null;
}

export function validateSplitShares(
  totalAmountCents: number,
  splitRule: SplitRule,
  shares: readonly SplitValidationItem[],
): void {
  if (shares.length < 2) {
    throw new SharingHttpError(
      400,
      'Uma transação compartilhada deve possuir ao menos dois participantes (incluindo o proprietário).',
    );
  }

  const amounts = shares.map((s) => s.shareAmountCents);
  if (!validateExactSplitSum(totalAmountCents, amounts)) {
    throw new SharingHttpError(
      400,
      'A soma das cotas em centavos deve ser exatamente igual ao valor total da transação.',
    );
  }

  if (splitRule === 'equal') {
    const base = Math.floor(totalAmountCents / shares.length);
    if (amounts.some((amount) => amount < base)) {
      throw new SharingHttpError(
        400,
        'Na divisão igualitária, cada participante deve receber ao menos o valor base em centavos, distribuindo apenas a sobra.',
      );
    }
    return;
  }

  if (splitRule === 'percentage') {
    let bpsSum = 0;
    for (const share of shares) {
      if (
        share.sharePercentageBps === null ||
        !Number.isInteger(share.sharePercentageBps) ||
        share.sharePercentageBps < 1 ||
        share.sharePercentageBps > 9999
      ) {
        throw new SharingHttpError(
          400,
          'Na divisão percentual, informe percentuais válidos entre 0,01% e 99,99% para todos os participantes.',
        );
      }
      bpsSum += share.sharePercentageBps;
    }

    if (bpsSum !== 10000) {
      throw new SharingHttpError(
        400,
        'Os percentuais da divisão devem somar exatamente 100,00%.',
      );
    }

    const baseFloors = shares.map((s) =>
      Math.floor((totalAmountCents * s.sharePercentageBps!) / 10000),
    );
    const maxRemainder = totalAmountCents - baseFloors.reduce((a, b) => a + b, 0);
    for (let i = 0; i < shares.length; i += 1) {
      const floorCents = baseFloors[i]!;
      const actualCents = shares[i]!.shareAmountCents;
      if (actualCents < floorCents || actualCents > floorCents + maxRemainder) {
        throw new SharingHttpError(
          400,
          'Os valores em centavos não correspondem aos percentuais informados.',
        );
      }
    }
  }
}

/**
 * Loads shared transaction projection sources strictly scoped to transactions where `actorUserId`
 * participates (enforcing actorUserId filtering at the SQL query boundary per docs/SECURITY.md §2.2).
 */
async function loadProjectionSourcesForActor(
  db: DbExecutor,
  actorUserId: string,
  transactionIds: readonly string[],
): Promise<Map<string, SharedTransactionProjectionSource>> {
  const uniqueIds = Array.from(new Set(transactionIds));
  if (uniqueIds.length === 0) {
    return new Map();
  }

  const txRows = await db
    .select({
      id: transactions.id,
      ownerUserId: transactions.ownerUserId,
      ownerName: users.name,
      type: transactions.type,
      description: transactions.description,
      amountCents: transactions.amountCents,
      currencyCode: transactions.currencyCode,
      occurredOn: transactions.occurredOn,
      splitRule: transactions.splitRule,
      financialAccountId: transactions.financialAccountId,
      creditCardId: statements.creditCardId,
      statementId: transactions.statementId,
      importedDocumentId: transactions.importedDocumentId,
      categoryId: transactions.categoryId,
      privateNotes: transactions.privateNotes,
      installmentPurchaseId: transactions.installmentPurchaseId,
      cancelledAt: transactions.cancelledAt,
      cancellationReason: transactions.cancellationReason,
      createdAt: transactions.createdAt,
      updatedAt: transactions.updatedAt,
    })
    .from(transactions)
    .leftJoin(users, eq(transactions.ownerUserId, users.id))
    .leftJoin(statements, eq(transactions.statementId, statements.id))
    .where(
      and(
        inArray(transactions.id, uniqueIds),
        sql`EXISTS (
          SELECT 1
          FROM transaction_shares ts
          WHERE ts.transaction_id = ${transactions.id}
            AND ts.participant_user_id = ${actorUserId}
        )`,
      ),
    );

  if (txRows.length === 0) {
    return new Map();
  }

  const allowedTxIds = txRows.map((row) => row.id);
  const shareRows = await db
    .select({
      id: transactionShares.id,
      transactionId: transactionShares.transactionId,
      ownerUserId: transactionShares.ownerUserId,
      participantUserId: transactionShares.participantUserId,
      participantName: users.name,
      invitedEmailNormalized: transactionShares.invitedEmailNormalized,
      role: transactionShares.role,
      visibilityScope: transactionShares.visibilityScope,
      invitationStatus: transactionShares.invitationStatus,
      shareAmountCents: transactionShares.shareAmountCents,
      confirmedShareAmountCents: transactionShares.confirmedShareAmountCents,
      refundedShareAmountCents: transactionShares.refundedShareAmountCents,
      sharePercentageBps: transactionShares.sharePercentageBps,
      categoryId: transactionShares.categoryId,
      privateNotes: transactionShares.privateNotes,
      createdAt: transactionShares.createdAt,
    })
    .from(transactionShares)
    .leftJoin(users, eq(transactionShares.participantUserId, users.id))
    .where(inArray(transactionShares.transactionId, allowedTxIds))
    .orderBy(asc(transactionShares.createdAt));

  const sharesByTxId = new Map<string, ShareRecordWithUser[]>();
  for (const row of shareRows) {
    const list = sharesByTxId.get(row.transactionId) ?? [];
    list.push({
      id: row.id,
      transactionId: row.transactionId,
      ownerUserId: row.ownerUserId,
      participantUserId: row.participantUserId,
      participantName: row.participantName ?? null,
      invitedEmailNormalized: row.invitedEmailNormalized,
      role: row.role as ParticipantRole,
      visibilityScope: row.visibilityScope as VisibilityScope,
      invitationStatus: row.invitationStatus as InvitationStatus,
      shareAmountCents: Number(row.shareAmountCents),
      confirmedShareAmountCents:
        row.confirmedShareAmountCents !== null ? Number(row.confirmedShareAmountCents) : null,
      refundedShareAmountCents: Number(row.refundedShareAmountCents ?? 0),
      sharePercentageBps: row.sharePercentageBps,
      categoryId: row.categoryId,
      privateNotes: row.privateNotes,
      createdAt: row.createdAt,
    });
    sharesByTxId.set(row.transactionId, list);
  }

  const map = new Map<string, SharedTransactionProjectionSource>();
  for (const row of txRows) {
    if (!row.splitRule || (row.type !== 'income' && row.type !== 'expense')) {
      continue;
    }
    map.set(row.id, {
      id: row.id,
      ownerUserId: row.ownerUserId,
      ownerName: row.ownerName ?? 'Usuário removido',
      type: row.type as ShareableTransactionType,
      description: row.description,
      amountCents: Number(row.amountCents),
      currencyCode: row.currencyCode,
      occurredOn: row.occurredOn,
      splitRule: row.splitRule as SplitRule,
      financialAccountId: row.financialAccountId,
      creditCardId: row.creditCardId ?? null,
      statementId: row.statementId,
      importedDocumentId: row.importedDocumentId,
      categoryId: row.categoryId,
      privateNotes: row.privateNotes,
      installmentPurchaseId: row.installmentPurchaseId,
      cancelledAt: row.cancelledAt,
      cancellationReason: row.cancellationReason,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      shares: sharesByTxId.get(row.id) ?? [],
    });
  }

  return map;
}

async function lockAndAuthorizeSharedTransaction(
  tx: DbExecutor,
  actorUserId: string,
  transactionId: string,
): Promise<{
  source: SharedTransactionProjectionSource;
  access: NonNullable<ReturnType<typeof authorizeSharedTransactionAccess>>;
}> {
  // Lock ONLY if actorUserId holds an active share on this transaction (consistent lock ordering: transactions first).
  const locked = await tx.execute<{ id: string }>(
    sql`
      SELECT t.id
      FROM transactions t
      INNER JOIN transaction_shares ts ON ts.transaction_id = t.id
      WHERE t.id = ${transactionId}
        AND ts.participant_user_id = ${actorUserId}
        AND ts.invitation_status IN ('accepted', 'pending_reconfirmation')
      FOR UPDATE OF t
    `,
  );
  if (locked.rows.length === 0) {
    throw new SharingHttpError(404, 'Transação compartilhada não encontrada.');
  }

  const sources = await loadProjectionSourcesForActor(tx, actorUserId, [transactionId]);
  const source = sources.get(transactionId);
  if (!source) {
    throw new SharingHttpError(404, 'Transação compartilhada não encontrada.');
  }

  const access = authorizeSharedTransactionAccess(actorUserId, source.shares);
  if (!access) {
    throw new SharingHttpError(404, 'Transação compartilhada não encontrada.');
  }

  return { source, access };
}

async function loadAndProjectForActor(
  db: DbExecutor,
  actorUserId: string,
  transactionId: string,
): Promise<SharedTransactionViewDto> {
  const sources = await loadProjectionSourcesForActor(db, actorUserId, [transactionId]);
  const source = sources.get(transactionId);
  if (!source) {
    throw new SharingHttpError(404, 'Transação compartilhada não encontrada.');
  }

  const access = authorizeSharedTransactionAccess(actorUserId, source.shares);
  if (!access) {
    throw new SharingHttpError(404, 'Transação compartilhada não encontrada.');
  }

  return projectSharedTransaction(access, source);
}

export interface ShareTransactionInput {
  splitRule: SplitRule;
  ownerShareAmountCents: number;
  ownerSharePercentageBps?: number | null;
  participants: Array<{
    email: string;
    role: InvitableParticipantRole;
    visibilityScope?: VisibilityScope;
    shareAmountCents: number;
    sharePercentageBps?: number | null;
  }>;
}

export async function shareTransaction(
  db: DatabaseClient['db'],
  actorUserId: string,
  transactionId: string,
  input: ShareTransactionInput,
): Promise<SharedTransactionViewDto> {
  try {
    return await db.transaction(async (tx) => {
      const [txRow] = await tx
        .select()
        .from(transactions)
        .where(and(eq(transactions.id, transactionId), eq(transactions.ownerUserId, actorUserId)))
        .for('update')
        .limit(1);

      if (!txRow) {
        throw new SharingHttpError(404, 'Transação não encontrada.');
      }

      if (txRow.cancelledAt !== null) {
        throw new SharingHttpError(409, 'Esta transação já foi cancelada.');
      }

      if (txRow.type !== 'income' && txRow.type !== 'expense') {
        throw new SharingHttpError(
          400,
          'Apenas receitas e despesas podem ser compartilhadas.',
        );
      }

      if (txRow.splitRule !== null) {
        throw new SharingHttpError(
          409,
          'Esta transação já está compartilhada. Utilize a edição de transação compartilhada.',
        );
      }

      const existingAdjustment = await tx
        .select({ id: expenseAdjustments.id })
        .from(expenseAdjustments)
        .where(eq(expenseAdjustments.originalTransactionId, txRow.id))
        .limit(1);
      if (existingAdjustment.length > 0) {
        throw new SharingHttpError(
          409,
          'Esta despesa já possui estornos ou reembolsos registrados e não pode ser compartilhada posteriormente.',
        );
      }

      const [ownerUser] = await tx
        .select({ id: users.id, name: users.name, emailNormalized: users.emailNormalized })
        .from(users)
        .where(eq(users.id, actorUserId))
        .limit(1);

      if (!ownerUser) {
        throw new SharingHttpError(404, 'Usuário proprietário não encontrado.');
      }

      const seenEmails = new Set<string>([ownerUser.emailNormalized]);
      const normalizedParticipants = input.participants.map((participant) => {
        const emailNormalized = normalizeEmail(participant.email);
        if (emailNormalized === ownerUser.emailNormalized) {
          throw new SharingHttpError(
            400,
            'Não é possível convidar o próprio e-mail do proprietário.',
          );
        }
        if (seenEmails.has(emailNormalized)) {
          throw new SharingHttpError(
            400,
            'Não repita o mesmo e-mail na lista de participantes.',
          );
        }
        seenEmails.add(emailNormalized);

        if (participant.role === 'editor' && participant.visibilityScope === 'restricted') {
          throw new SharingHttpError(
            400,
            'Editores possuem acesso completo aos campos compartilhados; o modo restrito é exclusivo para Visualizadores.',
          );
        }

        const visibilityScope: VisibilityScope =
          participant.role === 'editor'
            ? 'full'
            : (participant.visibilityScope ?? 'full');

        return {
          emailNormalized,
          role: participant.role,
          visibilityScope,
          shareAmountCents: participant.shareAmountCents,
          sharePercentageBps:
            input.splitRule === 'percentage' ? (participant.sharePercentageBps ?? null) : null,
        };
      });

      const ownerSharePercentageBps =
        input.splitRule === 'percentage' ? (input.ownerSharePercentageBps ?? null) : null;

      validateSplitShares(Number(txRow.amountCents), input.splitRule, [
        {
          shareAmountCents: input.ownerShareAmountCents,
          sharePercentageBps: ownerSharePercentageBps,
        },
        ...normalizedParticipants.map((p) => ({
          shareAmountCents: p.shareAmountCents,
          sharePercentageBps: p.sharePercentageBps,
        })),
      ]);

      // Silently bind existing accounts by e-mail without exposing existence in the response (T-06 / Scenario 2).
      const invitedEmails = normalizedParticipants.map((p) => p.emailNormalized);
      const existingUsers = await tx
        .select({ id: users.id, emailNormalized: users.emailNormalized })
        .from(users)
        .where(inArray(users.emailNormalized, invitedEmails));
      const userIdByEmail = new Map(existingUsers.map((u) => [u.emailNormalized, u.id]));

      const now = new Date();
      await tx
        .update(transactions)
        .set({
          splitRule: input.splitRule,
          updatedAt: now,
        })
        .where(eq(transactions.id, txRow.id));

      const insertedShares = await tx
        .insert(transactionShares)
        .values([
          {
            transactionId: txRow.id,
            ownerUserId: actorUserId,
            participantUserId: actorUserId,
            invitedEmailNormalized: ownerUser.emailNormalized,
            role: 'owner',
            visibilityScope: 'full',
            invitationStatus: 'accepted',
            shareAmountCents: input.ownerShareAmountCents,
            confirmedShareAmountCents: input.ownerShareAmountCents,
            sharePercentageBps: ownerSharePercentageBps,
            categoryId: txRow.categoryId,
            privateNotes: txRow.privateNotes,
            respondedAt: now,
          },
          ...normalizedParticipants.map((p) => ({
            transactionId: txRow.id,
            ownerUserId: actorUserId,
            participantUserId: userIdByEmail.get(p.emailNormalized) ?? null,
            invitedEmailNormalized: p.emailNormalized,
            role: p.role,
            visibilityScope: p.visibilityScope,
            invitationStatus: 'pending' as const,
            shareAmountCents: p.shareAmountCents,
            confirmedShareAmountCents: null,
            sharePercentageBps: p.sharePercentageBps,
            categoryId: null,
            privateNotes: null,
            respondedAt: null,
          })),
        ])
        .returning();

      const auditShares: StoredAuditShareDiff[] = insertedShares.map((s) => ({
        shareId: s.id,
        participantUserId: s.participantUserId,
        displayName: s.role === 'owner' ? ownerUser.name : s.invitedEmailNormalized,
        invitedEmail: s.invitedEmailNormalized,
        role: s.role as ParticipantRole,
        visibilityScope: s.visibilityScope as VisibilityScope,
        shareAmountCentsBefore: null,
        shareAmountCentsAfter: Number(s.shareAmountCents),
        sharePercentageBpsBefore: null,
        sharePercentageBpsAfter: s.sharePercentageBps,
        statusBefore: null,
        statusAfter: s.invitationStatus as InvitationStatus,
      }));

      await recordAuditEntry(tx, {
        entityType: 'transaction',
        entityId: txRow.id,
        transactionId: txRow.id,
        actorUserId,
        action: 'transaction_shared',
        changes: {
          totalAmountCents: { before: Number(txRow.amountCents), after: Number(txRow.amountCents) },
          splitRule: { before: input.splitRule, after: input.splitRule },
          shares: auditShares,
        },
      });

      return loadAndProjectForActor(tx, actorUserId, txRow.id);
    });
  } catch (error) {
    if (error instanceof SharingHttpError) throw error;
    if (getPgErrorCode(error) === '23505') {
      throw new SharingHttpError(409, 'Esta transação já possui compartilhamento configurado.');
    }
    throw error;
  }
}

/**
 * Automatically binds pending Share Invitations sent to an unregistered e-mail when that user creates an account.
 */
export async function linkPendingShareInvitationsForUser(
  tx: DbExecutor,
  userId: string,
  emailNormalized: string,
): Promise<void> {
  await tx
    .update(transactionShares)
    .set({
      participantUserId: userId,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(transactionShares.invitedEmailNormalized, emailNormalized),
        isNull(transactionShares.participantUserId),
      ),
    );
}

export async function listPendingShareInvitations(
  db: DatabaseClient['db'],
  actorUserId: string,
): Promise<ShareInvitationDto[]> {
  const pendingRows = await db
    .select({
      shareId: transactionShares.id,
      transactionId: transactionShares.transactionId,
    })
    .from(transactionShares)
    .innerJoin(transactions, eq(transactionShares.transactionId, transactions.id))
    .where(
      and(
        eq(transactionShares.participantUserId, actorUserId),
        eq(transactionShares.invitationStatus, 'pending'),
        ne(transactionShares.role, 'owner'),
        isNull(transactions.cancelledAt),
      ),
    )
    .orderBy(desc(transactionShares.createdAt));

  if (pendingRows.length === 0) {
    return [];
  }

  const sources = await loadProjectionSourcesForActor(
    db,
    actorUserId,
    pendingRows.map((row) => row.transactionId),
  );

  const invitations: ShareInvitationDto[] = [];
  for (const row of pendingRows) {
    const source = sources.get(row.transactionId);
    if (!source || source.cancelledAt !== null) continue;
    const share = source.shares.find((s) => s.id === row.shareId);
    if (!share) continue;
    invitations.push(projectShareInvitation(share, source));
  }

  return invitations;
}

export async function respondToShareInvitation(
  db: DatabaseClient['db'],
  actorUserId: string,
  shareId: string,
  decision: 'accept' | 'decline',
): Promise<
  | { status: 'accepted'; transaction: SharedTransactionViewDto }
  | { status: 'declined'; shareId: string }
> {
  return db.transaction(async (tx) => {
    // Lock parent transaction row first for consistent lock ordering against cancelSharedTransaction / DELETE /transactions/:id.
    const lockedTx = await tx.execute<{ id: string; cancelled_at: Date | null }>(
      sql`
        SELECT t.id, t.cancelled_at
        FROM transactions t
        INNER JOIN transaction_shares ts ON ts.transaction_id = t.id
        WHERE ts.id = ${shareId}
          AND ts.participant_user_id = ${actorUserId}
          AND ts.role <> 'owner'
        FOR UPDATE OF t, ts
      `,
    );

    if (lockedTx.rows.length === 0) {
      throw new SharingHttpError(404, 'Convite de compartilhamento não encontrado.');
    }

    if (lockedTx.rows[0]!.cancelled_at !== null) {
      throw new SharingHttpError(
        409,
        'Esta transação compartilhada foi cancelada pelo proprietário.',
      );
    }

    const [share] = await tx
      .select()
      .from(transactionShares)
      .where(
        and(
          eq(transactionShares.id, shareId),
          eq(transactionShares.participantUserId, actorUserId),
          ne(transactionShares.role, 'owner'),
        ),
      )
      .limit(1);

    if (!share) {
      throw new SharingHttpError(404, 'Convite de compartilhamento não encontrado.');
    }

    if (share.invitationStatus !== 'pending') {
      throw new SharingHttpError(409, 'Este convite já foi respondido anteriormente.');
    }

    const [actorUser] = await tx
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, actorUserId))
      .limit(1);

    const nextStatus: InvitationStatus = decision === 'accept' ? 'accepted' : 'declined';
    const nextConfirmedAmount = decision === 'accept' ? Number(share.shareAmountCents) : null;
    const now = new Date();
    await tx
      .update(transactionShares)
      .set({
        invitationStatus: nextStatus,
        confirmedShareAmountCents: nextConfirmedAmount,
        respondedAt: now,
        updatedAt: now,
      })
      .where(eq(transactionShares.id, share.id));

    await recordAuditEntry(tx, {
      entityType: 'transaction',
      entityId: share.transactionId,
      transactionId: share.transactionId,
      actorUserId,
      action: decision === 'accept' ? 'share_accepted' : 'share_declined',
      changes: {
        shares: [
          {
            shareId: share.id,
            participantUserId: actorUserId,
            displayName:
              decision === 'accept'
                ? (actorUser?.name ?? share.invitedEmailNormalized)
                : share.invitedEmailNormalized,
            invitedEmail: share.invitedEmailNormalized,
            role: share.role as ParticipantRole,
            visibilityScope: share.visibilityScope as VisibilityScope,
            shareAmountCentsBefore: Number(share.shareAmountCents),
            shareAmountCentsAfter: Number(share.shareAmountCents),
            statusBefore: 'pending',
            statusAfter: nextStatus,
          },
        ],
      },
    });

    if (decision === 'decline') {
      return { status: 'declined', shareId: share.id };
    }

    const transaction = await loadAndProjectForActor(tx, actorUserId, share.transactionId);
    return { status: 'accepted', transaction };
  });
}

export async function listSharedTransactions(
  db: DatabaseClient['db'],
  actorUserId: string,
): Promise<SharedTransactionViewDto[]> {
  const actorShares = await db
    .select({ transactionId: transactionShares.transactionId })
    .from(transactionShares)
    .innerJoin(transactions, eq(transactionShares.transactionId, transactions.id))
    .where(
      and(
        eq(transactionShares.participantUserId, actorUserId),
        inArray(transactionShares.invitationStatus, ['accepted', 'pending_reconfirmation']),
      ),
    )
    .orderBy(desc(transactions.occurredOn), desc(transactions.createdAt));

  if (actorShares.length === 0) {
    return [];
  }

  const orderedIds = actorShares.map((s) => s.transactionId);
  const sources = await loadProjectionSourcesForActor(db, actorUserId, orderedIds);

  const views: SharedTransactionViewDto[] = [];
  for (const txId of orderedIds) {
    const source = sources.get(txId);
    if (!source) continue;
    const access = authorizeSharedTransactionAccess(actorUserId, source.shares);
    if (!access) continue;
    views.push(projectSharedTransaction(access, source));
  }

  return views;
}

export async function getSharedTransactionById(
  db: DatabaseClient['db'],
  actorUserId: string,
  transactionId: string,
): Promise<SharedTransactionViewDto> {
  return loadAndProjectForActor(db, actorUserId, transactionId);
}

export interface UpdateSharedFieldsInput {
  description?: string;
  totalAmountCents?: number;
  splitRule?: SplitRule;
  shares?: Array<{
    shareId: string;
    shareAmountCents: number;
    sharePercentageBps?: number | null;
  }>;
}

export async function updateSharedTransactionFields(
  db: DatabaseClient['db'],
  actorUserId: string,
  transactionId: string,
  input: UpdateSharedFieldsInput,
): Promise<SharedTransactionViewDto> {
  return db.transaction(async (tx) => {
    const { source, access } = await lockAndAuthorizeSharedTransaction(
      tx,
      actorUserId,
      transactionId,
    );

    if (source.cancelledAt !== null) {
      throw new SharingHttpError(
        409,
        'Não é possível editar uma transação compartilhada cancelada.',
      );
    }

    if (!access.canEditSharedFields) {
      if (access.actorShare.invitationStatus === 'pending_reconfirmation') {
        throw new SharingHttpError(
          403,
          'Reconfirme primeiro a alteração pendente nesta transação antes de editar campos compartilhados.',
        );
      }
      throw new SharingHttpError(
        403,
        'Apenas o proprietário ou editores podem alterar campos compartilhados.',
      );
    }

    const nextTotalAmountCents = input.totalAmountCents ?? source.amountCents;
    const totalChanged = nextTotalAmountCents !== source.amountCents;

    if (totalChanged) {
      if (access.role !== 'owner') {
        throw new SharingHttpError(
          403,
          'Apenas o proprietário pode alterar o valor total da transação.',
        );
      }
      if (source.installmentPurchaseId !== null) {
        throw new SharingHttpError(
          400,
          'Não é possível alterar o valor total de uma parcela individualmente.',
        );
      }
      if (!input.shares) {
        throw new SharingHttpError(
          400,
          'Ao alterar o valor total, informe também as cotas atualizadas para todos os participantes.',
        );
      }
    }

    const [adjTotals] = await tx
      .select({
        refundsCents: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}) FILTER (WHERE ${expenseAdjustments.kind} = 'refund'), 0)`,
        reimbursementsCents: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}) FILTER (WHERE ${expenseAdjustments.kind} = 'reimbursement'), 0)`,
      })
      .from(expenseAdjustments)
      .where(eq(expenseAdjustments.originalTransactionId, source.id));

    const existingRefundsCents = Number(adjTotals?.refundsCents ?? 0);
    const existingReimbursementsCents = Number(adjTotals?.reimbursementsCents ?? 0);
    if (nextTotalAmountCents < existingRefundsCents + existingReimbursementsCents) {
      throw new SharingHttpError(
        409,
        'O valor total não pode ficar menor do que a soma de estornos e reembolsos já registrados.',
      );
    }

    const now = new Date();
    const nextDescription = input.description ?? source.description;
    const nextSplitRule = input.splitRule ?? source.splitRule;
    const descriptionChanged = nextDescription !== source.description;
    const splitRuleChanged = nextSplitRule !== source.splitRule;

    const auditChanges: StoredAuditChanges = {};
    if (descriptionChanged) {
      auditChanges.description = { before: source.description, after: nextDescription };
    }
    if (totalChanged) {
      auditChanges.totalAmountCents = { before: source.amountCents, after: nextTotalAmountCents };
    }
    if (splitRuleChanged) {
      auditChanges.splitRule = { before: source.splitRule, after: nextSplitRule };
    }

    const shareDiffs: StoredAuditShareDiff[] = [];

    if (input.shares !== undefined || input.splitRule !== undefined || totalChanged) {
      if (!input.shares || input.shares.length !== source.shares.length) {
        throw new SharingHttpError(
          400,
          'Informe os valores atualizados para todos os participantes da divisão.',
        );
      }

      const existingById = new Map(source.shares.map((s) => [s.id, s]));
      const seenIds = new Set<string>();
      for (const sharePatch of input.shares) {
        if (!existingById.has(sharePatch.shareId) || seenIds.has(sharePatch.shareId)) {
          throw new SharingHttpError(400, 'Lista de participantes da divisão inválida.');
        }
        seenIds.add(sharePatch.shareId);
      }

      if (source.shares.length === 1) {
        // Owner is the sole remaining participant after prior removals.
        const onlyShare = input.shares[0]!;
        if (onlyShare.shareAmountCents !== nextTotalAmountCents) {
          throw new SharingHttpError(
            400,
            'A cota do proprietário deve corresponder ao valor total da transação.',
          );
        }
      } else {
        validateSplitShares(
          nextTotalAmountCents,
          nextSplitRule,
          input.shares.map((s) => ({
            shareAmountCents: s.shareAmountCents,
            sharePercentageBps:
              nextSplitRule === 'percentage' ? (s.sharePercentageBps ?? null) : null,
          })),
        );
      }

      const ownerPatch = input.shares.find((s) => existingById.get(s.shareId)?.role === 'owner');
      const ownerPrev = source.shares.find((s) => s.role === 'owner');
      if (
        ownerPatch &&
        ownerPrev &&
        ownerPatch.shareAmountCents - ownerPrev.refundedShareAmountCents <
          existingReimbursementsCents
      ) {
        throw new SharingHttpError(
          409,
          'A cota líquida do proprietário não pode ficar menor do que o valor já reembolsado nesta transação.',
        );
      }
      const ownerEntersPendingReconfirmation =
        access.role !== 'owner' &&
        ownerPrev !== undefined &&
        ownerPrev.participantUserId !== null &&
        ownerPatch !== undefined &&
        (totalChanged || ownerPatch.shareAmountCents !== ownerPrev.shareAmountCents);

      for (const sharePatch of input.shares) {
        const prev = existingById.get(sharePatch.shareId)!;
        if (sharePatch.shareAmountCents < prev.refundedShareAmountCents) {
          throw new SharingHttpError(
            409,
            'A cota de um participante não pode ficar menor do que o valor já estornado nesta transação.',
          );
        }
        const nextBps =
          nextSplitRule === 'percentage' && source.shares.length >= 2
            ? (sharePatch.sharePercentageBps ?? null)
            : null;
        const shareAmountChanged = sharePatch.shareAmountCents !== prev.shareAmountCents;
        const shareBpsChanged = nextBps !== prev.sharePercentageBps;

        // DP-01 (Scenario 8): material financial change transitions affected accepted active participants
        // (other than the actor making the edit) to `pending_reconfirmation`, keeping `confirmedShareAmountCents` unchanged.
        // Anonymized deleted-user shares (participantUserId === null) cannot reconfirm and keep `accepted`.
        let nextStatus: InvitationStatus = prev.invitationStatus;
        let nextConfirmedAmount: number | null = prev.confirmedShareAmountCents;

        if (prev.id === access.actorShare.id) {
          nextStatus = 'accepted';
          nextConfirmedAmount = ownerEntersPendingReconfirmation
            ? (prev.confirmedShareAmountCents ?? prev.shareAmountCents)
            : sharePatch.shareAmountCents;
        } else if (
          prev.participantUserId === null &&
          isAnonymizedPlaceholderEmail(prev.invitedEmailNormalized)
        ) {
          nextStatus = prev.role === 'owner' ? 'accepted' : prev.invitationStatus;
          nextConfirmedAmount =
            prev.invitationStatus === 'accepted'
              ? sharePatch.shareAmountCents
              : prev.confirmedShareAmountCents;
        } else if (
          (prev.invitationStatus === 'accepted' ||
            prev.invitationStatus === 'pending_reconfirmation') &&
          (totalChanged || shareAmountChanged)
        ) {
          nextStatus = 'pending_reconfirmation';
          // Preserve previously confirmed amount until the participant explicitly reconfirms.
          nextConfirmedAmount = prev.confirmedShareAmountCents ?? prev.shareAmountCents;
        }

        await tx
          .update(transactionShares)
          .set({
            shareAmountCents: sharePatch.shareAmountCents,
            confirmedShareAmountCents: nextConfirmedAmount,
            sharePercentageBps: nextBps,
            invitationStatus: nextStatus,
            updatedAt: now,
          })
          .where(
            and(
              eq(transactionShares.id, sharePatch.shareId),
              eq(transactionShares.transactionId, source.id),
            ),
          );

        if (
          shareAmountChanged ||
          shareBpsChanged ||
          nextStatus !== prev.invitationStatus
        ) {
          shareDiffs.push({
            shareId: prev.id,
            participantUserId: prev.participantUserId,
            displayName: getAuditShareDisplayName(prev),
            invitedEmail: prev.invitedEmailNormalized,
            role: prev.role,
            visibilityScope: prev.visibilityScope,
            shareAmountCentsBefore: prev.shareAmountCents,
            shareAmountCentsAfter: sharePatch.shareAmountCents,
            sharePercentageBpsBefore: prev.sharePercentageBps,
            sharePercentageBpsAfter: nextBps,
            statusBefore: prev.invitationStatus,
            statusAfter: nextStatus,
          });
        }
      }
    }

    if (shareDiffs.length > 0) {
      auditChanges.shares = shareDiffs;
    }

    await tx
      .update(transactions)
      .set({
        description: nextDescription,
        amountCents: nextTotalAmountCents,
        splitRule: nextSplitRule,
        updatedAt: now,
      })
      .where(eq(transactions.id, source.id));

    if (totalChanged && source.statementId && source.ownerUserId) {
      await reconcileStatementStatusForOwner(tx, source.statementId, source.ownerUserId);
    }

    if (Object.keys(auditChanges).length > 0) {
      await recordAuditEntry(tx, {
        entityType: 'transaction',
        entityId: source.id,
        transactionId: source.id,
        actorUserId,
        action: 'shared_updated',
        changes: auditChanges,
      });
    }

    return loadAndProjectForActor(tx, actorUserId, source.id);
  });
}

export async function reconfirmSharedTransaction(
  db: DatabaseClient['db'],
  actorUserId: string,
  transactionId: string,
): Promise<SharedTransactionViewDto> {
  return db.transaction(async (tx) => {
    // Lock parent transaction and share together to serialize against cancelSharedTransaction.
    const locked = await tx.execute<{ id: string; cancelled_at: Date | null }>(
      sql`
        SELECT t.id, t.cancelled_at
        FROM transactions t
        INNER JOIN transaction_shares ts ON ts.transaction_id = t.id
        WHERE t.id = ${transactionId}
          AND ts.participant_user_id = ${actorUserId}
        FOR UPDATE OF t, ts
      `,
    );

    if (locked.rows.length === 0) {
      throw new SharingHttpError(404, 'Transação compartilhada não encontrada.');
    }

    if (locked.rows[0]!.cancelled_at !== null) {
      throw new SharingHttpError(
        409,
        'Não é possível reconfirmar uma transação compartilhada que foi cancelada.',
      );
    }

    const [share] = await tx
      .select()
      .from(transactionShares)
      .where(
        and(
          eq(transactionShares.transactionId, transactionId),
          eq(transactionShares.participantUserId, actorUserId),
        ),
      )
      .limit(1);

    if (!share) {
      throw new SharingHttpError(404, 'Transação compartilhada não encontrada.');
    }

    if (share.invitationStatus !== 'pending_reconfirmation') {
      throw new SharingHttpError(
        409,
        'Esta participação não possui alteração pendente de reconfirmação.',
      );
    }

    const [actorUser] = await tx
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, actorUserId))
      .limit(1);

    const previousConfirmedCents =
      share.confirmedShareAmountCents !== null
        ? Number(share.confirmedShareAmountCents)
        : Number(share.shareAmountCents);
    const nextConfirmedCents = Number(share.shareAmountCents);
    const now = new Date();

    await tx
      .update(transactionShares)
      .set({
        invitationStatus: 'accepted',
        confirmedShareAmountCents: nextConfirmedCents,
        respondedAt: now,
        updatedAt: now,
      })
      .where(eq(transactionShares.id, share.id));

    // When the Owner reconfirms an Editor-proposed split, also commit the confirmed share amount for
    // already-accepted guest shares (e.g. the Editor whose confirmed balance was held until Owner consent).
    if (share.role === 'owner') {
      await tx
        .update(transactionShares)
        .set({
          confirmedShareAmountCents: sql`${transactionShares.shareAmountCents}`,
          updatedAt: now,
        })
        .where(
          and(
            eq(transactionShares.transactionId, transactionId),
            eq(transactionShares.invitationStatus, 'accepted'),
            ne(transactionShares.role, 'owner'),
          ),
        );
    }

    await recordAuditEntry(tx, {
      entityType: 'transaction',
      entityId: transactionId,
      transactionId,
      actorUserId,
      action: 'share_reconfirmed',
      changes: {
        shares: [
          {
            shareId: share.id,
            participantUserId: actorUserId,
            displayName: actorUser?.name ?? share.invitedEmailNormalized,
            invitedEmail: share.invitedEmailNormalized,
            role: share.role as ParticipantRole,
            visibilityScope: share.visibilityScope as VisibilityScope,
            shareAmountCentsBefore: previousConfirmedCents,
            shareAmountCentsAfter: nextConfirmedCents,
            statusBefore: 'pending_reconfirmation',
            statusAfter: 'accepted',
          },
        ],
      },
    });

    return loadAndProjectForActor(tx, actorUserId, transactionId);
  });
}

export interface RemoveParticipantInput {
  splitRule?: SplitRule;
  shares?: Array<{
    shareId: string;
    shareAmountCents: number;
    sharePercentageBps?: number | null;
  }>;
}

function computeAutomaticRemainingSplit(
  totalAmountCents: number,
  splitRule: SplitRule,
  removedShare: ShareRecordWithUser,
  remainingShares: readonly ShareRecordWithUser[],
): Array<{ shareId: string; shareAmountCents: number; sharePercentageBps: number | null }> {
  if (remainingShares.length === 1) {
    return [
      {
        shareId: remainingShares[0]!.id,
        shareAmountCents: totalAmountCents,
        sharePercentageBps: null,
      },
    ];
  }

  const ownerIndex = Math.max(
    0,
    remainingShares.findIndex((s) => s.role === 'owner'),
  );

  if (splitRule === 'equal') {
    if (totalAmountCents < remainingShares.length) {
      throw new SharingHttpError(
        400,
        'O valor total é pequeno demais para redistribuir automaticamente entre os participantes restantes.',
      );
    }
    const amounts = calculateEqualSplitCents(totalAmountCents, remainingShares.length, ownerIndex);
    return remainingShares.map((s, idx) => ({
      shareId: s.id,
      shareAmountCents: amounts[idx]!,
      sharePercentageBps: null,
    }));
  }

  if (splitRule === 'percentage') {
    const rawWeights = remainingShares.map((s) => Math.max(1, s.sharePercentageBps ?? 1));
    const weightSum = rawWeights.reduce((acc, w) => acc + w, 0);
    const scaledBps = rawWeights.map((w) => Math.max(1, Math.floor((w * 10000) / weightSum)));
    const bpsDiff = 10000 - scaledBps.reduce((acc, b) => acc + b, 0);
    // Apply positive remainder to Owner; if negative due to clamping, subtract from largest shares keeping >= 1.
    if (bpsDiff > 0) {
      scaledBps[ownerIndex] = scaledBps[ownerIndex]! + bpsDiff;
    } else if (bpsDiff < 0) {
      let toRemove = -bpsDiff;
      for (let i = 0; i < scaledBps.length && toRemove > 0; i += 1) {
        const available = scaledBps[i]! - 1;
        if (available > 0) {
          const take = Math.min(available, toRemove);
          scaledBps[i] = scaledBps[i]! - take;
          toRemove -= take;
        }
      }
    }

    try {
      const amounts = calculatePercentageSplitCents(totalAmountCents, scaledBps, ownerIndex);
      return remainingShares.map((s, idx) => ({
        shareId: s.id,
        shareAmountCents: amounts[idx]!,
        sharePercentageBps: scaledBps[idx]!,
      }));
    } catch {
      throw new SharingHttpError(
        400,
        'Não foi possível recalcular os percentuais automaticamente sem gerar cota zerada. Informe a nova divisão manualmente.',
      );
    }
  }

  // fixed_amount: absorb removed share's amount into the Owner's share to keep exact cent sum.
  return remainingShares.map((s, idx) => ({
    shareId: s.id,
    shareAmountCents:
      idx === ownerIndex ? s.shareAmountCents + removedShare.shareAmountCents : s.shareAmountCents,
    sharePercentageBps: null,
  }));
}

export async function removeSharedParticipant(
  db: DatabaseClient['db'],
  actorUserId: string,
  transactionId: string,
  targetShareId: string,
  input?: RemoveParticipantInput,
): Promise<SharedTransactionViewDto> {
  return db.transaction(async (tx) => {
    const { source, access } = await lockAndAuthorizeSharedTransaction(
      tx,
      actorUserId,
      transactionId,
    );

    if (!access.canManageParticipants) {
      throw new SharingHttpError(
        403,
        'Apenas o proprietário pode remover participantes da transação compartilhada.',
      );
    }

    if (source.cancelledAt !== null) {
      throw new SharingHttpError(
        409,
        'Não é possível remover participantes de uma transação compartilhada cancelada.',
      );
    }

    const targetShare = source.shares.find((s) => s.id === targetShareId);
    if (!targetShare) {
      throw new SharingHttpError(404, 'Participante não encontrado nesta transação.');
    }

    if (targetShare.role === 'owner') {
      throw new SharingHttpError(
        400,
        'O proprietário não pode ser removido da própria transação compartilhada.',
      );
    }

    if (targetShare.refundedShareAmountCents > 0) {
      throw new SharingHttpError(
        409,
        'Não é possível remover este participante porque já há um estorno proporcional aplicado à cota dele.',
      );
    }

    // DP-02 (Scenario 4): block participant removal if any Settlement is already linked to this transaction + participant
    // (including anonymized deleted participants whose payer/receiver userId was set to NULL).
    const isAnonymizedTarget =
      targetShare.participantUserId === null &&
      isAnonymizedPlaceholderEmail(targetShare.invitedEmailNormalized);

    if (targetShare.participantUserId !== null || isAnonymizedTarget) {
      const linkedSettlement = await tx
        .select({ id: settlements.id })
        .from(settlements)
        .where(
          and(
            eq(settlements.transactionId, source.id),
            targetShare.participantUserId !== null
              ? or(
                  eq(settlements.payerUserId, targetShare.participantUserId),
                  eq(settlements.receiverUserId, targetShare.participantUserId),
                )
              : or(isNull(settlements.payerUserId), isNull(settlements.receiverUserId)),
          ),
        )
        .limit(1);

      if (linkedSettlement.length > 0) {
        throw new SharingHttpError(
          409,
          'Não é possível remover este participante porque já existe um acerto de contas vinculado a esta transação. Realize um ajuste ou cancele a transação explicitamente.',
        );
      }
    }

    const remainingShares = source.shares.filter((s) => s.id !== targetShare.id);
    const nextSplitRule = input?.splitRule ?? source.splitRule;

    let recalculated: Array<{
      shareId: string;
      shareAmountCents: number;
      sharePercentageBps: number | null;
    }>;

    if (input?.shares) {
      if (input.shares.length !== remainingShares.length) {
        throw new SharingHttpError(
          400,
          'Informe as cotas recalculadas para todos os participantes restantes.',
        );
      }
      const remainingIds = new Set(remainingShares.map((s) => s.id));
      const seenIds = new Set<string>();
      for (const patch of input.shares) {
        if (!remainingIds.has(patch.shareId) || seenIds.has(patch.shareId)) {
          throw new SharingHttpError(400, 'Lista de participantes restantes inválida.');
        }
        seenIds.add(patch.shareId);
      }
      if (remainingShares.length === 1) {
        if (input.shares[0]!.shareAmountCents !== source.amountCents) {
          throw new SharingHttpError(
            400,
            'A cota do proprietário restante deve ser igual ao valor total da transação.',
          );
        }
        recalculated = [
          {
            shareId: input.shares[0]!.shareId,
            shareAmountCents: source.amountCents,
            sharePercentageBps: null,
          },
        ];
      } else {
        validateSplitShares(
          source.amountCents,
          nextSplitRule,
          input.shares.map((s) => ({
            shareAmountCents: s.shareAmountCents,
            sharePercentageBps:
              nextSplitRule === 'percentage' ? (s.sharePercentageBps ?? null) : null,
          })),
        );
        recalculated = input.shares.map((s) => ({
          shareId: s.shareId,
          shareAmountCents: s.shareAmountCents,
          sharePercentageBps:
            nextSplitRule === 'percentage' ? (s.sharePercentageBps ?? null) : null,
        }));
      }
    } else {
      recalculated = computeAutomaticRemainingSplit(
        source.amountCents,
        nextSplitRule,
        targetShare,
        remainingShares,
      );
    }

    const now = new Date();
    const remainingById = new Map(remainingShares.map((s) => [s.id, s]));
    const [remAdjRow] = await tx
      .select({
        reimbursementsCents: sql<string>`COALESCE(SUM(${expenseAdjustments.amountCents}) FILTER (WHERE ${expenseAdjustments.kind} = 'reimbursement'), 0)`,
      })
      .from(expenseAdjustments)
      .where(eq(expenseAdjustments.originalTransactionId, source.id));
    const existingReimbursementsForRemoval = Number(remAdjRow?.reimbursementsCents ?? 0);

    for (const nextShare of recalculated) {
      const prev = remainingById.get(nextShare.shareId)!;
      if (nextShare.shareAmountCents < prev.refundedShareAmountCents) {
        throw new SharingHttpError(
          409,
          'O recálculo da divisão reduziria uma cota abaixo do valor já estornado. Informe uma divisão compatível ou cancele a transação.',
        );
      }
      if (
        prev.role === 'owner' &&
        nextShare.shareAmountCents - prev.refundedShareAmountCents <
          existingReimbursementsForRemoval
      ) {
        throw new SharingHttpError(
          409,
          'A cota líquida do proprietário não pode ficar abaixo do valor já reembolsado.',
        );
      }
    }
    const shareDiffs: StoredAuditShareDiff[] = [
      {
        shareId: targetShare.id,
        participantUserId: targetShare.participantUserId,
        displayName: getAuditShareDisplayName(targetShare),
        invitedEmail: targetShare.invitedEmailNormalized,
        role: targetShare.role,
        visibilityScope: targetShare.visibilityScope,
        shareAmountCentsBefore: targetShare.shareAmountCents,
        shareAmountCentsAfter: null,
        sharePercentageBpsBefore: targetShare.sharePercentageBps,
        sharePercentageBpsAfter: null,
        statusBefore: targetShare.invitationStatus,
        statusAfter: 'removed',
      },
    ];

    for (const nextShare of recalculated) {
      const prev = remainingById.get(nextShare.shareId)!;
      const shareAmountChanged = nextShare.shareAmountCents !== prev.shareAmountCents;

      let nextStatus: InvitationStatus = prev.invitationStatus;
      let nextConfirmedAmount: number | null = prev.confirmedShareAmountCents;

      if (prev.id === access.actorShare.id) {
        nextStatus = 'accepted';
        nextConfirmedAmount = nextShare.shareAmountCents;
      } else if (
        (prev.invitationStatus === 'accepted' ||
          prev.invitationStatus === 'pending_reconfirmation') &&
        shareAmountChanged
      ) {
        nextStatus = 'pending_reconfirmation';
        nextConfirmedAmount = prev.confirmedShareAmountCents ?? prev.shareAmountCents;
      }

      await tx
        .update(transactionShares)
        .set({
          shareAmountCents: nextShare.shareAmountCents,
          confirmedShareAmountCents: nextConfirmedAmount,
          sharePercentageBps: nextShare.sharePercentageBps,
          invitationStatus: nextStatus,
          updatedAt: now,
        })
        .where(
          and(
            eq(transactionShares.id, nextShare.shareId),
            eq(transactionShares.transactionId, source.id),
          ),
        );

      if (
        shareAmountChanged ||
        nextShare.sharePercentageBps !== prev.sharePercentageBps ||
        nextStatus !== prev.invitationStatus
      ) {
        shareDiffs.push({
          shareId: prev.id,
          participantUserId: prev.participantUserId,
          displayName: getAuditShareDisplayName(prev),
          invitedEmail: prev.invitedEmailNormalized,
          role: prev.role,
          visibilityScope: prev.visibilityScope,
          shareAmountCentsBefore: prev.shareAmountCents,
          shareAmountCentsAfter: nextShare.shareAmountCents,
          sharePercentageBpsBefore: prev.sharePercentageBps,
          sharePercentageBpsAfter: nextShare.sharePercentageBps,
          statusBefore: prev.invitationStatus,
          statusAfter: nextStatus,
        });
      }
    }

    // Revoke removed participant's access immediately (subsequent requests return 404).
    await tx
      .delete(transactionShares)
      .where(
        and(
          eq(transactionShares.id, targetShare.id),
          eq(transactionShares.transactionId, source.id),
        ),
      );

    await tx
      .update(transactions)
      .set({
        splitRule: nextSplitRule,
        updatedAt: now,
      })
      .where(eq(transactions.id, source.id));

    const auditChanges: StoredAuditChanges = {
      removedParticipant: {
        shareId: targetShare.id,
        participantUserId: targetShare.participantUserId,
        displayName: getAuditShareDisplayName(targetShare),
        shareAmountCentsBefore: targetShare.shareAmountCents,
      },
      shares: shareDiffs,
    };
    if (nextSplitRule !== source.splitRule) {
      auditChanges.splitRule = { before: source.splitRule, after: nextSplitRule };
    }

    await recordAuditEntry(tx, {
      entityType: 'transaction',
      entityId: source.id,
      transactionId: source.id,
      actorUserId,
      action: 'participant_removed',
      changes: auditChanges,
    });

    return loadAndProjectForActor(tx, actorUserId, source.id);
  });
}

export async function cancelSharedTransaction(
  db: DatabaseClient['db'],
  actorUserId: string,
  transactionId: string,
  reason?: string | null,
): Promise<SharedTransactionViewDto> {
  return db.transaction(async (tx) => {
    const { source, access } = await lockAndAuthorizeSharedTransaction(
      tx,
      actorUserId,
      transactionId,
    );

    if (!access.canManageParticipants) {
      throw new SharingHttpError(
        403,
        'Apenas o proprietário pode cancelar a transação compartilhada.',
      );
    }

    if (source.cancelledAt !== null) {
      throw new SharingHttpError(409, 'Esta transação compartilhada já foi cancelada.');
    }

    const normalizedReason = reason?.trim() ? reason.trim() : null;
    const now = new Date();

    await tx
      .update(transactions)
      .set({
        cancelledAt: now,
        cancelledByUserId: actorUserId,
        cancellationReason: normalizedReason,
        updatedAt: now,
      })
      .where(eq(transactions.id, source.id));

    const adjStatementRows = await tx
      .select({ statementId: expenseAdjustments.statementId })
      .from(expenseAdjustments)
      .where(eq(expenseAdjustments.originalTransactionId, source.id));

    const statementIdsToReconcile = new Set<string>();
    if (source.statementId) statementIdsToReconcile.add(source.statementId);
    for (const row of adjStatementRows) {
      if (row.statementId) statementIdsToReconcile.add(row.statementId);
    }
    if (source.ownerUserId) {
      for (const stmtId of statementIdsToReconcile) {
        await reconcileStatementStatusForOwner(tx, stmtId, source.ownerUserId);
      }
    }

    await recordAuditEntry(tx, {
      entityType: 'transaction',
      entityId: source.id,
      transactionId: source.id,
      actorUserId,
      action: 'shared_cancelled',
      changes: {
        cancelled: {
          before: false,
          after: true,
          reason: normalizedReason,
        },
      },
    });

    return loadAndProjectForActor(tx, actorUserId, source.id);
  });
}

export async function listSharedTransactionAuditEntries(
  db: DatabaseClient['db'],
  actorUserId: string,
  transactionId: string,
): Promise<SharedAuditEntryDto[]> {
  const sources = await loadProjectionSourcesForActor(db, actorUserId, [transactionId]);
  const source = sources.get(transactionId);
  if (!source) {
    throw new SharingHttpError(404, 'Transação compartilhada não encontrada.');
  }

  const access = authorizeSharedTransactionAccess(actorUserId, source.shares);
  if (!access) {
    throw new SharingHttpError(404, 'Transação compartilhada não encontrada.');
  }

  const rows = await db
    .select({
      id: auditEntries.id,
      action: auditEntries.action,
      actorUserId: auditEntries.actorUserId,
      actorName: users.name,
      changes: auditEntries.changes,
      createdAt: auditEntries.createdAt,
    })
    .from(auditEntries)
    .leftJoin(users, eq(auditEntries.actorUserId, users.id))
    .where(eq(auditEntries.transactionId, source.id))
    .orderBy(desc(auditEntries.createdAt), desc(auditEntries.id));

  return projectAuditEntries(
    access,
    source,
    rows.map((row) => ({
      id: row.id,
      action: row.action as AuditAction,
      actorUserId: row.actorUserId,
      actorName: row.actorName ?? null,
      changes: row.changes,
      createdAt: row.createdAt,
    })),
  );
}

export interface UpdateMyShareMetadataInput {
  categoryId?: string | null;
  privateNotes?: string | null;
}

export async function updateMyShareMetadata(
  db: DatabaseClient['db'],
  actorUserId: string,
  transactionId: string,
  input: UpdateMyShareMetadataInput,
): Promise<SharedTransactionViewDto> {
  return db.transaction(async (tx) => {
    const sources = await loadProjectionSourcesForActor(tx, actorUserId, [transactionId]);
    const source = sources.get(transactionId);
    if (!source) {
      throw new SharingHttpError(404, 'Transação compartilhada não encontrada.');
    }

    const access = authorizeSharedTransactionAccess(actorUserId, source.shares);
    if (!access) {
      throw new SharingHttpError(404, 'Transação compartilhada não encontrada.');
    }

    if (source.cancelledAt !== null) {
      throw new SharingHttpError(
        409,
        'Não é possível editar metadados de uma transação compartilhada cancelada.',
      );
    }

    const nextCategoryId =
      input.categoryId !== undefined ? input.categoryId : access.actorShare.categoryId;
    const nextPrivateNotes =
      input.privateNotes !== undefined
        ? input.privateNotes?.trim() || null
        : access.actorShare.privateNotes;

    if (nextCategoryId !== null) {
      try {
        await assertOwnedCategory(tx, actorUserId, nextCategoryId);
      } catch (error) {
        if (error instanceof LedgerHttpError) {
          throw new SharingHttpError(error.statusCode, error.message);
        }
        throw error;
      }
    }

    const now = new Date();
    await tx
      .update(transactionShares)
      .set({
        categoryId: nextCategoryId,
        privateNotes: nextPrivateNotes,
        updatedAt: now,
      })
      .where(eq(transactionShares.id, access.actorShare.id));

    // Keep Owner's transaction row synced with their own private category and notes.
    if (access.role === 'owner') {
      const ownerPrivateChanges: NonNullable<StoredAuditChanges['ownerPrivate']> = {};
      if (nextCategoryId !== source.categoryId) {
        ownerPrivateChanges.categoryId = { before: source.categoryId, after: nextCategoryId };
      }
      if (nextPrivateNotes !== source.privateNotes) {
        ownerPrivateChanges.privateNotesChanged = true;
      }

      await tx
        .update(transactions)
        .set({
          categoryId: nextCategoryId,
          privateNotes: nextPrivateNotes,
          updatedAt: now,
        })
        .where(eq(transactions.id, source.id));

      if (Object.keys(ownerPrivateChanges).length > 0) {
        await recordAuditEntry(tx, {
          entityType: 'transaction',
          entityId: source.id,
          transactionId: source.id,
          actorUserId,
          action: 'shared_updated',
          changes: { ownerPrivate: ownerPrivateChanges },
        });
      }
    }

    return loadAndProjectForActor(tx, actorUserId, source.id);
  });
}
