import { and, eq, lt, sql } from 'drizzle-orm';
import type {
  IdempotencyStore,
  SaveIdempotencyRecordInput,
  StoredIdempotencyRecord,
} from '../../application/ports/idempotencyStore.js';
import type { DrizzleUnitOfWork } from '../database/drizzleUnitOfWork.js';
import { idempotencyKeys } from './schema.js';

export class DrizzleIdempotencyStore implements IdempotencyStore {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async acquireTransactionLock(ownerUserId: string, scope: string, idempotencyKey: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    const lockMaterial = `${ownerUserId}:${scope}:${idempotencyKey}`;
    await db.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockMaterial}, 0))`);
  }

  public async findByKey(
    ownerUserId: string,
    scope: string,
    idempotencyKey: string,
  ): Promise<StoredIdempotencyRecord | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(idempotencyKeys)
      .where(
        and(
          eq(idempotencyKeys.ownerUserId, ownerUserId),
          eq(idempotencyKeys.scope, scope),
          eq(idempotencyKeys.idempotencyKey, idempotencyKey),
        ),
      )
      .limit(1);

    if (!row) return null;

    return {
      id: row.id,
      ownerUserId: row.ownerUserId,
      scope: row.scope,
      idempotencyKey: row.idempotencyKey,
      requestHash: row.requestHash,
      responseStatus: row.responseStatus,
      responseBody: row.responseBody,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
    };
  }

  public async save(input: SaveIdempotencyRecordInput): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.insert(idempotencyKeys).values({
      ownerUserId: input.ownerUserId,
      scope: input.scope,
      idempotencyKey: input.idempotencyKey,
      requestHash: input.requestHash,
      responseStatus: input.responseStatus,
      responseBody: input.responseBody,
      createdAt: input.createdAt,
      expiresAt: input.expiresAt,
    });
  }

  public async deleteById(id: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.delete(idempotencyKeys).where(eq(idempotencyKeys.id, id));
  }

  public async deleteExpired(cutoff: Date): Promise<number> {
    const db = this.unitOfWork.getExecutor();
    const deleted = await db
      .delete(idempotencyKeys)
      .where(lt(idempotencyKeys.expiresAt, cutoff))
      .returning({ id: idempotencyKeys.id });
    return deleted.length;
  }
}
