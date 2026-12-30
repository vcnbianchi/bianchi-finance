import {
  DEFAULT_CURRENCY_CODE,
  DEFAULT_TIMEZONE,
  type BankCode,
  type ConfirmImportBatchResponse,
  type DuplicateCandidateTransactionDto,
  type ImportBatchDetailDto,
  type ImportBatchItemAction,
  type ImportBatchItemDto,
  type ImportBatchItemType,
  type ImportBatchSummaryDto,
} from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import { ConflictError, NotFoundError, ValidationError } from '../../../../shared/domain/errors/domainError.js';
import type { AccountPort } from '../../../accounts/index.js';
import type { AuditLogPort } from '../../../audit/index.js';
import type { CardPort } from '../../../cards/index.js';
import type { CategoryPort } from '../../../categories/index.js';
import type { ImportedDocumentHeader, ImportedDocumentPort } from '../../../imported-documents/index.js';
import type { StatementPort } from '../../../statements/index.js';
import type { TransactionPort } from '../../../transactions/index.js';
import { ABANDONED_BATCH_RETENTION_DAYS, ImportBatch } from '../../domain/entities/importBatch.js';
import { ImportBatchItem } from '../../domain/entities/importBatchItem.js';
import type { ImportBatchItemRepository } from '../../domain/repositories/importBatchItemRepository.js';
import type { ImportBatchRepository } from '../../domain/repositories/importBatchRepository.js';
import {
  DUPLICATE_DATE_WINDOW_DAYS,
  addDaysIso,
  findBestDuplicateCandidate,
  resolveEffectiveDestination,
  type DestinationRef,
} from '../../domain/services/duplicateMatcher.js';
import {
  DocumentExtractionError,
  sanitizeExtractedText,
  validateExtractionOutput,
} from '../../domain/services/extractorValidation.js';
import type { DocumentExtractorPort } from '../ports/documentExtractorPort.js';
import type {
  PdfExtractionJobContext,
  PdfExtractionJobPayload,
  PdfExtractionQueuePort,
} from '../ports/pdfExtractionQueuePort.js';

interface BatchItemCounts {
  totalItemsCount: number;
  possibleDuplicatesCount: number;
}

function toImportBatchSummaryDto(
  batch: ImportBatch,
  doc: Pick<ImportedDocumentHeader, 'originalFilename' | 'documentType' | 'deletedAt'>,
  counts: BatchItemCounts,
): ImportBatchSummaryDto {
  return {
    id: batch.id,
    importedDocumentId: batch.importedDocumentId,
    documentFilename: doc.originalFilename,
    documentType: doc.documentType,
    documentDeletedAt: doc.deletedAt ? doc.deletedAt.toISOString() : null,
    status: batch.status,
    isDuplicateDocument: batch.isDuplicateDocument,
    duplicateOfDocumentId: batch.duplicateOfDocumentId,
    defaultFinancialAccountId: batch.defaultFinancialAccountId,
    defaultCreditCardId: batch.defaultCreditCardId,
    errorMessage: batch.errorMessage,
    warnings: batch.warnings,
    totalItemsCount: counts.totalItemsCount,
    possibleDuplicatesCount: counts.possibleDuplicatesCount,
    confirmedAt: batch.confirmedAt ? batch.confirmedAt.toISOString() : null,
    cancelledAt: batch.cancelledAt ? batch.cancelledAt.toISOString() : null,
    createdAt: batch.createdAt.toISOString(),
    updatedAt: batch.updatedAt.toISOString(),
  };
}

function toImportBatchItemDto(
  item: ImportBatchItem,
  candidatesMap: Map<string, DuplicateCandidateTransactionDto>,
): ImportBatchItemDto {
  return {
    id: item.id,
    importBatchId: item.importBatchId,
    lineOrder: item.lineOrder,
    type: item.type,
    description: item.description,
    amountCents: item.amountCents,
    currencyCode: item.currencyCode,
    occurredOn: item.occurredOn,
    financialAccountId: item.financialAccountId,
    creditCardId: item.creditCardId,
    categoryId: item.categoryId,
    possibleDuplicate: item.possibleDuplicate,
    candidateTransactionId: item.candidateTransactionId,
    candidateTransaction: item.candidateTransactionId ? (candidatesMap.get(item.candidateTransactionId) ?? null) : null,
    action: item.action,
    linkedTransactionId: item.linkedTransactionId,
    createdTransactionId: item.createdTransactionId,
  };
}

