import { AuditEntry } from '../../domain/entities/auditEntry.js';
import type { AuditEntryRepository } from '../../domain/repositories/auditEntryRepository.js';
import type { AuditLogPort, RecordAuditEntryInput } from '../ports/auditLogPort.js';

export class RecordAuditEntryUseCase implements AuditLogPort {
  constructor(private readonly auditEntryRepository: AuditEntryRepository) {}

  public async execute(input: RecordAuditEntryInput): Promise<void> {
    const entry = AuditEntry.create(input);
    await this.auditEntryRepository.append(entry);
  }

  public async record(input: RecordAuditEntryInput): Promise<void> {
    await this.execute(input);
  }
}
