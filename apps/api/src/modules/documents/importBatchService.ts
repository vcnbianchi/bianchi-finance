import type {
  ConfirmImportBatchResponse,
  DuplicateCandidateTransactionDto,
  ImportBatchDetailDto,
  ImportBatchItemAction,
  ImportBatchItemDto,
  ImportBatchItemType,
  ImportBatchStatus,
  ImportBatchSummaryDto,
  ImportedDocumentType,
} from '@bianchi-finance/shared';
import { and, asc, desc, eq, inArray, isNull, lt, ne, sql } from 'drizzle-orm';
import { recordAuditEntry } from '../../db/auditWriter.js';
import type { DatabaseClient } from '../../db/client.js';
import { getPgErrorCode } from '../../db/pgErrors.js';
import {
  importBatchItems,
  importBatches,
  importedDocuments,
  type ImportBatchItemRecord,
  type ImportBatchRecord,
} from '../../db/schema.js';
import {
  LedgerHttpError,
  assertLedgerDestinationsOwned,
  assertOwnedTransactionForLinking,
  createImportedTransactionInTx,
  findDuplicateTransactionCandidates,
  getTransactionsSummaryByIds,
  linkDocumentToTransactionInTx,
  reconcileStatementsStatuses,
} from '../ledger/ledgerImportFacade.js';
import {
  DocumentExtractionError,
  type DocumentExtractorPort,
} from './documentExtractorPort.js';
import {
  DUPLICATE_DATE_WINDOW_DAYS,
  addDaysIso,
  findBestDuplicateCandidate,
  type DestinationRef,
} from './duplicateMatcher.js';
import { sanitizeExtractedText, validateExtractionOutput } from './extractorValidation.js';
import type { FileStoragePort } from './fileStoragePort.js';

export const ABANDONED_BATCH_RETENTION_DAYS = 7;

const CANCELLABLE_BATCH_STATUSES = ['processing', 'ready_for_review', 'failed'] as const;

export class ImportBatchHttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = 'ImportBatchHttpError';
  }
}

interface DocumentHeaderInfo {
  originalFilename: string;
  documentType: string;
  deletedAt: Date | null;
}

interface BatchItemCounts {
  totalItemsCount: number;
  possibleDuplicatesCount: number;
}

function toImportBatchSummaryDto(
  batch: ImportBatchRecord,
  doc: DocumentHeaderInfo,
  counts: BatchItemCounts,
): ImportBatchSummaryDto {
  return {
    id: batch.id,
    importedDocumentId: batch.importedDocumentId,
    documentFilename: doc.originalFilename,
    documentType: doc.documentType as ImportedDocumentType,
    documentDeletedAt: doc.deletedAt ? doc.deletedAt.toISOString() : null,
    status: batch.status as ImportBatchStatus,
    isDuplicateDocument: batch.isDuplicateDocument,
    duplicateOfDocumentId: batch.duplicateOfDocumentId,
    defaultFinancialAccountId: batch.defaultFinancialAccountId,
    defaultCreditCardId: batch.defaultCreditCardId,
    errorMessage: batch.errorMessage,
    warnings: Array.isArray(batch.warnings) ? batch.warnings : [],
    totalItemsCount: counts.totalItemsCount,
    possibleDuplicatesCount: counts.possibleDuplicatesCount,
    confirmedAt: batch.confirmedAt ? batch.confirmedAt.toISOString() : null,
    cancelledAt: batch.cancelledAt ? batch.cancelledAt.toISOString() : null,
    createdAt: batch.createdAt.toISOString(),
    updatedAt: batch.updatedAt.toISOString(),
  };
}

function toImportBatchItemDto(
  item: ImportBatchItemRecord,
  candidatesMap: Map<string, DuplicateCandidateTransactionDto>,
): ImportBatchItemDto {
  return {
    id: item.id,
    importBatchId: item.importBatchId,
    lineOrder: item.lineOrder,
    type: item.type as ImportBatchItemType,
    description: item.description,
    amountCents: Number(item.amountCents),
    occurredOn: item.occurredOn,
    financialAccountId: item.financialAccountId,
    creditCardId: item.creditCardId,
    categoryId: item.categoryId,
    possibleDuplicate: item.possibleDuplicate,
    candidateTransactionId: item.candidateTransactionId,
    candidateTransaction: item.candidateTransactionId
      ? (candidatesMap.get(item.candidateTransactionId) ?? null)
      : null,
    action: item.action as ImportBatchItemAction,
    linkedTransactionId: item.linkedTransactionId,
    createdTransactionId: item.createdTransactionId,
  };
}

