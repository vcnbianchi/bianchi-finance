import { randomUUID } from 'node:crypto';
import { AuthActionToken, type AuthActionTokenPurpose } from '../../domain/entities/authActionToken.js';
import type { AuthActionTokenRepository } from '../../domain/repositories/authActionTokenRepository.js';

export class InMemoryAuthActionTokenRepository implements AuthActionTokenRepository {
  private readonly tokens = new Map<string, AuthActionToken>();

  public async create(token: AuthActionToken): Promise<AuthActionToken> {
    const persisted = AuthActionToken.reconstitute({
      id: token.id || randomUUID(),
      userId: token.userId,
      purpose: token.purpose,
      tokenHash: token.tokenHash,
      expiresAt: token.expiresAt,
      consumedAt: token.consumedAt,
      createdAt: token.createdAt,
    });
    this.tokens.set(persisted.id, persisted);
    return persisted;
  }

  public async findByTokenHash(tokenHash: string): Promise<AuthActionToken | null> {
    for (const token of this.tokens.values()) {
      if (token.tokenHash === tokenHash) {
        return token;
      }
    }
    return null;
  }

  public async consumeIfUnused(tokenId: string, consumedAt: Date): Promise<boolean> {
    const existing = this.tokens.get(tokenId);
    if (!existing || existing.consumedAt !== null) {
      return false;
    }

    this.tokens.set(
      tokenId,
      AuthActionToken.reconstitute({
        id: existing.id,
        userId: existing.userId,
        purpose: existing.purpose,
        tokenHash: existing.tokenHash,
        expiresAt: existing.expiresAt,
        consumedAt,
        createdAt: existing.createdAt,
      }),
    );
    return true;
  }

  public async invalidateActiveByUserAndPurpose(
    userId: string,
    purpose: AuthActionTokenPurpose,
    invalidatedAt: Date,
  ): Promise<void> {
    for (const [id, token] of this.tokens.entries()) {
      if (token.userId === userId && token.purpose === purpose && token.consumedAt === null) {
        this.tokens.set(
          id,
          AuthActionToken.reconstitute({
            id: token.id,
            userId: token.userId,
            purpose: token.purpose,
            tokenHash: token.tokenHash,
            expiresAt: token.expiresAt,
            consumedAt: invalidatedAt,
            createdAt: token.createdAt,
          }),
        );
      }
    }
  }

  public async deleteExpiredOrConsumedBefore(cutoff: Date): Promise<number> {
    let deleted = 0;
    for (const [id, token] of this.tokens.entries()) {
      if (token.expiresAt.getTime() <= cutoff.getTime() || token.consumedAt !== null) {
        this.tokens.delete(id);
        deleted += 1;
      }
    }
    return deleted;
  }

  public count(): number {
    return this.tokens.size;
  }
}
