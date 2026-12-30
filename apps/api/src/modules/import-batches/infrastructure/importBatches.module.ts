import { Module, type DynamicModule } from '@nestjs/common';
import type { Pool } from 'pg';
import type { Clock } from '../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../shared/application/ports/unitOfWork.js';
import {
  CLOCK,
  DRIZZLE_UNIT_OF_WORK,
  PG_POOL,
  UNIT_OF_WORK,
} from '../../../shared/infrastructure/database/databaseTokens.js';
import type { DrizzleUnitOfWork } from '../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import { ACCOUNT_PORT, AccountsModule, type AccountPort } from '../../accounts/index.js';
import { AUDIT_LOG_PORT, type AuditLogPort } from '../../audit/index.js';
import { CARD_PORT, CardsModule, type CardPort } from '../../cards/index.js';
import { CATEGORY_PORT, CategoriesModule, type CategoryPort } from '../../categories/index.js';
import { IMPORTED_DOCUMENT_PORT, type ImportedDocumentPort } from '../../imported-documents/index.js';
import { STATEMENT_PORT, StatementsModule, type StatementPort } from '../../statements/index.js';
import { TRANSACTION_PORT, TransactionsModule, type TransactionPort } from '../../transactions/index.js';
import type { DocumentExtractorPort } from '../application/ports/documentExtractorPort.js';
import type { PdfExtractionQueuePort } from '../application/ports/pdfExtractionQueuePort.js';
import { CleanupUserImportBatchesUseCase } from '../application/use-cases/cleanupUserImportBatchesUseCase.js';
import {
  CancelImportBatchUseCase,
  CleanupAbandonedImportBatchesUseCase,
  ConfirmImportBatchUseCase,
  CreateImportBatchUseCase,
  GetImportBatchDetailUseCase,
  ListImportBatchesUseCase,
  ProcessImportBatchExtractionUseCase,
  UpdateImportBatchItemUseCase,
} from '../application/use-cases/importBatchUseCases.js';
import type { ImportBatchItemRepository } from '../domain/repositories/importBatchItemRepository.js';
import type { ImportBatchRepository } from '../domain/repositories/importBatchRepository.js';
import { DocumentImportBatchController } from '../presentation/controllers/documentImportBatch.controller.js';
import { ImportBatchesController } from '../presentation/controllers/importBatches.controller.js';
import { DeterministicPdfExtractor } from './adapters/deterministicPdfExtractor.js';
import { InMemoryAsyncPdfExtractionQueue } from './adapters/inMemoryAsyncPdfExtractionQueue.js';
import { PgBossPdfExtractionQueue } from './adapters/pgBossPdfExtractionQueue.js';
import { ImportBatchesEventSubscriber } from './importBatchesEventSubscriber.js';
import {
  DOCUMENT_EXTRACTOR_PORT,
  IMPORT_BATCH_ITEM_REPOSITORY,
  IMPORT_BATCH_REPOSITORY,
  PDF_EXTRACTION_QUEUE_PORT,
} from './importBatchesTokens.js';
import { DrizzleImportBatchItemRepository } from './repositories/drizzleImportBatchItemRepository.js';
import { DrizzleImportBatchRepository } from './repositories/drizzleImportBatchRepository.js';

export interface ImportBatchesModuleOptions {
  documentExtractor?: DocumentExtractorPort;
  pdfExtractionQueue?: PdfExtractionQueuePort;
  usePgBoss?: boolean;
  databaseUrl?: string;
  pgBossSchema?: string;
  workerEnabled?: boolean;
  pollingIntervalSeconds?: number;
  onQueueError?: (error: unknown) => void;
}