function resolveEffectiveDestination(
  item: DestinationRef,
  batchDefaults: DestinationRef,
): DestinationRef {
  // Only fall back to batch defaults when the item has no explicit destination of its own.
  if (item.financialAccountId !== null || item.creditCardId !== null) {
    return item;
  }
  return batchDefaults;
}

export async function createImportBatchForDocument(params: {
  db: DatabaseClient['db'];
  fileStorage: FileStoragePort;
  documentExtractor: DocumentExtractorPort;
  actorUserId: string;
  importedDocumentId: string;
  defaultFinancialAccountId?: string | null;
  defaultCreditCardId?: string | null;
}): Promise<ImportBatchDetailDto> {
  const {
    db,
    fileStorage,
    documentExtractor,
    actorUserId,
    importedDocumentId,
    defaultFinancialAccountId = null,
    defaultCreditCardId = null,
  } = params;

  if (defaultFinancialAccountId && defaultCreditCardId) {
    throw new ImportBatchHttpError(
      400,
      'Escolha uma conta financeira padrão ou um cartão de crédito padrão, nunca ambos.',
    );
  }

  try {
    await assertLedgerDestinationsOwned(db, actorUserId, {
      financialAccountId: defaultFinancialAccountId,
      creditCardId: defaultCreditCardId,
    });
  } catch (error) {
    if (error instanceof LedgerHttpError) {
      throw new ImportBatchHttpError(error.statusCode, error.message);
    }
    throw error;
  }

  const [doc] = await db
    .select()
    .from(importedDocuments)
    .where(
      and(
        eq(importedDocuments.id, importedDocumentId),
        eq(importedDocuments.ownerUserId, actorUserId),
        isNull(importedDocuments.deletedAt),
      ),
    )
    .limit(1);

  if (!doc) {
    throw new ImportBatchHttpError(404, 'Documento não encontrado.');
  }

  const [existingBatch] = await db
    .select({ id: importBatches.id })
    .from(importBatches)
    .where(eq(importBatches.importedDocumentId, doc.id))
    .limit(1);

  if (existingBatch) {
    throw new ImportBatchHttpError(
      409,
      'Já existe um lote de importação criado para este documento.',
    );
  }

  const stored = await fileStorage.getObject(doc.storageKey);
  if (!stored) {
    throw new ImportBatchHttpError(404, 'Documento não encontrado no armazenamento.');
  }

  // Layer 1 duplicate detection: same SHA-256 uploaded previously by this user (including deleted PDFs).
  const [duplicateDoc] = await db
    .select({ id: importedDocuments.id })
    .from(importedDocuments)
    .where(
      and(
        eq(importedDocuments.ownerUserId, actorUserId),
        eq(importedDocuments.sha256Hash, doc.sha256Hash),
        ne(importedDocuments.id, doc.id),
      ),
    )
    .orderBy(desc(importedDocuments.createdAt))
    .limit(1);

  let batch: ImportBatchRecord;
  try {
    const [inserted] = await db
      .insert(importBatches)
      .values({
        ownerUserId: actorUserId,
        importedDocumentId: doc.id,
        status: 'processing',
        isDuplicateDocument: Boolean(duplicateDoc),
        duplicateOfDocumentId: duplicateDoc?.id ?? null,
        defaultFinancialAccountId,
        defaultCreditCardId,
      })
      .returning();

    if (!inserted) {
      throw new ImportBatchHttpError(500, 'Não foi possível criar o lote de importação.');
    }
    batch = inserted;
  } catch (error) {
    if (getPgErrorCode(error) === '23505') {
      throw new ImportBatchHttpError(
        409,
        'Já existe um lote de importação criado para este documento.',
      );
    }
    throw error;
  }

  let validated;
  try {
    const rawOutput = await documentExtractor.extract({
      buffer: stored.body,
      documentType: doc.documentType as ImportedDocumentType,
      filename: doc.originalFilename,
    });
    validated = validateExtractionOutput(rawOutput);
  } catch (error) {
    const cleanMessage =
      error instanceof DocumentExtractionError
        ? error.message
        : 'Não foi possível extrair os lançamentos deste PDF.';

    const [failedBatch] = await db
      .update(importBatches)
      .set({
        status: 'failed',
        errorMessage: cleanMessage,
        updatedAt: new Date(),
      })
      .where(eq(importBatches.id, batch.id))
      .returning();

    return {
      batch: toImportBatchSummaryDto(failedBatch ?? batch, doc, {
        totalItemsCount: 0,
        possibleDuplicatesCount: 0,
      }),
      items: [],
    };
  }

  // Layer 2 duplicate detection: exact amountCents + ±3 day window + account/card or similar description.
  let candidates: DuplicateCandidateTransactionDto[] = [];
  if (validated.items.length > 0) {
    const sortedDates = validated.items.map((item) => item.occurredOn).sort();
    const minDate = addDaysIso(sortedDates[0]!, -DUPLICATE_DATE_WINDOW_DAYS);
    const maxDate = addDaysIso(sortedDates[sortedDates.length - 1]!, DUPLICATE_DATE_WINDOW_DAYS);

    candidates = await findDuplicateTransactionCandidates(db, actorUserId, {
      minOccurredOn: minDate,
      maxOccurredOn: maxDate,
      amountCentsList: validated.items.map((item) => item.amountCents),
    });
  }

  const candidatesById = new Map(candidates.map((c) => [c.id, c]));

  const insertedItems: ImportBatchItemRecord[] =
    validated.items.length > 0
      ? await db
          .insert(importBatchItems)
          .values(
            validated.items.map((item, index) => {
              // Income items must never receive a creditCardId (PostgreSQL Core invariant).
              const itemDestination: DestinationRef = {
                financialAccountId: defaultFinancialAccountId,
                creditCardId: item.type === 'income' ? null : defaultCreditCardId,
              };
              const matchedCandidate = findBestDuplicateCandidate(
                item,
                candidates,
                itemDestination,
              );

              return {
                importBatchId: batch.id,
                ownerUserId: actorUserId,
                lineOrder: index + 1,
                type: item.type,
                description: item.description,
                amountCents: item.amountCents,
                occurredOn: item.occurredOn,
                financialAccountId: itemDestination.financialAccountId,
                creditCardId: itemDestination.creditCardId,
                possibleDuplicate: Boolean(matchedCandidate),
                candidateTransactionId: matchedCandidate?.id ?? null,
                action: 'import',
                linkedTransactionId: null,
              };
            }),
          )
          .returning()
      : [];

  const [readyBatch] = await db
    .update(importBatches)
    .set({
      status: 'ready_for_review',
      warnings: validated.warnings,
      updatedAt: new Date(),
    })
    .where(eq(importBatches.id, batch.id))
    .returning();

  const possibleDuplicatesCount = insertedItems.filter((item) => item.possibleDuplicate).length;

  return {
    batch: toImportBatchSummaryDto(readyBatch ?? batch, doc, {
      totalItemsCount: insertedItems.length,
      possibleDuplicatesCount,
    }),
    items: insertedItems
      .sort((a, b) => a.lineOrder - b.lineOrder)
      .map((item) => toImportBatchItemDto(item, candidatesById)),
  };
}

