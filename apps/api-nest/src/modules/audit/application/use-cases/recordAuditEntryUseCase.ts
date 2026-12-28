import { AuditEntry } from '../../domain/entities/auditEntry.js';
import type {
  AuditEntryRepository,
  ScrubAuditUserPiiInput,
} from '../../domain/repositories/auditEntryRepository.js';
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

  public async findByTransactionId(transactionId: string): Promise<AuditEntry[]> {
    return this.auditEntryRepository.findByTransactionId(transactionId);
  }

  public async scrubUserPii(input: ScrubAuditUserPiiInput): Promise<void> {
    await this.auditEntryRepository.scrubUserPii(input);
  }
}
