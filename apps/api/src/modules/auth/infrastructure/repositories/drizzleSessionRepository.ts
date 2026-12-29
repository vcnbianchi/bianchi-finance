import { eq, lt, lte, or } from 'drizzle-orm';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import type { Session } from '../../domain/entities/session.js';
import type { SessionRepository } from '../../domain/repositories/sessionRepository.js';
import { SessionMapper } from '../mappers/sessionMapper.js';
import { sessions } from '../schema.js';

export class DrizzleSessionRepository implements SessionRepository {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async create(session: Session): Promise<Session> {
    const db = this.unitOfWork.getExecutor();
    const [inserted] = await db.insert(sessions).values(SessionMapper.toPersistence(session)).returning();

    if (!inserted) {
      throw new Error('Failed to persist session');
    }

    return SessionMapper.toDomain(inserted);
  }

  public async findByTokenHash(tokenHash: string): Promise<Session | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db.select().from(sessions).where(eq(sessions.tokenHash, tokenHash)).limit(1);

    return row ? SessionMapper.toDomain(row) : null;
  }

  public async touchLastSeen(sessionId: string, seenAt: Date): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.update(sessions).set({ lastSeenAt: seenAt }).where(eq(sessions.id, sessionId));
  }

  public async deleteById(sessionId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.delete(sessions).where(eq(sessions.id, sessionId));
  }

  public async deleteByTokenHash(tokenHash: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
  }

  public async deleteAllByUserId(userId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.delete(sessions).where(eq(sessions.userId, userId));
  }

  public async deleteExpired(now: Date, idleCutoff: Date): Promise<number> {
    const db = this.unitOfWork.getExecutor();
    const deleted = await db
      .delete(sessions)
      .where(or(lte(sessions.expiresAt, now), lt(sessions.lastSeenAt, idleCutoff)))
      .returning({ id: sessions.id });
    return deleted.length;
  }
}
