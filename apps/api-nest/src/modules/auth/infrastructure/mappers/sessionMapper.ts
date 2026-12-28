import { Session } from '../../domain/entities/session.js';
import type { SessionRecord } from '../schema.js';

export class SessionMapper {
  public static toDomain(row: SessionRecord): Session {
    return Session.reconstitute({
      id: row.id,
      userId: row.userId,
      tokenHash: row.tokenHash,
      csrfTokenHash: row.csrfTokenHash,
      expiresAt: row.expiresAt,
      lastSeenAt: row.lastSeenAt,
      createdAt: row.createdAt,
    });
  }

  public static toPersistence(session: Session) {
    return {
      userId: session.userId,
      tokenHash: session.tokenHash,
      csrfTokenHash: session.csrfTokenHash,
      expiresAt: session.expiresAt,
      lastSeenAt: session.lastSeenAt,
      createdAt: session.createdAt,
    };
  }
}