export async function listImportBatches(
  db: DatabaseClient['db'],
  actorUserId: string,
): Promise<ImportBatchSummaryDto[]> {
  const rows = await db
    .select({
      batch: importBatches,
      originalFilename: importedDocuments.originalFilename,
      documentType: importedDocuments.documentType,
      documentDeletedAt: importedDocuments.deletedAt,
      totalItemsCount: sql<string>`COUNT(${importBatchItems.id})`,
      possibleDuplicatesCount: sql<string>`COUNT(${importBatchItems.id}) FILTER (WHERE ${importBatchItems.possibleDuplicate} = true)`,
    })
    .from(importBatches)
    .innerJoin(importedDocuments, eq(importBatches.importedDocumentId, importedDocuments.id))
    .leftJoin(importBatchItems, eq(importBatchItems.importBatchId, importBatches.id))
    .where(eq(importBatches.ownerUserId, actorUserId))
    .groupBy(
      importBatches.id,
      importedDocuments.originalFilename,
      importedDocuments.documentType,
      importedDocuments.deletedAt,
    )
    .orderBy(desc(importBatches.createdAt));

  return rows.map((row) =>
    toImportBatchSummaryDto(
      row.batch,
      {
        originalFilename: row.originalFilename,
        documentType: row.documentType,
        deletedAt: row.documentDeletedAt,
      },
      {
        totalItemsCount: Number(row.totalItemsCount),
        possibleDuplicatesCount: Number(row.possibleDuplicatesCount),
      },
    ),
  );
}