@Module({})
export class ImportBatchesModule {
  public static forRoot(options: ImportBatchesModuleOptions = {}): DynamicModule {
    const documentExtractor = options.documentExtractor ?? new DeterministicPdfExtractor();

    return {
      module: ImportBatchesModule,
      imports: [AccountsModule, CardsModule, CategoriesModule, StatementsModule, TransactionsModule],
      controllers: [ImportBatchesController, DocumentImportBatchController],
      providers: [
        { provide: DOCUMENT_EXTRACTOR_PORT, useValue: documentExtractor },
        {
          provide: IMPORT_BATCH_REPOSITORY,
          inject: [DRIZZLE_UNIT_OF_WORK],
          useFactory: (uow: DrizzleUnitOfWork) => new DrizzleImportBatchRepository(uow),
        },
        {
          provide: IMPORT_BATCH_ITEM_REPOSITORY,
          inject: [DRIZZLE_UNIT_OF_WORK],
          useFactory: (uow: DrizzleUnitOfWork) => new DrizzleImportBatchItemRepository(uow),
        },
        {
          provide: ProcessImportBatchExtractionUseCase,
          inject: [
            IMPORTED_DOCUMENT_PORT,
            IMPORT_BATCH_REPOSITORY,
            IMPORT_BATCH_ITEM_REPOSITORY,
            ACCOUNT_PORT,
            CARD_PORT,
            TRANSACTION_PORT,
            DOCUMENT_EXTRACTOR_PORT,
            UNIT_OF_WORK,
            CLOCK,
          ],
          useFactory: (
            importedDocumentPort: ImportedDocumentPort,
            batchRepo: ImportBatchRepository,
            itemRepo: ImportBatchItemRepository,
            accountPort: AccountPort,
            cardPort: CardPort,
            transactionPort: TransactionPort,
            extractor: DocumentExtractorPort,
            uow: UnitOfWork,
            clock: Clock,
          ) =>
            new ProcessImportBatchExtractionUseCase(
              importedDocumentPort,
              batchRepo,
              itemRepo,
              accountPort,
              cardPort,
              transactionPort,
              extractor,
              uow,
              clock,
            ),
        },
        {
          provide: PDF_EXTRACTION_QUEUE_PORT,
          inject: [PG_POOL, ProcessImportBatchExtractionUseCase],
          useFactory: (pool: Pool, processUseCase: ProcessImportBatchExtractionUseCase): PdfExtractionQueuePort => {
            const queue: PdfExtractionQueuePort =
              options.pdfExtractionQueue ??
              (options.usePgBoss
                ? new PgBossPdfExtractionQueue({
                    connectionString: options.databaseUrl,
                    pool: options.databaseUrl ? undefined : pool,
                    schema: options.pgBossSchema,
                    workerEnabled: options.workerEnabled ?? true,
                    pollingIntervalSeconds: options.pollingIntervalSeconds ?? 1,
                    onError: options.onQueueError,
                  })
                : new InMemoryAsyncPdfExtractionQueue());

            queue.registerHandler((payload, context) => processUseCase.execute(payload, context));
            return queue;
          },
        },
        {
          provide: CreateImportBatchUseCase,
          inject: [
            IMPORTED_DOCUMENT_PORT,
            IMPORT_BATCH_REPOSITORY,
            ACCOUNT_PORT,
            CARD_PORT,
            PDF_EXTRACTION_QUEUE_PORT,
            CLOCK,
          ],
          useFactory: (
            importedDocumentPort: ImportedDocumentPort,
            batchRepo: ImportBatchRepository,
            accountPort: AccountPort,
            cardPort: CardPort,
            pdfExtractionQueue: PdfExtractionQueuePort,
            clock: Clock,
          ) =>
            new CreateImportBatchUseCase(
              importedDocumentPort,
              batchRepo,
              accountPort,
              cardPort,
              pdfExtractionQueue,
              clock,
            ),
        },
        {
          provide: ListImportBatchesUseCase,
          inject: [IMPORT_BATCH_REPOSITORY, IMPORTED_DOCUMENT_PORT],
          useFactory: (batchRepo: ImportBatchRepository, importedDocumentPort: ImportedDocumentPort) =>
            new ListImportBatchesUseCase(batchRepo, importedDocumentPort),
        },
        {
          provide: GetImportBatchDetailUseCase,
          inject: [IMPORT_BATCH_REPOSITORY, IMPORT_BATCH_ITEM_REPOSITORY, IMPORTED_DOCUMENT_PORT, TRANSACTION_PORT],
          useFactory: (
            batchRepo: ImportBatchRepository,
            itemRepo: ImportBatchItemRepository,
            importedDocumentPort: ImportedDocumentPort,
            transactionPort: TransactionPort,
          ) => new GetImportBatchDetailUseCase(batchRepo, itemRepo, importedDocumentPort, transactionPort),
        },
        {
          provide: UpdateImportBatchItemUseCase,
          inject: [
            IMPORT_BATCH_REPOSITORY,
            IMPORT_BATCH_ITEM_REPOSITORY,
            ACCOUNT_PORT,
            CARD_PORT,
            CATEGORY_PORT,
            TRANSACTION_PORT,
            CLOCK,
          ],
          useFactory: (
            batchRepo: ImportBatchRepository,
            itemRepo: ImportBatchItemRepository,
            accountPort: AccountPort,
            cardPort: CardPort,
            categoryPort: CategoryPort,
            transactionPort: TransactionPort,
            clock: Clock,
          ) =>
            new UpdateImportBatchItemUseCase(
              batchRepo,
              itemRepo,
              accountPort,
              cardPort,
              categoryPort,
              transactionPort,
              clock,
            ),
        },
        {
          provide: ConfirmImportBatchUseCase,
          inject: [
            IMPORT_BATCH_REPOSITORY,
            IMPORT_BATCH_ITEM_REPOSITORY,
            IMPORTED_DOCUMENT_PORT,
            TRANSACTION_PORT,
            STATEMENT_PORT,
            AUDIT_LOG_PORT,
            UNIT_OF_WORK,
            CLOCK,
          ],
          useFactory: (
            batchRepo: ImportBatchRepository,
            itemRepo: ImportBatchItemRepository,
            importedDocumentPort: ImportedDocumentPort,
            transactionPort: TransactionPort,
            statementPort: StatementPort,
            auditLogPort: AuditLogPort,
            uow: UnitOfWork,
            clock: Clock,
          ) =>
            new ConfirmImportBatchUseCase(
              batchRepo,
              itemRepo,
              importedDocumentPort,
              transactionPort,
              statementPort,
              auditLogPort,
              uow,
              clock,
            ),
        },
        {
          provide: CancelImportBatchUseCase,
          inject: [IMPORTED_DOCUMENT_PORT, IMPORT_BATCH_REPOSITORY, IMPORT_BATCH_ITEM_REPOSITORY, UNIT_OF_WORK, CLOCK],
          useFactory: (
            importedDocumentPort: ImportedDocumentPort,
            batchRepo: ImportBatchRepository,
            itemRepo: ImportBatchItemRepository,
            uow: UnitOfWork,
            clock: Clock,
          ) => new CancelImportBatchUseCase(importedDocumentPort, batchRepo, itemRepo, uow, clock),
        },
        {
          provide: CleanupAbandonedImportBatchesUseCase,
          inject: [IMPORT_BATCH_REPOSITORY, CancelImportBatchUseCase, UNIT_OF_WORK, CLOCK],
          useFactory: (
            batchRepo: ImportBatchRepository,
            cancelUseCase: CancelImportBatchUseCase,
            uow: UnitOfWork,
            clock: Clock,
          ) => new CleanupAbandonedImportBatchesUseCase(batchRepo, cancelUseCase, uow, clock),
        },
        {
          provide: CleanupUserImportBatchesUseCase,
          inject: [IMPORT_BATCH_REPOSITORY],
          useFactory: (batchRepo: ImportBatchRepository) => new CleanupUserImportBatchesUseCase(batchRepo),
        },
        ImportBatchesEventSubscriber,
      ],
      exports: [
        DOCUMENT_EXTRACTOR_PORT,
        PDF_EXTRACTION_QUEUE_PORT,
        ProcessImportBatchExtractionUseCase,
        CleanupAbandonedImportBatchesUseCase,
      ],
    };
  }
}
