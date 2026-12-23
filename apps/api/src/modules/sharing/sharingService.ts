import {
  validateExactSplitSum,
  type InvitableParticipantRole,
  type InvitationStatus,
  type ParticipantRole,
  type ShareInvitationDto,
  type ShareableTransactionType,
  type SharedTransactionViewDto,
  type SplitRule,
  type VisibilityScope,
} from '@bianchi-finance/shared';
import { and, asc, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import type { DatabaseClient, DbExecutor } from '../../db/client.js';
import { getPgErrorCode } from '../../db/pgErrors.js';
import {
  statements,
  transactionShares,
  transactions,
  users,
} from '../../db/schema.js';
import { LedgerHttpError, assertOwnedCategory } from '../ledger/ledgerFacade.js';
import {
  authorizeSharedTransactionAccess,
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
      createdAt: transactions.createdAt,
      updatedAt: transactions.updatedAt,
    })
    .from(transactions)
    .innerJoin(users, eq(transactions.ownerUserId, users.id))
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
      ownerName: row.ownerName,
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
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      shares: sharesByTxId.get(row.id) ?? [],
    });
  }

  return map;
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

      const [ownerUser] = await tx
        .select({ id: users.id, emailNormalized: users.emailNormalized })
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

      await tx.insert(transactionShares).values([
        {
          transactionId: txRow.id,
          ownerUserId: actorUserId,
          participantUserId: actorUserId,
          invitedEmailNormalized: ownerUser.emailNormalized,
          role: 'owner',
          visibilityScope: 'full',
          invitationStatus: 'accepted',
          shareAmountCents: input.ownerShareAmountCents,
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
          sharePercentageBps: p.sharePercentageBps,
          categoryId: null,
          privateNotes: null,
          respondedAt: null,
        })),
      ]);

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
    .where(
      and(
        eq(transactionShares.participantUserId, actorUserId),
        eq(transactionShares.invitationStatus, 'pending'),
        ne(transactionShares.role, 'owner'),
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
    if (!source) continue;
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
      .for('update')
      .limit(1);

    if (!share) {
      throw new SharingHttpError(404, 'Convite de compartilhamento não encontrado.');
    }

    if (share.invitationStatus !== 'pending') {
      throw new SharingHttpError(409, 'Este convite já foi respondido anteriormente.');
    }

    const nextStatus: InvitationStatus = decision === 'accept' ? 'accepted' : 'declined';
    const now = new Date();
    await tx
      .update(transactionShares)
      .set({
        invitationStatus: nextStatus,
        respondedAt: now,
        updatedAt: now,
      })
      .where(eq(transactionShares.id, share.id));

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
        eq(transactionShares.invitationStatus, 'accepted'),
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
    // Lock ONLY if actorUserId holds an accepted share on this transaction (never lock unrelated rows).
    const locked = await tx.execute<{ id: string }>(
      sql`
        SELECT t.id
        FROM transactions t
        INNER JOIN transaction_shares ts ON ts.transaction_id = t.id
        WHERE t.id = ${transactionId}
          AND ts.participant_user_id = ${actorUserId}
          AND ts.invitation_status = 'accepted'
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

    // Accepted Viewer cannot mutate shared fields (403 per CA-04 / TASK-009).
    if (!access.canEditSharedFields) {
      throw new SharingHttpError(
        403,
        'Apenas o proprietário ou editores podem alterar campos compartilhados.',
      );
    }

    const now = new Date();
    const nextDescription = input.description ?? source.description;
    const nextSplitRule = input.splitRule ?? source.splitRule;

    if (input.shares !== undefined || input.splitRule !== undefined) {
      if (!input.shares || input.shares.length !== source.shares.length) {
        throw new SharingHttpError(
          400,
          'Informe os valores atualizados para todos os participantes da divisão.',
        );
      }

      const existingIds = new Set(source.shares.map((s) => s.id));
      const seenIds = new Set<string>();
      for (const sharePatch of input.shares) {
        if (!existingIds.has(sharePatch.shareId) || seenIds.has(sharePatch.shareId)) {
          throw new SharingHttpError(400, 'Lista de participantes da divisão inválida.');
        }
        seenIds.add(sharePatch.shareId);
      }

      validateSplitShares(
        source.amountCents,
        nextSplitRule,
        input.shares.map((s) => ({
          shareAmountCents: s.shareAmountCents,
          sharePercentageBps: nextSplitRule === 'percentage' ? (s.sharePercentageBps ?? null) : null,
        })),
      );

      for (const sharePatch of input.shares) {
        await tx
          .update(transactionShares)
          .set({
            shareAmountCents: sharePatch.shareAmountCents,
            sharePercentageBps:
              nextSplitRule === 'percentage' ? (sharePatch.sharePercentageBps ?? null) : null,
            updatedAt: now,
          })
          .where(
            and(
              eq(transactionShares.id, sharePatch.shareId),
              eq(transactionShares.transactionId, source.id),
            ),
          );
      }
    }

    await tx
      .update(transactions)
      .set({
        description: nextDescription,
        splitRule: nextSplitRule,
        updatedAt: now,
      })
      .where(eq(transactions.id, source.id));

    return loadAndProjectForActor(tx, actorUserId, source.id);
  });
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
      await tx
        .update(transactions)
        .set({
          categoryId: nextCategoryId,
          privateNotes: nextPrivateNotes,
          updatedAt: now,
        })
        .where(eq(transactions.id, source.id));
    }

    return loadAndProjectForActor(tx, actorUserId, source.id);
  });
}
