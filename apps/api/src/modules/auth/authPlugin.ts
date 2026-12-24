import { PASSWORD_MIN_LENGTH, type AuthSessionResponse, type AuthUser } from '@bianchi-finance/shared';
import fastifyCookie from '@fastify/cookie';
import fastifyRateLimit from '@fastify/rate-limit';
import { eq } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { DatabaseClient } from '../../db/client.js';
import { users } from '../../db/schema.js';
import type { FileStoragePort } from '../documents/fileStoragePort.js';
import { seedDefaultCategories } from '../ledger/defaultCategories.js';
import { AccountDeletionError, deleteUserAccountPermanently } from './accountDeletionService.js';
import {
  hashPassword,
  normalizeEmail,
  sha256Hex,
  timingSafeEqualHex,
  verifyDummyPassword,
  verifyPassword,
} from './crypto.js';
import {
  CSRF_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  createSession,
  deleteSessionById,
  deleteSessionByToken,
  findActiveSession,
} from './sessionService.js';

declare module 'fastify' {
  interface FastifyRequest {
    authUser: AuthUser | null;
    authSession: { id: string; csrfTokenHash: string } | null;
  }
}

export interface AuthPluginOptions {
  db: DatabaseClient['db'];
  fileStorage: FileStoragePort;
  isProduction: boolean;
  allowedOrigin: string;
  authRateLimitMax?: number;
  authRateLimitWindowMs?: number;
  onUserRegistered?: (
    tx: Parameters<Parameters<DatabaseClient['db']['transaction']>[0]>[0],
    userId: string,
    emailNormalized: string,
  ) => Promise<void>;
}

const deleteAccountBodySchema = z.object({
  password: z.string().min(1, 'Informe sua senha atual para confirmar a exclusão da conta.').max(128),
});

const registerBodySchema = z.object({
  name: z.string().trim().min(2, 'Informe um nome com pelo menos 2 caracteres.').max(120),
  email: z.string().trim().email('Informe um e-mail válido.').max(254),
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, `A senha deve ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`)
    .max(128),
});

const loginBodySchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});

function setAuthCookies(
  reply: FastifyReply,
  sessionToken: string,
  csrfToken: string,
  isProduction: boolean,
): void {
  const maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000);

  reply.setCookie(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction,
    path: '/',
    maxAge: maxAgeSeconds,
  });

  reply.setCookie(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    sameSite: 'lax',
    secure: isProduction,
    path: '/',
    maxAge: maxAgeSeconds,
  });
}

function clearAuthCookies(reply: FastifyReply, isProduction: boolean): void {
  reply.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProduction,
    path: '/',
  });
  reply.clearCookie(CSRF_COOKIE_NAME, {
    httpOnly: false,
    sameSite: 'lax',
    secure: isProduction,
    path: '/',
  });
}

export function createRequireAuthHook(db: DatabaseClient['db']) {
  return async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const rawToken = request.cookies[SESSION_COOKIE_NAME];
    if (!rawToken) {
      return reply.status(401).send({ error: 'Autenticação necessária.' });
    }

    const active = await findActiveSession(db, rawToken);
    if (!active) {
      return reply.status(401).send({ error: 'Sessão inválida ou expirada.' });
    }

    request.authUser = active.user;
    request.authSession = {
      id: active.sessionId,
      csrfTokenHash: active.csrfTokenHash,
    };
  };
}

export function createRequireCsrfHook(allowedOrigin: string) {
  return async function requireCsrf(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const originHeader = request.headers.origin;
    if (originHeader && originHeader !== allowedOrigin) {
      return reply.status(403).send({ error: 'Origem da requisição não autorizada.' });
    }

    const session = request.authSession;
    const headerToken = request.headers['x-csrf-token'];

    if (!session || typeof headerToken !== 'string' || headerToken.length === 0) {
      return reply.status(403).send({ error: 'Token CSRF ausente ou inválido.' });
    }

    const candidateHash = sha256Hex(headerToken);
    if (!timingSafeEqualHex(candidateHash, session.csrfTokenHash)) {
      return reply.status(403).send({ error: 'Token CSRF ausente ou inválido.' });
    }
  };
}