export interface CreateImportBatchInput {
  ownerUserId: string;
  importedDocumentId: string;
  defaultFinancialAccountId?: string | null;
  defaultCreditCardId?: string | null;
  referenceTimeZone?: string;
  defaultCurrencyCode?: string;
}

export class CreateImportBatchUseCase {
  constructor(
    private readonly importedDocumentPort: ImportedDocumentPort,
    private readonly batchRepository: ImportBatchRepository,
    private readonly accountPort: AccountPort,
    private readonly cardPort: CardPort,
    private readonly pdfExtractionQueue: PdfExtractionQueuePort,
    private readonly clock: Clock,
  ) {}

  public async execute(input: CreateImportBatchInput): Promise<ImportBatchDetailDto> {
    const defaultFinancialAccountId = input.defaultFinancialAccountId ?? null;
    const defaultCreditCardId = input.defaultCreditCardId ?? null;

    if (defaultFinancialAccountId && defaultCreditCardId) {
      throw new ValidationError(
        'Escolha uma conta financeira padrão ou um cartão de crédito padrão, nunca ambos.',
        'AMBIGUOUS_DEFAULT_DESTINATION',
      );
    }

    if (defaultFinancialAccountId) {
      await this.accountPort.assertOwned(defaultFinancialAccountId, input.ownerUserId);
    }
    if (defaultCreditCardId) {
      await this.cardPort.assertOwned(defaultCreditCardId, input.ownerUserId);
    }

    const existingBatch = await this.batchRepository.findByDocumentId(input.importedDocumentId);
    if (existingBatch) {
      throw new ConflictError(
        'Já existe um lote de importação criado para este documento.',
        'IMPORT_BATCH_ALREADY_EXISTS',
      );
    }

    const doc = await this.importedDocumentPort.findActiveHeaderForExtraction(
      input.importedDocumentId,
      input.ownerUserId,
    );

    const duplicateDocumentId = await this.importedDocumentPort.findDuplicateDocumentId(
      input.ownerUserId,
      doc.sha256Hash,
      doc.id,
    );

    const now = this.clock.now();
    const batch = await this.batchRepository.create(
      ImportBatch.create({
        ownerUserId: input.ownerUserId,
        importedDocumentId: doc.id,
        isDuplicateDocument: Boolean(duplicateDocumentId),
        duplicateOfDocumentId: duplicateDocumentId,
        defaultFinancialAccountId,
        defaultCreditCardId,
        now,
      }),
    );

    try {
      await this.pdfExtractionQueue.enqueue({
        batchId: batch.id,
        ownerUserId: input.ownerUserId,
        importedDocumentId: doc.id,
        referenceTimeZone: input.referenceTimeZone ?? DEFAULT_TIMEZONE,
        defaultCurrencyCode: input.defaultCurrencyCode ?? DEFAULT_CURRENCY_CODE,
      });
    } catch (error) {
      await this.batchRepository
        .markFailed(
          batch.id,
          'Não foi possível enfileirar a extração do PDF no momento. Cancele o lote e tente novamente.',
          this.clock.now(),
        )
        .catch(() => undefined);
      throw error;
    }

    return {
      batch: toImportBatchSummaryDto(batch, doc, {
        totalItemsCount: 0,
        possibleDuplicatesCount: 0,
      }),
      items: [],
    };
  }
}

