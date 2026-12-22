import type { AuthUser } from '@bianchi-finance/shared';
import { and, eq, gt } from 'drizzle-orm';
import type { DatabaseClient } from '../../db/client.js';
import { sessions, users } from '../../db/schema.js';
import { generateOpaqueToken, sha256Hex } from './crypto.js';

export const SESSION_COOKIE_NAME = 'bf_session';
export const CSRF_COOKIE_NAME = 'bf_csrf';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days absolute
export const SESSION_IDLE_TIMEOUT_MS = 24 * 60 * 60 * 1000; // 24 hours inactivity

export interface CreatedSession {
  sessionId: string;
  sessionToken: string;
  csrfToken: string;
  expiresAt: Date;
}

export interface ActiveSessionContext {
  sessionId: string;
  csrfTokenHash: string;
  user: AuthUser;
}

export async function createSession(
  db: DatabaseClient['db'],
  userId: string,
): Promise<CreatedSession> {
  const sessionToken = generateOpaqueToken();
  const csrfToken = generateOpaqueToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);

  const [created] = await db
    .insert(sessions)
    .values({
      userId,
      tokenHash: sha256Hex(sessionToken),
      csrfTokenHash: sha256Hex(csrfToken),
      expiresAt,
      lastSeenAt: now,
      createdAt: now,
    })
    .returning({ id: sessions.id });

  if (!created) {
    throw new Error('Failed to persist session');
  }

  return {
    sessionId: created.id,
    sessionToken,
    csrfToken,
    expiresAt,
  };
}

export async function findActiveSession(
  db: DatabaseClient['db'],
  rawSessionToken: string,
): Promise<ActiveSessionContext | null> {
  const now = new Date();
  const tokenHash = sha256Hex(rawSessionToken);

  const rows = await db
    .select({
      sessionId: sessions.id,
      csrfTokenHash: sessions.csrfTokenHash,
      lastSeenAt: sessions.lastSeenAt,
      userId: users.id,
      userName: users.name,
      userEmail: users.emailNormalized,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
    .limit(1);

  const row = rows[0];
  if (!row) {
    return null;
  }

  if (now.getTime() - row.lastSeenAt.getTime() > SESSION_IDLE_TIMEOUT_MS) {
    await db.delete(sessions).where(eq(sessions.id, row.sessionId));
    return null;
  }

  await db.update(sessions).set({ lastSeenAt: now }).where(eq(sessions.id, row.sessionId));

  return {
    sessionId: row.sessionId,
    csrfTokenHash: row.csrfTokenHash,
    user: {
      id: row.userId,
      name: row.userName,
      email: row.userEmail,
    },
  };
}

export async function deleteSessionByToken(
  db: DatabaseClient['db'],
  rawSessionToken: string,
): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, sha256Hex(rawSessionToken)));
}

export async function deleteSessionById(
  db: DatabaseClient['db'],
  sessionId: string,
): Promise<void> {
  await db.delete(sessions).where(eq(sessions.id, sessionId));
}
