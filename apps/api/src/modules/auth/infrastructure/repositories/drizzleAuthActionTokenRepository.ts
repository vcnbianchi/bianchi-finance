import { and, eq, isNotNull, isNull, lte, or } from 'drizzle-orm';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import type { AuthActionToken, AuthActionTokenPurpose } from '../../domain/entities/authActionToken.js';
import type { AuthActionTokenRepository } from '../../domain/repositories/authActionTokenRepository.js';
import { AuthActionTokenMapper } from '../mappers/authActionTokenMapper.js';
import { authActionTokens } from '../schema.js';

export class DrizzleAuthActionTokenRepository implements AuthActionTokenRepository {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async create(token: AuthActionToken): Promise<AuthActionToken> {
    const db = this.unitOfWork.getExecutor();
    const [inserted] = await db.insert(authActionTokens).values(AuthActionTokenMapper.toPersistence(token)).returning();

    if (!inserted) {
      throw new Error('Failed to persist auth action token');
    }

    return AuthActionTokenMapper.toDomain(inserted);
  }

  public async findByTokenHash(tokenHash: string): Promise<AuthActionToken | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db.select().from(authActionTokens).where(eq(authActionTokens.tokenHash, tokenHash)).limit(1);

    return row ? AuthActionTokenMapper.toDomain(row) : null;
  }

  public async consumeIfUnused(tokenId: string, consumedAt: Date): Promise<boolean> {
    const db = this.unitOfWork.getExecutor();
    const updated = await db
      .update(authActionTokens)
      .set({ consumedAt })
      .where(and(eq(authActionTokens.id, tokenId), isNull(authActionTokens.consumedAt)))
      .returning({ id: authActionTokens.id });

    return updated.length > 0;
  }

  public async invalidateActiveByUserAndPurpose(
    userId: string,
    purpose: AuthActionTokenPurpose,
    invalidatedAt: Date,
  ): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .update(authActionTokens)
      .set({ consumedAt: invalidatedAt })
      .where(
        and(
          eq(authActionTokens.userId, userId),
          eq(authActionTokens.purpose, purpose),
          isNull(authActionTokens.consumedAt),
        ),
      );
  }

  public async deleteExpiredOrConsumedBefore(cutoff: Date): Promise<number> {
    const db = this.unitOfWork.getExecutor();
    const deleted = await db
      .delete(authActionTokens)
      .where(or(lte(authActionTokens.expiresAt, cutoff), isNotNull(authActionTokens.consumedAt)))
      .returning({ id: authActionTokens.id });
    return deleted.length;
  }
}