export class ProcessImportBatchExtractionUseCase {
  constructor(
    private readonly importedDocumentPort: ImportedDocumentPort,
    private readonly batchRepository: ImportBatchRepository,
    private readonly itemRepository: ImportBatchItemRepository,
    private readonly accountPort: AccountPort,
    private readonly cardPort: CardPort,
    private readonly transactionPort: TransactionPort,
    private readonly documentExtractor: DocumentExtractorPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  private async markFailedIfProcessing(batchId: string, ownerUserId: string, message: string): Promise<void> {
    await this.unitOfWork.runInTransaction(async () => {
      const locked = await this.batchRepository.findByIdForUpdate(batchId, ownerUserId);
      if (!locked || locked.status !== 'processing') {
        return;
      }
      await this.batchRepository.markFailed(locked.id, message, this.clock.now());
    });
  }

  public async execute(
    payload: PdfExtractionJobPayload,
    context: PdfExtractionJobContext = { attemptNumber: 1, maxAttempts: 1 },
  ): Promise<void> {
    await this.unitOfWork.runAsUser(payload.ownerUserId, () => this.executeForOwner(payload, context));
  }

  private async executeForOwner(payload: PdfExtractionJobPayload, context: PdfExtractionJobContext): Promise<void> {
    const batch = await this.batchRepository.findByIdAndOwner(payload.batchId, payload.ownerUserId);
    if (!batch || batch.status !== 'processing') {
      return;
    }

    let sourceBank: BankCode | null = null;
    let itemCurrencyCode = payload.defaultCurrencyCode || DEFAULT_CURRENCY_CODE;

    if (batch.defaultFinancialAccountId) {
      try {
        const account = await this.accountPort.assertOwned(batch.defaultFinancialAccountId, payload.ownerUserId);
        sourceBank = account.bankCode;
        itemCurrencyCode = account.currencyCode;
      } catch {
        // Account may have been deleted/removed after queuing; fallback gracefully.
      }
    } else if (batch.defaultCreditCardId) {
      try {
        const card = await this.cardPort.assertOwned(batch.defaultCreditCardId, payload.ownerUserId);
        itemCurrencyCode = card.currencyCode;
      } catch {
        // Card may have been removed after queuing; fallback gracefully.
      }
    }

    let doc;
    try {
      doc = await this.importedDocumentPort.findActiveForExtraction(payload.importedDocumentId, payload.ownerUserId);
    } catch (error) {
      if (error instanceof NotFoundError) {
        await this.markFailedIfProcessing(
          batch.id,
          payload.ownerUserId,
          'O documento PDF não está mais disponível para extração.',
        );
        return;
      }
      if (context.attemptNumber >= context.maxAttempts) {
        await this.markFailedIfProcessing(
          batch.id,
          payload.ownerUserId,
          'Não foi possível baixar o documento PDF para extração. Tente enviar novamente.',
        );
        return;
      }
      throw error;
    }

    let validated;
    try {
      const rawOutput = await this.documentExtractor.extract({
        buffer: doc.buffer,
        documentType: doc.documentType,
        filename: doc.originalFilename,
        referenceTimeZone: payload.referenceTimeZone,
        sourceBank,
      });
      validated = validateExtractionOutput(rawOutput);
    } catch (error) {
      if (error instanceof DocumentExtractionError) {
        await this.markFailedIfProcessing(batch.id, payload.ownerUserId, error.message);
        return;
      }
      if (context.attemptNumber >= context.maxAttempts) {
        await this.markFailedIfProcessing(
          batch.id,
          payload.ownerUserId,
          'Não foi possível extrair os lançamentos deste PDF.',
        );
        return;
      }
      throw error;
    }

    let candidates: DuplicateCandidateTransactionDto[] = [];
    let exactByNaturalKey = new Map<string, DuplicateCandidateTransactionDto>();
    if (validated.items.length > 0) {
      const sortedDates = validated.items.map((item) => item.occurredOn).sort();
      const minDate = addDaysIso(sortedDates[0]!, -DUPLICATE_DATE_WINDOW_DAYS);
      const maxDate = addDaysIso(sortedDates[sortedDates.length - 1]!, DUPLICATE_DATE_WINDOW_DAYS);
      const naturalKeys = validated.items
        .map((item) => item.importNaturalKey)
        .filter((key): key is string => Boolean(key));

      [candidates, exactByNaturalKey] = await Promise.all([
        this.transactionPort.findDuplicateCandidates(payload.ownerUserId, {
          minOccurredOn: minDate,
          maxOccurredOn: maxDate,
          amountCentsList: validated.items.map((item) => item.amountCents),
        }),
        naturalKeys.length > 0
          ? this.transactionPort.findByImportNaturalKeys(payload.ownerUserId, naturalKeys)
          : Promise.resolve(new Map<string, DuplicateCandidateTransactionDto>()),
      ]);
    }

    const itemNow = this.clock.now();
    const itemEntities = validated.items.map((item, index) => {
      // Income items must never receive a creditCardId (PostgreSQL Core invariant).
      const itemDestination: DestinationRef = {
        financialAccountId: batch.defaultFinancialAccountId,
        creditCardId: item.type === 'income' ? null : batch.defaultCreditCardId,
      };
      const exactNaturalMatch = item.importNaturalKey ? (exactByNaturalKey.get(item.importNaturalKey) ?? null) : null;
      const matchedCandidate = exactNaturalMatch ?? findBestDuplicateCandidate(item, candidates, itemDestination);

      return ImportBatchItem.create({
        importBatchId: batch.id,
        ownerUserId: payload.ownerUserId,
        lineOrder: index + 1,
        type: item.type,
        description: item.description,
        amountCents: item.amountCents,
        currencyCode: itemCurrencyCode,
        occurredOn: item.occurredOn,
        financialAccountId: itemDestination.financialAccountId,
        creditCardId: itemDestination.creditCardId,
        possibleDuplicate: Boolean(matchedCandidate),
        candidateTransactionId: matchedCandidate?.id ?? null,
        importNaturalKey: item.importNaturalKey ?? null,
        action: exactNaturalMatch ? 'ignore' : 'import',
        now: itemNow,
      });
    });

    await this.unitOfWork.runInTransaction(async () => {
      const locked = await this.batchRepository.findByIdForUpdate(batch.id, payload.ownerUserId);
      if (!locked || locked.status !== 'processing') {
        return;
      }

      await this.itemRepository.createMany(itemEntities);
      await this.batchRepository.markReadyForReview(locked.id, validated.warnings, this.clock.now());
    });
  }
}

export class ListImportBatchesUseCase {
  constructor(
    private readonly batchRepository: ImportBatchRepository,
    private readonly importedDocumentPort: ImportedDocumentPort,
  ) {}

