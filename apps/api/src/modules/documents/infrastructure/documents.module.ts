import {
  Inject,
  Module,
  type DynamicModule,
  type OnModuleDestroy,
} from '@nestjs/common';
import { loadEnv } from '../../../config/env.js';
import type { Clock } from '../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../shared/application/ports/unitOfWork.js';
import {
  CLOCK,
  DRIZZLE_UNIT_OF_WORK,
  UNIT_OF_WORK,
} from '../../../shared/infrastructure/database/databaseTokens.js';
import type { DrizzleUnitOfWork } from '../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import { AUDIT_LOG_PORT, type AuditLogPort } from '../../audit/index.js';
import { LEDGER_IMPORT_PORT, LedgerModule, type LedgerImportPort } from '../../ledger/index.js';
import type { DocumentExtractorPort } from '../application/ports/documentExtractorPort.js';
import type { FileStoragePort } from '../application/ports/fileStoragePort.js';
import { CleanupUserDocumentsUseCase } from '../application/use-cases/cleanupUserDocumentsUseCase.js';
import {
  CancelImportBatchUseCase,
  CleanupAbandonedImportBatchesUseCase,
  ConfirmImportBatchUseCase,
  CreateImportBatchUseCase,
  GetImportBatchDetailUseCase,
  ListImportBatchesUseCase,
  UpdateImportBatchItemUseCase,
} from '../application/use-cases/importBatchUseCases.js';
import {
  DeleteImportedDocumentUseCase,
  DownloadImportedDocumentUseCase,
  ListImportedDocumentsUseCase,
  UploadImportedDocumentUseCase,
} from '../application/use-cases/importedDocumentUseCases.js';
import type { ImportBatchItemRepository } from '../domain/repositories/importBatchItemRepository.js';
import type { ImportBatchRepository } from '../domain/repositories/importBatchRepository.js';
import type { ImportedDocumentRepository } from '../domain/repositories/importedDocumentRepository.js';
import { ImportBatchesController } from '../presentation/controllers/importBatches.controller.js';
import { ImportedDocumentsController } from '../presentation/controllers/importedDocuments.controller.js';
import { DeterministicPdfExtractor } from './adapters/deterministicPdfExtractor.js';
import { createS3FileStorageFromEnv } from './adapters/s3FileStorage.js';
import { DocumentsEventSubscriber } from './documentsEventSubscriber.js';
import {
  DOCUMENT_EXTRACTOR_PORT,
  FILE_STORAGE_PORT,
  IMPORT_BATCH_ITEM_REPOSITORY,
  IMPORT_BATCH_REPOSITORY,
  IMPORTED_DOCUMENT_REPOSITORY,
} from './documentsTokens.js';
import { DrizzleImportBatchItemRepository } from './repositories/drizzleImportBatchItemRepository.js';
import { DrizzleImportBatchRepository } from './repositories/drizzleImportBatchRepository.js';
import { DrizzleImportedDocumentRepository } from './repositories/drizzleImportedDocumentRepository.js';

export interface DocumentsModuleOptions {
  fileStorage?: FileStoragePort;
  documentExtractor?: DocumentExtractorPort;
}

const OWNS_FILE_STORAGE = Symbol('OWNS_FILE_STORAGE');

@Module({})
export class DocumentsModule implements OnModuleDestroy {
  constructor(
    @Inject(FILE_STORAGE_PORT) private readonly fileStorage: FileStoragePort,
    @Inject(OWNS_FILE_STORAGE) private readonly ownsFileStorage: boolean,
  ) {}

  public onModuleDestroy(): void {
    if (this.ownsFileStorage) {
      this.fileStorage.destroy?.();
    }
  }

