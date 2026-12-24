import type { DuplicateCandidateTransactionDto, ImportBatchItemType } from '@bianchi-finance/shared';
import { and, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import { statements, transactions } from '../../db/schema.js';
import {
  LedgerHttpError,
  assertAccountOwned,
  assertCategoryOwned,
  assertCreditCardOwned,
  reconcileStatementsStatuses,
  resolveAndValidateTransactionInput,
  type DbExecutor,
} from './ledgerService.js';

export { LedgerHttpError, reconcileStatementsStatuses };

const DUPLICATE_CANDIDATE_SELECT = {
  id: transactions.id,
  type: transactions.type,
  description: transactions.description,
  amountCents: transactions.amountCents,
  occurredOn: transactions.occurredOn,
  financialAccountId: transactions.financialAccountId,
  creditCardId: statements.creditCardId,
} as const;

function toDuplicateCandidateDto(row: {
  id: string;
  type: string;
  description: string;
  amountCents: number;
  occurredOn: string;
  financialAccountId: string | null;
  creditCardId: string | null;
}): DuplicateCandidateTransactionDto {
  return {
    id: row.id,
    type: row.type as ImportBatchItemType,
    description: row.description,
    amountCents: Number(row.amountCents),
    occurredOn: row.occurredOn,
    financialAccountId: row.financialAccountId,
    creditCardId: row.creditCardId ?? null,
  };
}

export async function assertLedgerDestinationsOwned(
  tx: DbExecutor,
  ownerUserId: string,
  links: {
    financialAccountId?: string | null;
    creditCardId?: string | null;
    categoryId?: string | null;
  },
): Promise<void> {
  if (links.financialAccountId) {
    await assertAccountOwned(tx, links.financialAccountId, ownerUserId);
  }
  if (links.creditCardId) {
    await assertCreditCardOwned(tx, links.creditCardId, ownerUserId);
  }
  if (links.categoryId) {
    await assertCategoryOwned(tx, links.categoryId, ownerUserId);
  }
}

export async function findDuplicateTransactionCandidates(
  db: DbExecutor,
  ownerUserId: string,
  params: {
    minOccurredOn: string;
    maxOccurredOn: string;
    amountCentsList: number[];
  },
): Promise<DuplicateCandidateTransactionDto[]> {
  if (params.amountCentsList.length === 0) {
    return [];
  }

  const uniqueAmounts = Array.from(new Set(params.amountCentsList));
  const rows = await db
    .select(DUPLICATE_CANDIDATE_SELECT)
    .from(transactions)
    .leftJoin(statements, eq(transactions.statementId, statements.id))
    .where(
      and(
        eq(transactions.ownerUserId, ownerUserId),
        isNull(transactions.cancelledAt),
        inArray(transactions.type, ['income', 'expense']),
        inArray(transactions.amountCents, uniqueAmounts),
        gte(transactions.occurredOn, params.minOccurredOn),
        lte(transactions.occurredOn, params.maxOccurredOn),
      ),
    );

  return rows.map(toDuplicateCandidateDto);
}

export async function getTransactionsSummaryByIds(
  db: DbExecutor,
  ownerUserId: string,
  transactionIds: string[],
): Promise<Map<string, DuplicateCandidateTransactionDto>> {
  const uniqueIds = Array.from(new Set(transactionIds));
  if (uniqueIds.length === 0) {
    return new Map();
  }

  const rows = await db
    .select(DUPLICATE_CANDIDATE_SELECT)
    .from(transactions)
    .leftJoin(statements, eq(transactions.statementId, statements.id))
    .where(
      and(
        eq(transactions.ownerUserId, ownerUserId),
        inArray(transactions.id, uniqueIds),
        inArray(transactions.type, ['income', 'expense']),
      ),
    );

  const map = new Map<string, DuplicateCandidateTransactionDto>();
  for (const row of rows) {
    map.set(row.id, toDuplicateCandidateDto(row));
  }
  return map;
}

export async function assertOwnedTransactionForLinking(
  tx: DbExecutor,
  ownerUserId: string,
  transactionId: string,
): Promise<void> {
  const [existing] = await tx
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        eq(transactions.id, transactionId),
        eq(transactions.ownerUserId, ownerUserId),
        isNull(transactions.cancelledAt),
      ),
    )
    .limit(1);

  if (!existing) {
    throw new LedgerHttpError(404, 'Transação para vínculo não encontrada.');
  }
}

export async function createImportedTransactionInTx(
  tx: DbExecutor,
  ownerUserId: string,
  input: {
    type: ImportBatchItemType;
    description: string;
    amountCents: number;
    occurredOn: string;
    financialAccountId: string | null;
    creditCardId: string | null;
    categoryId: string | null;
    importedDocumentId: string;
  },
): Promise<{ id: string; statementId: string | null }> {
  const resolved = await resolveAndValidateTransactionInput(tx, ownerUserId, {
    type: input.type,
    description: input.description,
    amountCents: input.amountCents,
    occurredOn: input.occurredOn,
    financialAccountId: input.financialAccountId,
    destinationFinancialAccountId: null,
    creditCardId: input.creditCardId,
    statementId: null,
    categoryId: input.categoryId,
  });

  const [created] = await tx
    .insert(transactions)
    .values({
      ownerUserId,
      type: resolved.fields.type,
      description: resolved.fields.description,
      amountCents: resolved.fields.amountCents,
      occurredOn: resolved.fields.occurredOn,
      financialAccountId: resolved.fields.financialAccountId,
      destinationFinancialAccountId: null,
      statementId: resolved.fields.statementId,
      categoryId: resolved.fields.categoryId,
      importedDocumentId: input.importedDocumentId,
    })
    .returning({
      id: transactions.id,
      statementId: transactions.statementId,
    });

  if (!created) {
    throw new LedgerHttpError(500, 'Não foi possível criar a transação importada.');
  }

  return created;
}

export async function linkDocumentToTransactionInTx(
  tx: DbExecutor,
  ownerUserId: string,
  transactionId: string,
  importedDocumentId: string,
): Promise<{ previousImportedDocumentId: string | null }> {
  const [existing] = await tx
    .select({
      id: transactions.id,
      importedDocumentId: transactions.importedDocumentId,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.id, transactionId),
        eq(transactions.ownerUserId, ownerUserId),
        isNull(transactions.cancelledAt),
      ),
    )
    .for('update')
    .limit(1);

  if (!existing) {
    throw new LedgerHttpError(404, 'Transação para vínculo não encontrada.');
  }

  await tx
    .update(transactions)
    .set({
      importedDocumentId,
      updatedAt: new Date(),
    })
    .where(and(eq(transactions.id, transactionId), eq(transactions.ownerUserId, ownerUserId)));

  return { previousImportedDocumentId: existing.importedDocumentId };
}
