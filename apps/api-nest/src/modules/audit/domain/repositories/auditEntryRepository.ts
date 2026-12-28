import type { AuditEntry } from '../entities/auditEntry.js';

export interface ScrubAuditUserPiiInput {
  userId: string;
  userName: string;
  emailNormalized: string;
  preservedOwnedTransactionIds: readonly string[];
  candidateTransactionIds: readonly string[];
}

export interface AuditEntryRepository {
  append(entry: AuditEntry): Promise<void>;
  findByTransactionId(transactionId: string): Promise<AuditEntry[]>;
  scrubUserPii(input: ScrubAuditUserPiiInput): Promise<void>;
}
