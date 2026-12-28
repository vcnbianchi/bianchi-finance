import { randomUUID } from 'node:crypto';
import { Session } from '../../domain/entities/session.js';
import type { SessionRepository } from '../../domain/repositories/sessionRepository.js';

export class InMemorySessionRepository implements SessionRepository {
  private readonly sessions = new Map<string, Session>();

  public async create(session: Session): Promise<Session> {
    const persisted = Session.reconstitute({
      id: session.id || randomUUID(),
      userId: session.userId,
      tokenHash: session.tokenHash,
      csrfTokenHash: session.csrfTokenHash,
      expiresAt: session.expiresAt,
      lastSeenAt: session.lastSeenAt,
      createdAt: session.createdAt,
    });
    this.sessions.set(persisted.id, persisted);
    return persisted;
  }

  public async findByTokenHash(tokenHash: string): Promise<Session | null> {
    for (const session of this.sessions.values()) {
      if (session.tokenHash === tokenHash) {
        return session;
      }
    }
    return null;
  }

  public async touchLastSeen(sessionId: string, seenAt: Date): Promise<void> {
    const existing = this.sessions.get(sessionId);
    if (!existing) return;
    this.sessions.set(
      sessionId,
      Session.reconstitute({
        id: existing.id,
        userId: existing.userId,
        tokenHash: existing.tokenHash,
        csrfTokenHash: existing.csrfTokenHash,
        expiresAt: existing.expiresAt,
        lastSeenAt: seenAt,
        createdAt: existing.createdAt,
      }),
    );
  }

  public async deleteById(sessionId: string): Promise<void> {
    this.sessions.delete(sessionId);
  }

  public async deleteByTokenHash(tokenHash: string): Promise<void> {
    for (const [id, session] of this.sessions.entries()) {
      if (session.tokenHash === tokenHash) {
        this.sessions.delete(id);
      }
    }
  }

  public async deleteAllByUserId(userId: string): Promise<void> {
    for (const [id, session] of this.sessions.entries()) {
      if (session.userId === userId) {
        this.sessions.delete(id);
      }
    }
  }

  public count(): number {
    return this.sessions.size;
  }
}