export async function getImportBatchDetail(
  db: DatabaseClient['db'],
  actorUserId: string,
  batchId: string,
): Promise<ImportBatchDetailDto> {
  const [row] = await db
    .select({
      batch: importBatches,
      originalFilename: importedDocuments.originalFilename,
      documentType: importedDocuments.documentType,
      documentDeletedAt: importedDocuments.deletedAt,
    })
    .from(importBatches)
    .innerJoin(importedDocuments, eq(importBatches.importedDocumentId, importedDocuments.id))
    .where(and(eq(importBatches.id, batchId), eq(importBatches.ownerUserId, actorUserId)))
    .limit(1);

  if (!row) {
    throw new ImportBatchHttpError(404, 'Lote de importação não encontrado.');
  }

  const items = await db
    .select()
    .from(importBatchItems)
    .where(
      and(
        eq(importBatchItems.importBatchId, row.batch.id),
        eq(importBatchItems.ownerUserId, actorUserId),
      ),
    )
    .orderBy(asc(importBatchItems.lineOrder));

  const candidateIds = items
    .map((item) => item.candidateTransactionId)
    .filter((id): id is string => id !== null);

  const candidatesMap = await getTransactionsSummaryByIds(db, actorUserId, candidateIds);
  const possibleDuplicatesCount = items.filter((item) => item.possibleDuplicate).length;

  return {
    batch: toImportBatchSummaryDto(
      row.batch,
      {
        originalFilename: row.originalFilename,
        documentType: row.documentType,
        deletedAt: row.documentDeletedAt,
      },
      {
        totalItemsCount: items.length,
        possibleDuplicatesCount,
      },
    ),
    items: items.map((item) => toImportBatchItemDto(item, candidatesMap)),
  };
}

export interface UpdateImportBatchItemPatch {
  type?: ImportBatchItemType;
  description?: string;
  amountCents?: number;
  occurredOn?: string;
  financialAccountId?: string | null;
  creditCardId?: string | null;
  categoryId?: string | null;
  action?: ImportBatchItemAction;
  linkedTransactionId?: string | null;
}

