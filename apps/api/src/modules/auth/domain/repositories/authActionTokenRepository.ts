import type { AuthActionToken, AuthActionTokenPurpose } from '../entities/authActionToken.js';

export interface AuthActionTokenRepository {
  create(token: AuthActionToken): Promise<AuthActionToken>;
  findByTokenHash(tokenHash: string): Promise<AuthActionToken | null>;
  consumeIfUnused(tokenId: string, consumedAt: Date): Promise<boolean>;
  invalidateActiveByUserAndPurpose(userId: string, purpose: AuthActionTokenPurpose, invalidatedAt: Date): Promise<void>;
  deleteExpiredOrConsumedBefore(cutoff: Date): Promise<number>;
}
