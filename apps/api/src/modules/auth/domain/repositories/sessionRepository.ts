import type { Session } from '../entities/session.js';

export interface SessionRepository {
  create(session: Session): Promise<Session>;
  findByTokenHash(tokenHash: string): Promise<Session | null>;
  touchLastSeen(sessionId: string, seenAt: Date): Promise<void>;
  deleteById(sessionId: string): Promise<void>;
  deleteByTokenHash(tokenHash: string): Promise<void>;
  deleteAllByUserId(userId: string): Promise<void>;
  deleteExpired(now: Date, idleCutoff: Date): Promise<number>;
}