export async function updateImportBatchItem(
  db: DatabaseClient['db'],
  actorUserId: string,
  batchId: string,
  itemId: string,
  patch: UpdateImportBatchItemPatch,
): Promise<ImportBatchItemDto> {
  const [batch] = await db
    .select()
    .from(importBatches)
    .where(and(eq(importBatches.id, batchId), eq(importBatches.ownerUserId, actorUserId)))
    .limit(1);

  if (!batch) {
    throw new ImportBatchHttpError(404, 'Lote de importação não encontrado.');
  }

  if (batch.status !== 'ready_for_review') {
    throw new ImportBatchHttpError(
      409,
      'Apenas itens de lotes em revisão podem ser editados.',
    );
  }

  const [existing] = await db
    .select()
    .from(importBatchItems)
    .where(
      and(
        eq(importBatchItems.id, itemId),
        eq(importBatchItems.importBatchId, batch.id),
        eq(importBatchItems.ownerUserId, actorUserId),
      ),
    )
    .limit(1);

  if (!existing) {
    throw new ImportBatchHttpError(404, 'Item do lote não encontrado.');
  }

  const nextType = (patch.type ?? existing.type) as ImportBatchItemType;
  const nextDescription =
    patch.description !== undefined
      ? sanitizeExtractedText(patch.description)
      : existing.description;

  if (!nextDescription) {
    throw new ImportBatchHttpError(400, 'Informe uma descrição válida para o lançamento.');
  }

  const nextAmountCents = patch.amountCents ?? Number(existing.amountCents);
  const nextOccurredOn = patch.occurredOn ?? existing.occurredOn;

  let nextFinancialAccountId =
    patch.financialAccountId !== undefined
      ? patch.financialAccountId
      : existing.financialAccountId;
  let nextCreditCardId =
    patch.creditCardId !== undefined ? patch.creditCardId : existing.creditCardId;

  // Switching destination cleanly clears the opposite destination if only one was explicitly sent.
  if (patch.financialAccountId && patch.creditCardId === undefined) {
    nextCreditCardId = null;
  } else if (patch.creditCardId && patch.financialAccountId === undefined) {
    nextFinancialAccountId = null;
  }

  if (nextFinancialAccountId && nextCreditCardId) {
    throw new ImportBatchHttpError(
      400,
      'Escolha uma conta financeira ou um cartão de crédito, nunca ambos.',
    );
  }

  if (nextType === 'income' && nextCreditCardId) {
    throw new ImportBatchHttpError(
      400,
      'Receitas devem ser vinculadas a uma conta financeira, não a um cartão de crédito.',
    );
  }

  const nextCategoryId =
    patch.categoryId !== undefined ? patch.categoryId : existing.categoryId;
  const nextAction = (patch.action ?? existing.action) as ImportBatchItemAction;

  // Re-evaluate Layer 2 duplicate heuristic whenever matching fields change.
  const matchingFieldsChanged =
    patch.type !== undefined ||
    patch.description !== undefined ||
    patch.amountCents !== undefined ||
    patch.occurredOn !== undefined ||
    patch.financialAccountId !== undefined ||
    patch.creditCardId !== undefined;

  let nextPossibleDuplicate = existing.possibleDuplicate;
  let nextCandidateTransactionId = existing.candidateTransactionId;

  if (matchingFieldsChanged) {
    const candidates = await findDuplicateTransactionCandidates(db, actorUserId, {
      minOccurredOn: addDaysIso(nextOccurredOn, -DUPLICATE_DATE_WINDOW_DAYS),
      maxOccurredOn: addDaysIso(nextOccurredOn, DUPLICATE_DATE_WINDOW_DAYS),
      amountCentsList: [nextAmountCents],
    });
    const matched = findBestDuplicateCandidate(
      {
        type: nextType,
        description: nextDescription,
        amountCents: nextAmountCents,
        occurredOn: nextOccurredOn,
      },
      candidates,
      resolveEffectiveDestination(
        { financialAccountId: nextFinancialAccountId, creditCardId: nextCreditCardId },
        {
          financialAccountId: batch.defaultFinancialAccountId,
          creditCardId: batch.defaultCreditCardId,
        },
      ),
    );
    nextPossibleDuplicate = Boolean(matched);
    nextCandidateTransactionId = matched?.id ?? null;
  }

  let nextLinkedTransactionId =
    patch.linkedTransactionId !== undefined
      ? patch.linkedTransactionId
      : existing.linkedTransactionId;

  if (nextAction === 'link') {
    if (!nextLinkedTransactionId && nextCandidateTransactionId) {
      nextLinkedTransactionId = nextCandidateTransactionId;
    }
    if (!nextLinkedTransactionId) {
      throw new ImportBatchHttpError(
        400,
        'Selecione uma transação existente para vincular este item.',
      );
    }
  } else if (patch.action !== undefined) {
    nextLinkedTransactionId = null;
  }

  try {
    await assertLedgerDestinationsOwned(db, actorUserId, {
      financialAccountId: nextFinancialAccountId,
      creditCardId: nextCreditCardId,
      categoryId: nextCategoryId,
    });

    if (nextAction === 'link' && nextLinkedTransactionId) {
      await assertOwnedTransactionForLinking(db, actorUserId, nextLinkedTransactionId);
    }
  } catch (error) {
    if (error instanceof LedgerHttpError) {
      throw new ImportBatchHttpError(error.statusCode, error.message);
    }
    throw error;
  }

  const [updated] = await db
    .update(importBatchItems)
    .set({
      type: nextType,
      description: nextDescription,
      amountCents: nextAmountCents,
      occurredOn: nextOccurredOn,
      financialAccountId: nextFinancialAccountId,
      creditCardId: nextCreditCardId,
      categoryId: nextCategoryId,
      possibleDuplicate: nextPossibleDuplicate,
      candidateTransactionId: nextCandidateTransactionId,
      action: nextAction,
      linkedTransactionId: nextLinkedTransactionId,
      updatedAt: new Date(),
    })
    .where(eq(importBatchItems.id, existing.id))
    .returning();

  const candidatesMap = updated?.candidateTransactionId
    ? await getTransactionsSummaryByIds(db, actorUserId, [updated.candidateTransactionId])
    : new Map<string, DuplicateCandidateTransactionDto>();

  return toImportBatchItemDto(updated!, candidatesMap);
}