  public async execute(ownerUserId: string): Promise<ImportBatchSummaryDto[]> {
    const rows = await this.batchRepository.listSummariesByOwner(ownerUserId);
    if (rows.length === 0) return [];

    const headersById = await this.importedDocumentPort.getHeadersByIds(
      rows.map((row) => row.batch.importedDocumentId),
    );

    const summaries: ImportBatchSummaryDto[] = [];
    for (const row of rows) {
      const docHeader = headersById.get(row.batch.importedDocumentId);
      if (!docHeader) continue;
      summaries.push(
        toImportBatchSummaryDto(row.batch, docHeader, {
          totalItemsCount: row.totalItemsCount,
          possibleDuplicatesCount: row.possibleDuplicatesCount,
        }),
      );
    }
    return summaries;
  }
}

export class GetImportBatchDetailUseCase {
  constructor(
    private readonly batchRepository: ImportBatchRepository,
    private readonly itemRepository: ImportBatchItemRepository,
    private readonly importedDocumentPort: ImportedDocumentPort,
    private readonly transactionPort: TransactionPort,
  ) {}

  public async execute(ownerUserId: string, batchId: string): Promise<ImportBatchDetailDto> {
    const batch = await this.batchRepository.findByIdAndOwner(batchId, ownerUserId);
    if (!batch) {
      throw new NotFoundError('Lote de importação não encontrado.', 'IMPORT_BATCH_NOT_FOUND');
    }

    const docHeader = await this.importedDocumentPort.getHeaderById(batch.importedDocumentId);
    if (!docHeader) {
      throw new NotFoundError('Lote de importação não encontrado.', 'IMPORT_BATCH_NOT_FOUND');
    }

    const items = await this.itemRepository.findByBatchAndOwner(batch.id, ownerUserId);
    const candidateIds = items.map((item) => item.candidateTransactionId).filter((id): id is string => id !== null);

    const candidatesMap = await this.transactionPort.getSummariesByIds(ownerUserId, candidateIds);
    const possibleDuplicatesCount = items.filter((item) => item.possibleDuplicate).length;

    return {
      batch: toImportBatchSummaryDto(batch, docHeader, {
        totalItemsCount: items.length,
        possibleDuplicatesCount,
      }),
      items: items.map((item) => toImportBatchItemDto(item, candidatesMap)),
    };
  }
}

export interface UpdateImportBatchItemInput {
  ownerUserId: string;
  batchId: string;
  itemId: string;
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

export class UpdateImportBatchItemUseCase {
  constructor(
    private readonly batchRepository: ImportBatchRepository,
    private readonly itemRepository: ImportBatchItemRepository,
    private readonly accountPort: AccountPort,
    private readonly cardPort: CardPort,
    private readonly categoryPort: CategoryPort,
    private readonly transactionPort: TransactionPort,
    private readonly clock: Clock,
  ) {}

