export interface StoredIdempotencyRecord {
  id: string;
  ownerUserId: string;
  scope: string;
  idempotencyKey: string;
  requestHash: string;
  responseStatus: number;
  responseBody: unknown;
  createdAt: Date;
  expiresAt: Date;
}

export interface SaveIdempotencyRecordInput {
  ownerUserId: string;
  scope: string;
  idempotencyKey: string;
  requestHash: string;
  responseStatus: number;
  responseBody: unknown;
  createdAt: Date;
  expiresAt: Date;
}

export interface IdempotencyStore {
  /**
   * Acquires a transaction-scoped advisory lock for the (ownerUserId, scope, idempotencyKey) tuple
   * so concurrent retries serialize cleanly inside the enclosing ACID transaction.
   */
  acquireTransactionLock(ownerUserId: string, scope: string, idempotencyKey: string): Promise<void>;
  findByKey(ownerUserId: string, scope: string, idempotencyKey: string): Promise<StoredIdempotencyRecord | null>;
  save(input: SaveIdempotencyRecordInput): Promise<void>;
  deleteById(id: string): Promise<void>;
  deleteExpired(cutoff: Date): Promise<number>;
}