export async function confirmImportBatch(
  db: DatabaseClient['db'],
  actorUserId: string,
  batchId: string,
  idempotencyKey: string,
): Promise<ConfirmImportBatchResponse> {
  try {
    return await db.transaction(async (tx) => {
      // Lock the batch row so concurrent confirm/cancel operations serialize atomically (SEC-07, DP-03).
      const lockedResult = await tx.execute<{ id: string }>(
        sql`SELECT id FROM import_batches WHERE id = ${batchId} AND owner_user_id = ${actorUserId} FOR UPDATE`,
      );

      if (lockedResult.rows.length === 0) {
        throw new ImportBatchHttpError(404, 'Lote de importação não encontrado.');
      }

      const [batchRow] = await tx
        .select({
          batch: importBatches,
          originalFilename: importedDocuments.originalFilename,
          documentType: importedDocuments.documentType,
          documentDeletedAt: importedDocuments.deletedAt,
        })
        .from(importBatches)
        .innerJoin(importedDocuments, eq(importBatches.importedDocumentId, importedDocuments.id))
        .where(and(eq(importBatches.id, batchId), eq(importBatches.ownerUserId, actorUserId)))
        .limit(1);

      if (!batchRow) {
        throw new ImportBatchHttpError(404, 'Lote de importação não encontrado.');
      }

      const batch = batchRow.batch;
      const items = await tx
        .select()
        .from(importBatchItems)
        .where(
          and(
            eq(importBatchItems.importBatchId, batch.id),
            eq(importBatchItems.ownerUserId, actorUserId),
          ),
        )
        .orderBy(asc(importBatchItems.lineOrder));

      const possibleDuplicatesCount = items.filter((item) => item.possibleDuplicate).length;
      const docInfo: DocumentHeaderInfo = {
        originalFilename: batchRow.originalFilename,
        documentType: batchRow.documentType,
        deletedAt: batchRow.documentDeletedAt,
      };

      if (batch.status === 'confirmed') {
        if (batch.idempotencyKey === idempotencyKey) {
          return {
            batch: toImportBatchSummaryDto(batch, docInfo, {
              totalItemsCount: items.length,
              possibleDuplicatesCount,
            }),
            importedCount: items.filter((i) => i.action === 'import').length,
            linkedCount: items.filter((i) => i.action === 'link').length,
            ignoredCount: items.filter((i) => i.action === 'ignore').length,
            alreadyConfirmed: true,
          };
        }
        throw new ImportBatchHttpError(409, 'Este lote de importação já foi confirmado.');
      }

      if (batch.status !== 'ready_for_review') {
        throw new ImportBatchHttpError(
          409,
          'Apenas lotes em revisão podem ser confirmados.',
        );
      }

      if (docInfo.deletedAt !== null) {
        throw new ImportBatchHttpError(
          409,
          'O documento PDF deste lote foi excluído. Cancele o lote ou envie o arquivo novamente.',
        );
      }

      const batchDefaults: DestinationRef = {
        financialAccountId: batch.defaultFinancialAccountId,
        creditCardId: batch.defaultCreditCardId,
      };

      let importedCount = 0;
      let linkedCount = 0;
      let ignoredCount = 0;
      const affectedStatementIds: string[] = [];

      for (const item of items) {
        if (item.action === 'ignore') {
          ignoredCount += 1;
          continue;
        }

        if (item.action === 'link') {
          const targetTxId = item.linkedTransactionId ?? item.candidateTransactionId;
          if (!targetTxId) {
            throw new ImportBatchHttpError(
              400,
              `O item "${item.description}" está marcado como Vincular, mas não possui transação de destino selecionada.`,
            );
          }

          const { previousImportedDocumentId } = await linkDocumentToTransactionInTx(
            tx,
            actorUserId,
            targetTxId,
            batch.importedDocumentId,
          );
          await recordAuditEntry(tx, {
            entityType: 'transaction',
            entityId: targetTxId,
            transactionId: targetTxId,
            actorUserId,
            action: 'imported_transaction_updated',
            changes: {
              ownerPrivate: {
                importedDocumentId: {
                  before: previousImportedDocumentId,
                  after: batch.importedDocumentId,
                },
              },
            },
          });
          linkedCount += 1;
          continue;
        }

        const effectiveDest = resolveEffectiveDestination(
          {
            financialAccountId: item.financialAccountId,
            creditCardId: item.creditCardId,
          },
          batchDefaults,
        );

        if (!effectiveDest.financialAccountId && !effectiveDest.creditCardId) {
          throw new ImportBatchHttpError(
            400,
            `Selecione uma conta financeira ou cartão de crédito para o item "${item.description}" antes de confirmar.`,
          );
        }

        const createdTx = await createImportedTransactionInTx(tx, actorUserId, {
          type: item.type as ImportBatchItemType,
          description: item.description,
          amountCents: Number(item.amountCents),
          occurredOn: item.occurredOn,
          financialAccountId: effectiveDest.financialAccountId,
          creditCardId: effectiveDest.creditCardId,
          categoryId: item.categoryId,
          importedDocumentId: batch.importedDocumentId,
        });

        await tx
          .update(importBatchItems)
          .set({
            createdTransactionId: createdTx.id,
            updatedAt: new Date(),
          })
          .where(eq(importBatchItems.id, item.id));

        await recordAuditEntry(tx, {
          entityType: 'transaction',
          entityId: createdTx.id,
          transactionId: createdTx.id,
          actorUserId,
          action: 'imported_transaction_created',
          changes: {
            totalAmountCents: { before: 0, after: Number(item.amountCents) },
            ownerPrivate: {
              importedDocumentId: { before: null, after: batch.importedDocumentId },
              financialAccountId: { before: null, after: effectiveDest.financialAccountId },
              statementId: { before: null, after: createdTx.statementId },
              categoryId: { before: null, after: item.categoryId },
            },
          },
        });

        if (createdTx.statementId) {
          affectedStatementIds.push(createdTx.statementId);
        }
        importedCount += 1;
      }

      if (affectedStatementIds.length > 0) {
        await reconcileStatementsStatuses(tx, affectedStatementIds, actorUserId);
      }

      const now = new Date();
      const [confirmedBatch] = await tx
        .update(importBatches)
        .set({
          status: 'confirmed',
          idempotencyKey,
          confirmedAt: now,
          updatedAt: now,
        })
        .where(eq(importBatches.id, batch.id))
        .returning();

      return {
        batch: toImportBatchSummaryDto(confirmedBatch ?? batch, docInfo, {
          totalItemsCount: items.length,
          possibleDuplicatesCount,
        }),
        importedCount,
        linkedCount,
        ignoredCount,
        alreadyConfirmed: false,
      };
    });
  } catch (error) {
    if (error instanceof ImportBatchHttpError) {
      throw error;
    }
    if (error instanceof LedgerHttpError) {
      throw new ImportBatchHttpError(error.statusCode, error.message);
    }
    if (getPgErrorCode(error) === '23505') {
      throw new ImportBatchHttpError(
        409,
        'Esta chave de idempotência já foi utilizada em outro lote de importação.',
      );
    }
    throw error;
  }
}

