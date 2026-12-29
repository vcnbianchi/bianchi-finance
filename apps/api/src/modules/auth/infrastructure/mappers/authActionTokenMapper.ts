import { AuthActionToken, type AuthActionTokenPurpose } from '../../domain/entities/authActionToken.js';
import type { AuthActionTokenRecord } from '../schema.js';

export class AuthActionTokenMapper {
  public static toDomain(row: AuthActionTokenRecord): AuthActionToken {
    return AuthActionToken.reconstitute({
      id: row.id,
      userId: row.userId,
      purpose: row.purpose as AuthActionTokenPurpose,
      tokenHash: row.tokenHash,
      expiresAt: row.expiresAt,
      consumedAt: row.consumedAt ?? null,
      createdAt: row.createdAt,
    });
  }

  public static toPersistence(token: AuthActionToken) {
    return {
      userId: token.userId,
      purpose: token.purpose,
      tokenHash: token.tokenHash,
      expiresAt: token.expiresAt,
      consumedAt: token.consumedAt,
      createdAt: token.createdAt,
    };
  }
}