export async function registerAuthModule(
  app: FastifyInstance,
  options: AuthPluginOptions,
): Promise<{
  requireAuth: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  requireCsrf: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
}> {
  await app.register(fastifyCookie);
  await app.register(fastifyRateLimit, {
    global: false,
    errorResponseBuilder: () => ({
      statusCode: 429,
      error: 'Muitas tentativas. Aguarde alguns instantes antes de tentar novamente.',
    }),
  });

  app.decorateRequest('authUser', null);
  app.decorateRequest('authSession', null);

  const requireAuth = createRequireAuthHook(options.db);
  const requireCsrf = createRequireCsrfHook(options.allowedOrigin);

  const authRateLimit = {
    max: options.authRateLimitMax ?? 10,
    timeWindow: options.authRateLimitWindowMs ?? 60_000,
  };

  app.post(
    '/auth/register',
    { config: { rateLimit: authRateLimit } },
    async (request, reply) => {
      const parsed = registerBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error: parsed.error.issues[0]?.message ?? 'Dados de cadastro inválidos.',
        });
      }

      const emailNormalized = normalizeEmail(parsed.data.email);
      const passwordHash = await hashPassword(parsed.data.password);

      try {
        const createdUser = await options.db.transaction(async (tx) => {
          const [inserted] = await tx
            .insert(users)
            .values({
              name: parsed.data.name,
              emailNormalized,
              passwordHash,
            })
            .returning({
              id: users.id,
              name: users.name,
              email: users.emailNormalized,
            });

          if (!inserted) {
            return null;
          }

          await seedDefaultCategories(tx, inserted.id);
          if (options.onUserRegistered) {
            await options.onUserRegistered(tx, inserted.id, emailNormalized);
          }
          return inserted;
        });

        if (!createdUser) {
          return reply.status(400).send({
            error: 'Não foi possível concluir o cadastro com os dados informados.',
          });
        }

        const session = await createSession(options.db, createdUser.id);
        setAuthCookies(reply, session.sessionToken, session.csrfToken, options.isProduction);

        const body: AuthSessionResponse = {
          user: createdUser,
          csrfToken: session.csrfToken,
        };
        return reply.status(201).send(body);
      } catch (error) {
        const errObj = typeof error === 'object' && error !== null ? (error as { code?: string; cause?: { code?: string } }) : undefined;
        const pgCode = errObj?.code ?? errObj?.cause?.code;

        if (pgCode === '23505') {
          // Neutral anti-enumeration message when e-mail already exists.
          return reply.status(400).send({
            error: 'Não foi possível concluir o cadastro com os dados informados.',
          });
        }
        throw error;
      }
    },
  );

  app.post(
    '/auth/login',
    { config: { rateLimit: authRateLimit } },
    async (request, reply) => {
      const parsed = loginBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(401).send({ error: 'E-mail ou senha inválidos.' });
      }

      const emailNormalized = normalizeEmail(parsed.data.email);
      const found = await options.db
        .select({
          id: users.id,
          name: users.name,
          email: users.emailNormalized,
          passwordHash: users.passwordHash,
        })
        .from(users)
        .where(eq(users.emailNormalized, emailNormalized))
        .limit(1);

      const user = found[0];
      if (!user) {
        await verifyDummyPassword(parsed.data.password);
        return reply.status(401).send({ error: 'E-mail ou senha inválidos.' });
      }

      const valid = await verifyPassword(user.passwordHash, parsed.data.password);
      if (!valid) {
        return reply.status(401).send({ error: 'E-mail ou senha inválidos.' });
      }

      // Rotate any previous session cookie to prevent session fixation.
      const previousToken = request.cookies[SESSION_COOKIE_NAME];
      if (previousToken) {
        await deleteSessionByToken(options.db, previousToken);
      }

      const session = await createSession(options.db, user.id);
      setAuthCookies(reply, session.sessionToken, session.csrfToken, options.isProduction);

      const body: AuthSessionResponse = {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
        },
        csrfToken: session.csrfToken,
      };
      return reply.status(200).send(body);
    },
  );

  app.post(
    '/auth/logout',
    { preHandler: [requireAuth, requireCsrf] },
    async (request, reply) => {
      if (request.authSession) {
        await deleteSessionById(options.db, request.authSession.id);
      }
      clearAuthCookies(reply, options.isProduction);
      return reply.status(204).send();
    },
  );

  app.get('/auth/me', { preHandler: [requireAuth] }, async (request, reply) => {
    return reply.status(200).send({ user: request.authUser });
  });

  app.post(
    '/auth/account/delete',
    { preHandler: [requireAuth, requireCsrf], config: { rateLimit: authRateLimit } },
    async (request, reply) => {
      const parsed = deleteAccountBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          error:
            parsed.error.issues[0]?.message ??
            'Informe sua senha atual para confirmar a exclusão da conta.',
        });
      }

      try {
        await deleteUserAccountPermanently(
          options.db,
          options.fileStorage,
          request.authUser!.id,
          parsed.data.password,
        );
        clearAuthCookies(reply, options.isProduction);
        return reply.status(204).send();
      } catch (error) {
        if (error instanceof AccountDeletionError) {
          return reply.status(error.statusCode).send({ error: error.message });
        }
        throw error;
      }
    },
  );

  return { requireAuth, requireCsrf };
}