async function cancelBatchAtomically(params: {
  db: DatabaseClient['db'];
  fileStorage: FileStoragePort;
  batchId: string;
  actorUserId?: string;
  now: Date;
}): Promise<{
  summary: ImportBatchSummaryDto | null;
  cancelled: boolean;
  deletedObject: boolean;
}> {
  const { db, fileStorage, batchId, actorUserId, now } = params;

  return db.transaction(async (tx) => {
    const locked = actorUserId
      ? await tx.execute<{ id: string }>(
          sql`SELECT id FROM import_batches WHERE id = ${batchId} AND owner_user_id = ${actorUserId} FOR UPDATE`,
        )
      : await tx.execute<{ id: string }>(
          sql`SELECT id FROM import_batches WHERE id = ${batchId} FOR UPDATE`,
        );

    if (locked.rows.length === 0) {
      if (actorUserId) {
        throw new ImportBatchHttpError(404, 'Lote de importação não encontrado.');
      }
      return { summary: null, cancelled: false, deletedObject: false };
    }

    const [row] = await tx
      .select({
        batch: importBatches,
        doc: importedDocuments,
      })
      .from(importBatches)
      .innerJoin(importedDocuments, eq(importBatches.importedDocumentId, importedDocuments.id))
      .where(eq(importBatches.id, batchId))
      .limit(1);

    if (!row) {
      if (actorUserId) {
        throw new ImportBatchHttpError(404, 'Lote de importação não encontrado.');
      }
      return { summary: null, cancelled: false, deletedObject: false };
    }

    if (row.batch.status === 'confirmed') {
      if (actorUserId) {
        throw new ImportBatchHttpError(409, 'Não é possível cancelar um lote já confirmado.');
      }
      return { summary: null, cancelled: false, deletedObject: false };
    }

    const itemCountsRows = await tx
      .select({
        totalItemsCount: sql<string>`COUNT(*)`,
        possibleDuplicatesCount: sql<string>`COUNT(*) FILTER (WHERE ${importBatchItems.possibleDuplicate} = true)`,
      })
      .from(importBatchItems)
      .where(eq(importBatchItems.importBatchId, row.batch.id));

    const counts: BatchItemCounts = {
      totalItemsCount: Number(itemCountsRows[0]?.totalItemsCount ?? 0),
      possibleDuplicatesCount: Number(itemCountsRows[0]?.possibleDuplicatesCount ?? 0),
    };

    if (row.batch.status === 'cancelled') {
      return {
        summary: toImportBatchSummaryDto(row.batch, row.doc, counts),
        cancelled: false,
        deletedObject: false,
      };
    }

    // Hold the row lock across physical S3/MinIO deletion so a concurrent confirmation cannot race (DP-03).
    let deletedObject = false;
    if (!row.doc.deletedAt) {
      await fileStorage.deleteObject(row.doc.storageKey);
      deletedObject = true;

      await tx
        .update(importedDocuments)
        .set({ deletedAt: now })
        .where(and(eq(importedDocuments.id, row.doc.id), isNull(importedDocuments.deletedAt)));
    }

    const [cancelledBatch] = await tx
      .update(importBatches)
      .set({
        status: 'cancelled',
        cancelledAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(importBatches.id, row.batch.id),
          inArray(importBatches.status, [...CANCELLABLE_BATCH_STATUSES]),
        ),
      )
      .returning();

    return {
      summary: toImportBatchSummaryDto(
        cancelledBatch ?? row.batch,
        {
          originalFilename: row.doc.originalFilename,
          documentType: row.doc.documentType,
          deletedAt: row.doc.deletedAt ?? now,
        },
        counts,
      ),
      cancelled: Boolean(cancelledBatch),
      deletedObject,
    };
  });
}