  public static forRoot(options: DocumentsModuleOptions = {}): DynamicModule {
    const ownsFileStorage = !options.fileStorage;
    const fileStorage = options.fileStorage ?? createS3FileStorageFromEnv(loadEnv());
    const documentExtractor = options.documentExtractor ?? new DeterministicPdfExtractor();

    return {
      module: DocumentsModule,
      imports: [LedgerModule],
      controllers: [ImportedDocumentsController, ImportBatchesController],
      providers: [
        { provide: OWNS_FILE_STORAGE, useValue: ownsFileStorage },
        { provide: FILE_STORAGE_PORT, useValue: fileStorage },
        { provide: DOCUMENT_EXTRACTOR_PORT, useValue: documentExtractor },
        {
          provide: IMPORTED_DOCUMENT_REPOSITORY,
          inject: [DRIZZLE_UNIT_OF_WORK],
          useFactory: (uow: DrizzleUnitOfWork) => new DrizzleImportedDocumentRepository(uow),
        },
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
          provide: ListImportedDocumentsUseCase,
          inject: [IMPORTED_DOCUMENT_REPOSITORY],
          useFactory: (repo: ImportedDocumentRepository) => new ListImportedDocumentsUseCase(repo),
        },
        {
          provide: UploadImportedDocumentUseCase,
          inject: [IMPORTED_DOCUMENT_REPOSITORY, FILE_STORAGE_PORT, CLOCK],
          useFactory: (
            repo: ImportedDocumentRepository,
            storage: FileStoragePort,
            clock: Clock,
          ) => new UploadImportedDocumentUseCase(repo, storage, clock),
        },
        {
          provide: DownloadImportedDocumentUseCase,
          inject: [IMPORTED_DOCUMENT_REPOSITORY, FILE_STORAGE_PORT],
          useFactory: (repo: ImportedDocumentRepository, storage: FileStoragePort) =>
            new DownloadImportedDocumentUseCase(repo, storage),
        },
        {
          provide: DeleteImportedDocumentUseCase,
          inject: [
            IMPORTED_DOCUMENT_REPOSITORY,
            IMPORT_BATCH_REPOSITORY,
            FILE_STORAGE_PORT,
            UNIT_OF_WORK,
            CLOCK,
          ],
          useFactory: (
            docRepo: ImportedDocumentRepository,
            batchRepo: ImportBatchRepository,
            storage: FileStoragePort,
            uow: UnitOfWork,
            clock: Clock,
          ) => new DeleteImportedDocumentUseCase(docRepo, batchRepo, storage, uow, clock),
        },
        {
          provide: CreateImportBatchUseCase,
          inject: [
            IMPORTED_DOCUMENT_REPOSITORY,
            IMPORT_BATCH_REPOSITORY,
            IMPORT_BATCH_ITEM_REPOSITORY,
            LEDGER_IMPORT_PORT,
            FILE_STORAGE_PORT,
            DOCUMENT_EXTRACTOR_PORT,
            CLOCK,
          ],
          useFactory: (
            docRepo: ImportedDocumentRepository,
            batchRepo: ImportBatchRepository,
            itemRepo: ImportBatchItemRepository,
            ledgerImportPort: LedgerImportPort,
            storage: FileStoragePort,
            extractor: DocumentExtractorPort,
            clock: Clock,
          ) =>
            new CreateImportBatchUseCase(
              docRepo,
              batchRepo,
              itemRepo,
              ledgerImportPort,
              storage,
              extractor,
              clock,
            ),
        },
        {
          provide: ListImportBatchesUseCase,
          inject: [IMPORT_BATCH_REPOSITORY],
          useFactory: (batchRepo: ImportBatchRepository) => new ListImportBatchesUseCase(batchRepo),
        },
        {
          provide: GetImportBatchDetailUseCase,
          inject: [IMPORT_BATCH_REPOSITORY, IMPORT_BATCH_ITEM_REPOSITORY, LEDGER_IMPORT_PORT],
          useFactory: (
            batchRepo: ImportBatchRepository,
            itemRepo: ImportBatchItemRepository,
            ledgerImportPort: LedgerImportPort,
          ) => new GetImportBatchDetailUseCase(batchRepo, itemRepo, ledgerImportPort),
        },
        {
          provide: UpdateImportBatchItemUseCase,
          inject: [
            IMPORT_BATCH_REPOSITORY,
            IMPORT_BATCH_ITEM_REPOSITORY,
            LEDGER_IMPORT_PORT,
            CLOCK,
          ],
          useFactory: (
            batchRepo: ImportBatchRepository,
            itemRepo: ImportBatchItemRepository,
            ledgerImportPort: LedgerImportPort,
            clock: Clock,
          ) => new UpdateImportBatchItemUseCase(batchRepo, itemRepo, ledgerImportPort, clock),
        },
        {
          provide: ConfirmImportBatchUseCase,
          inject: [
            IMPORT_BATCH_REPOSITORY,
            IMPORT_BATCH_ITEM_REPOSITORY,
            LEDGER_IMPORT_PORT,
            AUDIT_LOG_PORT,
            UNIT_OF_WORK,
            CLOCK,
          ],
          useFactory: (
            batchRepo: ImportBatchRepository,
            itemRepo: ImportBatchItemRepository,
            ledgerImportPort: LedgerImportPort,
            auditLogPort: AuditLogPort,
            uow: UnitOfWork,
            clock: Clock,
          ) =>
            new ConfirmImportBatchUseCase(
              batchRepo,
              itemRepo,
              ledgerImportPort,
              auditLogPort,
              uow,
              clock,
            ),
        },
        {
          provide: CancelImportBatchUseCase,
          inject: [
            IMPORTED_DOCUMENT_REPOSITORY,
            IMPORT_BATCH_REPOSITORY,
            IMPORT_BATCH_ITEM_REPOSITORY,
            FILE_STORAGE_PORT,
            UNIT_OF_WORK,
            CLOCK,
          ],
          useFactory: (
            docRepo: ImportedDocumentRepository,
            batchRepo: ImportBatchRepository,
            itemRepo: ImportBatchItemRepository,
            storage: FileStoragePort,
            uow: UnitOfWork,
            clock: Clock,
          ) =>
            new CancelImportBatchUseCase(docRepo, batchRepo, itemRepo, storage, uow, clock),
        },
        {
          provide: CleanupAbandonedImportBatchesUseCase,
          inject: [IMPORT_BATCH_REPOSITORY, CancelImportBatchUseCase, CLOCK],
          useFactory: (
            batchRepo: ImportBatchRepository,
            cancelUseCase: CancelImportBatchUseCase,
            clock: Clock,
          ) => new CleanupAbandonedImportBatchesUseCase(batchRepo, cancelUseCase, clock),
        },
        {
          provide: CleanupUserDocumentsUseCase,
          inject: [IMPORT_BATCH_REPOSITORY, IMPORTED_DOCUMENT_REPOSITORY, FILE_STORAGE_PORT],
          useFactory: (
            batchRepo: ImportBatchRepository,
            docRepo: ImportedDocumentRepository,
            storage: FileStoragePort,
          ) => new CleanupUserDocumentsUseCase(batchRepo, docRepo, storage),
        },
        DocumentsEventSubscriber,
      ],
      exports: [
        FILE_STORAGE_PORT,
        DOCUMENT_EXTRACTOR_PORT,
        CleanupAbandonedImportBatchesUseCase,
      ],
    };
  }
}