  public async execute(input: UpdateImportBatchItemInput): Promise<ImportBatchItemDto> {
    const batch = await this.batchRepository.findByIdAndOwner(input.batchId, input.ownerUserId);
    if (!batch) {
      throw new NotFoundError('Lote de importação não encontrado.', 'IMPORT_BATCH_NOT_FOUND');
    }

    if (!batch.isReadyForReview()) {
      throw new ConflictError('Apenas itens de lotes em revisão podem ser editados.', 'IMPORT_BATCH_NOT_IN_REVIEW');
    }

    const existing = await this.itemRepository.findByIdAndBatchAndOwner(input.itemId, batch.id, input.ownerUserId);
    if (!existing) {
      throw new NotFoundError('Item do lote não encontrado.', 'IMPORT_BATCH_ITEM_NOT_FOUND');
    }

    const nextType = input.type ?? existing.type;
    const nextDescription =
      input.description !== undefined ? sanitizeExtractedText(input.description) : existing.description;

    if (!nextDescription) {
      throw new ValidationError('Informe uma descrição válida para o lançamento.', 'INVALID_ITEM_DESCRIPTION');
    }

    const nextAmountCents = input.amountCents ?? existing.amountCents;
    const nextOccurredOn = input.occurredOn ?? existing.occurredOn;

    let nextFinancialAccountId =
      input.financialAccountId !== undefined ? input.financialAccountId : existing.financialAccountId;
    let nextCreditCardId = input.creditCardId !== undefined ? input.creditCardId : existing.creditCardId;

    if (input.financialAccountId && input.creditCardId === undefined) {
      nextCreditCardId = null;
    } else if (input.creditCardId && input.financialAccountId === undefined) {
      nextFinancialAccountId = null;
    }

    if (nextFinancialAccountId && nextCreditCardId) {
      throw new ValidationError(
        'Escolha uma conta financeira ou um cartão de crédito, nunca ambos.',
        'AMBIGUOUS_ITEM_DESTINATION',
      );
    }

    if (nextType === 'income' && nextCreditCardId) {
      throw new ValidationError(
        'Receitas devem ser vinculadas a uma conta financeira, não a um cartão de crédito.',
        'INCOME_CANNOT_USE_CREDIT_CARD',
      );
    }

    const nextCategoryId = input.categoryId !== undefined ? input.categoryId : existing.categoryId;
    const nextAction = input.action ?? existing.action;

    const matchingFieldsChanged =
      input.type !== undefined ||
      input.description !== undefined ||
      input.amountCents !== undefined ||
      input.occurredOn !== undefined ||
      input.financialAccountId !== undefined ||
      input.creditCardId !== undefined;

    let nextPossibleDuplicate = existing.possibleDuplicate;
    let nextCandidateTransactionId = existing.candidateTransactionId;

    if (matchingFieldsChanged) {
      const exactNaturalMatch = existing.importNaturalKey
        ? ((await this.transactionPort.findByImportNaturalKeys(input.ownerUserId, [existing.importNaturalKey])).get(
            existing.importNaturalKey,
          ) ?? null)
        : null;

      if (exactNaturalMatch) {
        nextPossibleDuplicate = true;
        nextCandidateTransactionId = exactNaturalMatch.id;
      } else {
        const candidates = await this.transactionPort.findDuplicateCandidates(input.ownerUserId, {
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
    }

    let nextLinkedTransactionId =
      input.linkedTransactionId !== undefined ? input.linkedTransactionId : existing.linkedTransactionId;

    if (nextAction === 'link') {
      if (!nextLinkedTransactionId && nextCandidateTransactionId) {
        nextLinkedTransactionId = nextCandidateTransactionId;
      }
      if (!nextLinkedTransactionId) {
        throw new ValidationError(
          'Selecione uma transação existente para vincular este item.',
          'MISSING_LINK_TRANSACTION',
        );
      }
    } else if (input.action !== undefined) {
      nextLinkedTransactionId = null;
    }

    if (nextFinancialAccountId) {
      await this.accountPort.assertOwned(nextFinancialAccountId, input.ownerUserId);
    }
    if (nextCreditCardId) {
      await this.cardPort.assertOwned(nextCreditCardId, input.ownerUserId);
    }
    if (nextCategoryId) {
      await this.categoryPort.assertOwned(nextCategoryId, input.ownerUserId);
    }

    if (nextAction === 'link' && nextLinkedTransactionId) {
      await this.transactionPort.assertOwnedForLinking(input.ownerUserId, nextLinkedTransactionId);
    }

    const updated = await this.itemRepository.updateFields(existing.id, {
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
      updatedAt: this.clock.now(),
    });

    const candidatesMap = updated.candidateTransactionId
      ? await this.transactionPort.getSummariesByIds(input.ownerUserId, [updated.candidateTransactionId])
      : new Map<string, DuplicateCandidateTransactionDto>();

    return toImportBatchItemDto(updated, candidatesMap);
  }
}

export class ConfirmImportBatchUseCase {
  constructor(
    private readonly batchRepository: ImportBatchRepository,
    private readonly itemRepository: ImportBatchItemRepository,
    private readonly importedDocumentPort: ImportedDocumentPort,
    private readonly transactionPort: TransactionPort,
    private readonly statementPort: StatementPort,
    private readonly auditLogPort: AuditLogPort,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public async execute(
    ownerUserId: string,
    batchId: string,
    idempotencyKey: string,
  ): Promise<ConfirmImportBatchResponse> {
    return this.unitOfWork.runInTransaction(async () => {
      const batch = await this.batchRepository.findByIdForUpdate(batchId, ownerUserId);
      if (!batch) {
        throw new NotFoundError('Lote de importação não encontrado.', 'IMPORT_BATCH_NOT_FOUND');
      }

      const docInfo = await this.importedDocumentPort.getHeaderById(batch.importedDocumentId);
      if (!docInfo) {
        throw new NotFoundError('Lote de importação não encontrado.', 'IMPORT_BATCH_NOT_FOUND');
      }

      const items = await this.itemRepository.findByBatchAndOwner(batch.id, ownerUserId);
      const possibleDuplicatesCount = items.filter((item) => item.possibleDuplicate).length;

      if (batch.isConfirmed()) {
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
        throw new ConflictError('Este lote de importação já foi confirmado.', 'IMPORT_BATCH_ALREADY_CONFIRMED');
      }

      if (!batch.isReadyForReview()) {
        throw new ConflictError('Apenas lotes em revisão podem ser confirmados.', 'IMPORT_BATCH_NOT_IN_REVIEW');
      }

      if (docInfo.deletedAt !== null) {
        throw new ConflictError(
          'O documento PDF deste lote foi excluído. Cancele o lote ou envie o arquivo novamente.',
          'IMPORT_BATCH_DOCUMENT_DELETED',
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
            throw new ValidationError(
              `O item "${item.description}" está marcado como Vincular, mas não possui transação de destino selecionada.`,
              'MISSING_LINK_TRANSACTION',
            );
          }

          const { previousImportedDocumentId } = await this.transactionPort.linkDocumentToTransaction(
            ownerUserId,
            targetTxId,
            batch.importedDocumentId,
            item.importNaturalKey,
          );
          await this.auditLogPort.record({
            entityType: 'transaction',
            entityId: targetTxId,
            transactionId: targetTxId,
            actorUserId: ownerUserId,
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
          throw new ValidationError(
            `Selecione uma conta financeira ou cartão de crédito para o item "${item.description}" antes de confirmar.`,
            'MISSING_ITEM_DESTINATION',
          );
        }

        const createdTx = await this.transactionPort.createImportedTransaction(ownerUserId, {
          type: item.type,
          description: item.description,
          amountCents: item.amountCents,
          occurredOn: item.occurredOn,
          financialAccountId: effectiveDest.financialAccountId,
          creditCardId: effectiveDest.creditCardId,
          categoryId: item.categoryId,
          importedDocumentId: batch.importedDocumentId,
          importNaturalKey: item.importNaturalKey,
        });

        await this.itemRepository.setCreatedTransactionId(item.id, createdTx.id, this.clock.now());

        await this.auditLogPort.record({
          entityType: 'transaction',
          entityId: createdTx.id,
          transactionId: createdTx.id,
          actorUserId: ownerUserId,
          action: 'imported_transaction_created',
          changes: {
            totalAmountCents: { before: 0, after: item.amountCents },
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
        await this.statementPort.reconcileStatuses(affectedStatementIds, ownerUserId);
      }

      const confirmedBatch = await this.batchRepository.markConfirmed(batch.id, idempotencyKey, this.clock.now());

      return {
        batch: toImportBatchSummaryDto(confirmedBatch, docInfo, {
          totalItemsCount: items.length,
          possibleDuplicatesCount,
        }),
        importedCount,
        linkedCount,
        ignoredCount,
        alreadyConfirmed: false,
      };
    });
  }
}

export class CancelImportBatchUseCase {
  constructor(
    private readonly importedDocumentPort: ImportedDocumentPort,
    private readonly batchRepository: ImportBatchRepository,
    private readonly itemRepository: ImportBatchItemRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public async cancelSingleAtomically(params: { batchId: string; actorUserId?: string; now: Date }): Promise<{
    summary: ImportBatchSummaryDto | null;
    cancelled: boolean;
    deletedObject: boolean;
  }> {
    return this.unitOfWork.runInTransaction(async () => {
      const batch = await this.batchRepository.findByIdForUpdate(params.batchId, params.actorUserId);

      if (!batch) {
        if (params.actorUserId) {
          throw new NotFoundError('Lote de importação não encontrado.', 'IMPORT_BATCH_NOT_FOUND');
        }
        return { summary: null, cancelled: false, deletedObject: false };
      }

      const doc = await this.importedDocumentPort.getHeaderById(batch.importedDocumentId);
      if (!doc) {
        if (params.actorUserId) {
          throw new NotFoundError('Lote de importação não encontrado.', 'IMPORT_BATCH_NOT_FOUND');
        }
        return { summary: null, cancelled: false, deletedObject: false };
      }

      if (batch.isConfirmed()) {
        if (params.actorUserId) {
          throw new ConflictError('Não é possível cancelar um lote já confirmado.', 'IMPORT_BATCH_ALREADY_CONFIRMED');
        }
        return { summary: null, cancelled: false, deletedObject: false };
      }

      const counts = await this.itemRepository.countByBatch(batch.id);
      if (batch.isCancelled()) {
        return {
          summary: toImportBatchSummaryDto(batch, doc, counts),
          cancelled: false,
          deletedObject: false,
        };
      }

      const { deletedObject } = await this.importedDocumentPort.deleteBinaryAndMarkDeletedById(doc.id, params.now);

      const cancelledBatch = await this.batchRepository.markCancelledIfOpen(batch.id, params.now);

      return {
        summary: toImportBatchSummaryDto(
          cancelledBatch ?? batch,
          {
            originalFilename: doc.originalFilename,
            documentType: doc.documentType,
            deletedAt: doc.deletedAt ?? params.now,
          },
          counts,
        ),
        cancelled: Boolean(cancelledBatch),
        deletedObject,
      };
    });
  }

  public async execute(ownerUserId: string, batchId: string): Promise<ImportBatchSummaryDto> {
    const result = await this.cancelSingleAtomically({
      batchId,
      actorUserId: ownerUserId,
      now: this.clock.now(),
    });
    if (!result.summary) {
      throw new NotFoundError('Lote de importação não encontrado.', 'IMPORT_BATCH_NOT_FOUND');
    }
    return result.summary;
  }
}

export class CleanupAbandonedImportBatchesUseCase {
  constructor(
    private readonly batchRepository: ImportBatchRepository,
    private readonly cancelImportBatchUseCase: CancelImportBatchUseCase,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  public async execute(params?: {
    now?: Date;
    retentionDays?: number;
  }): Promise<{ cleanedBatchesCount: number; deletedObjectsCount: number }> {
    return this.unitOfWork.runAsSystem(async () => {
      const now = params?.now ?? this.clock.now();
      const retentionDays = params?.retentionDays ?? ABANDONED_BATCH_RETENTION_DAYS;
      const cutoff = new Date(now.getTime() - retentionDays * 86_400_000);

      const abandonedIds = await this.batchRepository.findAbandonedBatchIds(cutoff);

      let cleanedBatchesCount = 0;
      let deletedObjectsCount = 0;

      for (const batchId of abandonedIds) {
        try {
          const result = await this.cancelImportBatchUseCase.cancelSingleAtomically({
            batchId,
            now,
          });
          if (result.cancelled) cleanedBatchesCount += 1;
          if (result.deletedObject) deletedObjectsCount += 1;
        } catch {
          // Continue cleaning remaining abandoned batches if one storage operation fails transiently.
        }
      }

      return { cleanedBatchesCount, deletedObjectsCount };
    });
  }
}