export async function cancelImportBatch(params: {
  db: DatabaseClient['db'];
  fileStorage: FileStoragePort;
  actorUserId: string;
  batchId: string;
}): Promise<ImportBatchSummaryDto> {
  const result = await cancelBatchAtomically({
    db: params.db,
    fileStorage: params.fileStorage,
    batchId: params.batchId,
    actorUserId: params.actorUserId,
    now: new Date(),
  });

  if (!result.summary) {
    throw new ImportBatchHttpError(404, 'Lote de importação não encontrado.');
  }
  return result.summary;
}

/**
 * Policy DP-03: removes PDF binaries from S3/MinIO and cancels unconfirmed Import Batches
 * abandoned for longer than `retentionDays` (default 7 days).
 */
export async function cleanupAbandonedImportBatches(params: {
  db: DatabaseClient['db'];
  fileStorage: FileStoragePort;
  now?: Date;
  retentionDays?: number;
}): Promise<{ cleanedBatchesCount: number; deletedObjectsCount: number }> {
  const now = params.now ?? new Date();
  const retentionDays = params.retentionDays ?? ABANDONED_BATCH_RETENTION_DAYS;
  const cutoff = new Date(now.getTime() - retentionDays * 86_400_000);

  const abandonedRows = await params.db
    .select({ batchId: importBatches.id })
    .from(importBatches)
    .where(
      and(
        inArray(importBatches.status, [...CANCELLABLE_BATCH_STATUSES]),
        lt(importBatches.createdAt, cutoff),
      ),
    );

  let cleanedBatchesCount = 0;
  let deletedObjectsCount = 0;

  for (const row of abandonedRows) {
    try {
      const result = await cancelBatchAtomically({
        db: params.db,
        fileStorage: params.fileStorage,
        batchId: row.batchId,
        now,
      });
      if (result.cancelled) cleanedBatchesCount += 1;
      if (result.deletedObject) deletedObjectsCount += 1;
    } catch {
      // Continue cleaning remaining abandoned batches if one storage operation fails transiently.
    }
  }

  return { cleanedBatchesCount, deletedObjectsCount };
}
