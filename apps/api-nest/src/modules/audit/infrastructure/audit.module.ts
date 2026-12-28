import { Global, Module } from '@nestjs/common';
import { DRIZZLE_UNIT_OF_WORK } from '../../../shared/infrastructure/database/databaseTokens.js';
import type { DrizzleUnitOfWork } from '../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import { RecordAuditEntryUseCase } from '../application/use-cases/recordAuditEntryUseCase.js';
import type { AuditEntryRepository } from '../domain/repositories/auditEntryRepository.js';
import { DrizzleAuditEntryRepository } from './repositories/drizzleAuditEntryRepository.js';

export const AUDIT_ENTRY_REPOSITORY = Symbol('AUDIT_ENTRY_REPOSITORY');
export const AUDIT_LOG_PORT = Symbol('AUDIT_LOG_PORT');

@Global()
@Module({
  providers: [
    {
      provide: AUDIT_ENTRY_REPOSITORY,
      inject: [DRIZZLE_UNIT_OF_WORK],
      useFactory: (unitOfWork: DrizzleUnitOfWork) => new DrizzleAuditEntryRepository(unitOfWork),
    },
    {
      provide: RecordAuditEntryUseCase,
      inject: [AUDIT_ENTRY_REPOSITORY],
      useFactory: (repository: AuditEntryRepository) => new RecordAuditEntryUseCase(repository),
    },
    {
      provide: AUDIT_LOG_PORT,
      useExisting: RecordAuditEntryUseCase,
    },
  ],
  exports: [AUDIT_ENTRY_REPOSITORY, AUDIT_LOG_PORT, RecordAuditEntryUseCase],
})
export class AuditModule {}
