import type { AuditEntry } from '../entities/auditEntry.js';

export interface AuditEntryRepository {
  append(entry: AuditEntry): Promise<void>;
  findByTransactionId(transactionId: string): Promise<AuditEntry[]>;
}
