import {
  Global,
  Inject,
  Module,
  type DynamicModule,
  type OnModuleDestroy,
} from '@nestjs/common';
import { loadEnv } from '../../../config/env.js';
import type { Clock } from '../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../shared/application/ports/unitOfWork.js';
import type { DomainEventBus } from '../../../shared/domain/events/domainEvent.js';
import {
  CLOCK,
  DOMAIN_EVENT_BUS,
  DRIZZLE_UNIT_OF_WORK,
  UNIT_OF_WORK,
} from '../../../shared/infrastructure/database/databaseTokens.js';
import type { DrizzleUnitOfWork } from '../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import type { FileStoragePort } from '../application/ports/fileStoragePort.js';
import { ImportedDocumentPortService } from '../application/services/importedDocumentPortService.js';
import { CleanupUserImportedDocumentsUseCase } from '../application/use-cases/cleanupUserImportedDocumentsUseCase.js';
import {
  DeleteImportedDocumentUseCase,
  DownloadImportedDocumentUseCase,
  ListImportedDocumentsUseCase,
  UploadImportedDocumentUseCase,
} from '../application/use-cases/importedDocumentUseCases.js';
import type { ImportedDocumentRepository } from '../domain/repositories/importedDocumentRepository.js';
import { ImportedDocumentsController } from '../presentation/controllers/importedDocuments.controller.js';
import { createS3FileStorageFromEnv } from './adapters/s3FileStorage.js';
import { ImportedDocumentsEventSubscriber } from './importedDocumentsEventSubscriber.js';
import {
  FILE_STORAGE_PORT,
  IMPORTED_DOCUMENT_PORT,
  IMPORTED_DOCUMENT_REPOSITORY,
} from './importedDocumentsTokens.js';
import { DrizzleImportedDocumentRepository } from './repositories/drizzleImportedDocumentRepository.js';

export interface ImportedDocumentsModuleOptions {
  fileStorage?: FileStoragePort;
}

const OWNS_FILE_STORAGE = Symbol('OWNS_FILE_STORAGE');

@Global()
@Module({})
export class ImportedDocumentsModule implements OnModuleDestroy {
  constructor(
    @Inject(FILE_STORAGE_PORT) private readonly fileStorage: FileStoragePort,
    @Inject(OWNS_FILE_STORAGE) private readonly ownsFileStorage: boolean,
  ) {}

  public onModuleDestroy(): void {
    if (this.ownsFileStorage) {
      this.fileStorage.destroy?.();
    }
  }

  public static forRoot(options: ImportedDocumentsModuleOptions = {}): DynamicModule {
    const ownsFileStorage = !options.fileStorage;
    const fileStorage = options.fileStorage ?? createS3FileStorageFromEnv(loadEnv());

    return {
      module: ImportedDocumentsModule,
      controllers: [ImportedDocumentsController],
      providers: [
        { provide: OWNS_FILE_STORAGE, useValue: ownsFileStorage },
        { provide: FILE_STORAGE_PORT, useValue: fileStorage },
        {
          provide: IMPORTED_DOCUMENT_REPOSITORY,
          inject: [DRIZZLE_UNIT_OF_WORK],
          useFactory: (uow: DrizzleUnitOfWork) => new DrizzleImportedDocumentRepository(uow),
        },
        {
          provide: IMPORTED_DOCUMENT_PORT,
          inject: [IMPORTED_DOCUMENT_REPOSITORY, FILE_STORAGE_PORT],
          useFactory: (repo: ImportedDocumentRepository, storage: FileStoragePort) =>
            new ImportedDocumentPortService(repo, storage),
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
            FILE_STORAGE_PORT,
            UNIT_OF_WORK,
            DOMAIN_EVENT_BUS,
            CLOCK,
          ],
          useFactory: (
            docRepo: ImportedDocumentRepository,
            storage: FileStoragePort,
            uow: UnitOfWork,
            eventBus: DomainEventBus,
            clock: Clock,
          ) => new DeleteImportedDocumentUseCase(docRepo, storage, uow, eventBus, clock),
        },
        {
          provide: CleanupUserImportedDocumentsUseCase,
          inject: [IMPORTED_DOCUMENT_REPOSITORY, FILE_STORAGE_PORT],
          useFactory: (docRepo: ImportedDocumentRepository, storage: FileStoragePort) =>
            new CleanupUserImportedDocumentsUseCase(docRepo, storage),
        },
        ImportedDocumentsEventSubscriber,
      ],
      exports: [FILE_STORAGE_PORT, IMPORTED_DOCUMENT_PORT],
    };
  }
}
