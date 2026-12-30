import { PassThrough } from 'node:stream';
import { Pool } from 'pg';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import { ERROR_CODES, PUBLIC_DOMAIN_ERROR_CODES } from '../../shared/domain/errors/domainError.js';
import type { DomainEventBus } from '../../shared/domain/events/domainEvent.js';
import { DOMAIN_EVENT_BUS } from '../../shared/infrastructure/database/databaseTokens.js';
import { registerTestUser } from '../../test/testHelpers.js';
import {
  ACCOUNT_DELETION_REQUESTED_EVENT,
  CSRF_COOKIE_NAME,
  EMAIL_SENDER_PORT,
  EMAIL_VERIFIED_EVENT,
  InMemoryEmailSender,
  NoopEmailSender,
  SESSION_COOKIE_NAME,
  USER_REGISTERED_EVENT,
  type AccountDeletionRequestedEvent,
  type EmailVerifiedEvent,
  type UserRegisteredEvent,
} from './index.js';
import { CryptoTokenService } from './infrastructure/adapters/cryptoTokenService.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_TEST_URL ?? 'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance_test';

const tokenService = new CryptoTokenService();

function extractCookieValue(setCookieHeader: string | string[] | undefined, name: string): string | null {
  if (!setCookieHeader) return null;
  const headers = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  for (const header of headers) {
    const match = header.match(new RegExp(`^${name}=([^;]+)`));
    if (match?.[1]) {
      return decodeURIComponent(match[1]);
    }
  }
  return null;
}

describe('Auth Module — NestJS + PostgreSQL Integration (SEC-01, SEC-02, CA-01, #11, #15)', () => {
  const pool = new Pool({
    connectionString: TEST_DATABASE_URL,
    connectionTimeoutMillis: 3000,
  });

  beforeEach(async () => {
    await pool.query(
      'TRUNCATE TABLE transaction_shares, transactions, accounts, auth_action_tokens, sessions, users CASCADE',
    );
  });

  afterAll(async () => {
    await pool.end();
  });

  it('rejects private route /auth/me without a valid session cookie with stable error code (CA-01)', async () => {
    const app = await buildApp({ pool, logLevel: 'silent' });
    const response = await app.inject({ method: 'GET', url: '/auth/me' });
    await app.close();

    expect(response.statusCode).toBe(401);
    const body = response.json();
    expect(body.code).toBe('AUTH_REQUIRED');
    expect(typeof body.requestId).toBe('string');
  });

  it('exposes GET /auth/config and blocks POST /auth/register when registrationEnabled=false (#11)', async () => {
    const app = await buildApp({
      pool,
      logLevel: 'silent',
      registrationEnabled: false,
      emailSender: new NoopEmailSender(),
    });

    const configRes = await app.inject({ method: 'GET', url: '/auth/config' });
    expect(configRes.statusCode).toBe(200);
    expect(configRes.json()).toEqual({
      registrationEnabled: false,
      emailDeliveryConfigured: false,
    });

    const regRes = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        name: 'Bloqueado',
        email: 'blocked@example.com',
        password: 'SenhaSegura123!',
      },
    });
    expect(regRes.statusCode).toBe(403);
    expect(regRes.json().code).toBe(PUBLIC_DOMAIN_ERROR_CODES.REGISTRATION_CLOSED);

    await app.close();
  });

  it('registers with Argon2id hash, requires e-mail verification before login, hashes action tokens with SHA-256, and returns neutral duplicate response', async () => {
    const emailSender = new InMemoryEmailSender();
    const app = await buildApp({ pool, emailSender, logLevel: 'silent' });
    const eventBus = app.get<DomainEventBus>(DOMAIN_EVENT_BUS);
    const registeredEvents: UserRegisteredEvent[] = [];
    const verifiedEvents: EmailVerifiedEvent[] = [];
    eventBus.subscribe<UserRegisteredEvent>(USER_REGISTERED_EVENT, async (event) => {
      registeredEvents.push(event);
    });
    eventBus.subscribe<EmailVerifiedEvent>(EMAIL_VERIFIED_EVENT, async (event) => {
      verifiedEvents.push(event);
    });

    const registerRes = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        name: 'Alice Bianchi',
        email: 'Alice@Example.com',
        password: 'SenhaSegura123!',
      },
    });

    expect(registerRes.statusCode).toBe(201);
    expect(registerRes.headers['set-cookie']).toBeUndefined();
    expect(registerRes.json().requiresEmailVerification).toBe(true);
    expect(registeredEvents).toHaveLength(1);
    expect(verifiedEvents).toHaveLength(0);

    const dbUser = await pool.query('SELECT password_hash, email_verified_at FROM users WHERE email_normalized = $1', [
      'alice@example.com',
    ]);
    expect(dbUser.rows[0].password_hash).toMatch(/^\$argon2id\$/);
    expect(dbUser.rows[0].email_verified_at).toBeNull();

    const verificationToken = emailSender.extractLastTokenFor('alice@example.com', 'verify-email');
    expect(verificationToken).toBeTruthy();

    const dbTokens = await pool.query('SELECT token_hash, purpose, consumed_at FROM auth_action_tokens');
    expect(dbTokens.rows).toHaveLength(1);
    expect(dbTokens.rows[0].purpose).toBe('email_verification');
    expect(dbTokens.rows[0].token_hash).toBe(tokenService.sha256Hex(verificationToken!));
    expect(dbTokens.rows[0].token_hash).not.toBe(verificationToken);

    // Duplicate registration returns identical neutral 201 (anti-enumeration)
    const dupRes = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        name: 'Outra Alice',
        email: 'alice@example.com',
        password: 'OutraSenhaSegura123!',
      },
    });
    expect(dupRes.statusCode).toBe(201);
    expect(dupRes.json()).toEqual(registerRes.json());

    // Login before verification fails with 403 EMAIL_NOT_VERIFIED
    const preVerifyLogin = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: {
        email: 'alice@example.com',
        password: 'SenhaSegura123!',
      },
    });
    expect(preVerifyLogin.statusCode).toBe(403);
    expect(preVerifyLogin.json().code).toBe(PUBLIC_DOMAIN_ERROR_CODES.EMAIL_NOT_VERIFIED);

    // Verify e-mail
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/auth/verify-email',
      payload: { token: verificationToken },
    });
    expect(verifyRes.statusCode).toBe(200);
    expect(verifiedEvents).toHaveLength(1);

    // Login after verification succeeds with HttpOnly session cookie
    const loginRes = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: {
        email: 'alice@example.com',
        password: 'SenhaSegura123!',
      },
    });
    expect(loginRes.statusCode).toBe(200);
    const rawSetCookie = loginRes.headers['set-cookie'];
    const cookieList = Array.isArray(rawSetCookie) ? rawSetCookie : [rawSetCookie ?? ''];
    const sessionHeader = cookieList.find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`)) ?? '';
    expect(sessionHeader).toContain('HttpOnly');
    expect(sessionHeader).toContain('SameSite=Lax');

    const rawSessionToken = extractCookieValue(rawSetCookie, SESSION_COOKIE_NAME);
    const rawCsrfCookie = extractCookieValue(rawSetCookie, CSRF_COOKIE_NAME);
    expect(rawSessionToken).toBeTruthy();
    expect(rawCsrfCookie).toBe(loginRes.json().csrfToken);

    const dbSession = await pool.query('SELECT token_hash, csrf_token_hash FROM sessions');
    expect(dbSession.rows).toHaveLength(1);
    expect(dbSession.rows[0].token_hash).toBe(tokenService.sha256Hex(rawSessionToken!));

    await app.close();
  });

  it('prevents Share Invitation hijacking until the invited e-mail is actually verified (ADR-0010)', async () => {
    const emailSender = new InMemoryEmailSender();
    const app = await buildApp({ pool, emailSender, logLevel: 'silent' });

    const owner = await registerTestUser(app, 'Owner Alice', 'owner@example.com');
    const accRes = await app.inject({
      method: 'POST',
      url: '/accounts',
      headers: owner.mutationHeaders,
      payload: { name: 'Conta Corrente', type: 'checking', initialBalanceCents: 100000 },
    });
    const accountId = accRes.json().account.id as string;

    const txRes = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: owner.mutationHeaders,
      payload: {
        type: 'expense',
        description: 'Jantar Compartilhado',
        amountCents: 10000,
        occurredOn: '2026-12-20',
        financialAccountId: accountId,
      },
    });
    const txId = txRes.json().transaction.id as string;

    // Owner invites victim@example.com (not yet registered)
    const shareRes = await app.inject({
      method: 'POST',
      url: `/transactions/${txId}/share`,
      headers: owner.mutationHeaders,
      payload: {
        splitRule: 'equal',
        ownerShareAmountCents: 5000,
        participants: [
          {
            email: 'victim@example.com',
            role: 'viewer',
            visibilityScope: 'full',
            shareAmountCents: 5000,
          },
        ],
      },
    });
    expect(shareRes.statusCode).toBe(201);

    // Someone registers victim@example.com WITHOUT verifying e-mail
    const unverifiedReg = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { name: 'Unverified Attacker', email: 'victim@example.com', password: 'SenhaSuperSegura123!' },
    });
    expect(unverifiedReg.statusCode).toBe(201);

    // Pending share MUST still have participant_user_id IS NULL!
    const beforeVerify = await pool.query(
      'SELECT participant_user_id FROM transaction_shares WHERE invited_email_normalized = $1',
      ['victim@example.com'],
    );
    expect(beforeVerify.rows[0].participant_user_id).toBeNull();

    // Once verified, pending share links to the verified user
    const token = emailSender.extractLastTokenFor('victim@example.com', 'verify-email')!;
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/auth/verify-email',
      payload: { token },
    });
    expect(verifyRes.statusCode).toBe(200);

    const afterVerify = await pool.query(
      'SELECT participant_user_id FROM transaction_shares WHERE invited_email_normalized = $1',
      ['victim@example.com'],
    );
    expect(afterVerify.rows[0].participant_user_id).toBeTruthy();

    await app.close();
  });

  it('completes forgot-password -> reset-password flow and revokes all active sessions in PostgreSQL (#11)', async () => {
    const emailSender = new InMemoryEmailSender();
    const app = await buildApp({ pool, emailSender, logLevel: 'silent' });

    const actor = await registerTestUser(app, 'Pedro Reset', 'pedro@example.com');
    const meBefore = await app.inject({ method: 'GET', url: '/auth/me', headers: { cookie: actor.cookie } });
    expect(meBefore.statusCode).toBe(200);

    const forgotRes = await app.inject({
      method: 'POST',
      url: '/auth/forgot-password',
      payload: { email: 'pedro@example.com' },
    });
    expect(forgotRes.statusCode).toBe(200);

    const resetToken = emailSender.extractLastTokenFor('pedro@example.com', 'reset-password');
    expect(resetToken).toBeTruthy();

    const resetRes = await app.inject({
      method: 'POST',
      url: '/auth/reset-password',
      payload: { token: resetToken, newPassword: 'NovaSenhaSuperSegura999!' },
    });
    expect(resetRes.statusCode).toBe(200);

    // Previous session must be invalidated immediately
    const meAfter = await app.inject({ method: 'GET', url: '/auth/me', headers: { cookie: actor.cookie } });
    expect(meAfter.statusCode).toBe(401);

    // Login with new password succeeds
    const loginNew = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'pedro@example.com', password: 'NovaSenhaSuperSegura999!' },
    });
    expect(loginNew.statusCode).toBe(200);

    await app.close();
  });

  it('rotates session on login, enforces CSRF on logout, and immediately revokes session in PostgreSQL', async () => {
    const app = await buildApp({
      pool,
      logLevel: 'silent',
      allowedOrigin: 'http://localhost:5173',
    });

    const actor = await registerTestUser(
      app,
      'Bob Silva',
      'bob@example.com',
      'http://localhost:5173',
      'SenhaSuperForte99!',
    );
    const firstToken = actor.cookie.replace(`${SESSION_COOKIE_NAME}=`, '');

    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: {
        cookie: `${SESSION_COOKIE_NAME}=${firstToken}`,
      },
      payload: {
        email: 'bob@example.com',
        password: 'SenhaSuperForte99!',
      },
    });
    expect(login.statusCode).toBe(200);
    const secondToken = extractCookieValue(login.headers['set-cookie'], SESSION_COOKIE_NAME)!;
    const secondCsrf = login.json().csrfToken as string;
    expect(secondToken).not.toBe(firstToken);

    const oldMe = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { cookie: `${SESSION_COOKIE_NAME}=${firstToken}` },
    });
    expect(oldMe.statusCode).toBe(401);

    const newMe = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { cookie: `${SESSION_COOKIE_NAME}=${secondToken}` },
    });
    expect(newMe.statusCode).toBe(200);
    expect(newMe.json().user.email).toBe('bob@example.com');

    const logoutNoCsrf = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: { cookie: `${SESSION_COOKIE_NAME}=${secondToken}` },
    });
    expect(logoutNoCsrf.statusCode).toBe(403);
    expect(logoutNoCsrf.json().code).toBe('INVALID_CSRF_TOKEN');

    const logoutWrongOrigin = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: {
        cookie: `${SESSION_COOKIE_NAME}=${secondToken}`,
        origin: 'https://evil.example',
        'x-csrf-token': secondCsrf,
      },
    });
    expect(logoutWrongOrigin.statusCode).toBe(403);
    expect(logoutWrongOrigin.json().code).toBe('INVALID_ORIGIN');

    const logoutOk = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: {
        cookie: `${SESSION_COOKIE_NAME}=${secondToken}`,
        origin: 'http://localhost:5173',
        'x-csrf-token': secondCsrf,
      },
    });
    expect(logoutOk.statusCode).toBe(204);

    const afterLogoutMe = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { cookie: `${SESSION_COOKIE_NAME}=${secondToken}` },
    });
    expect(afterLogoutMe.statusCode).toBe(401);

    await app.close();
  });

  it('enforces proxy-aware IP and per-account rate limiting behind TRUST_PROXY=1 (#11)', async () => {
    const app = await buildApp({
      pool,
      logLevel: 'silent',
      trustProxy: (_address, hop) => hop < 1,
      authRateLimitMax: 2,
      authRateLimitWindowMs: 60_000,
    });

    // Two failed attempts from IP 203.0.113.10 for user-a
    for (let i = 0; i < 2; i += 1) {
      const res = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'x-forwarded-for': '203.0.113.10' },
        payload: { email: `user-a-${i}@example.com`, password: 'WrongPassword1!' },
      });
      expect(res.statusCode).toBe(401);
    }

    // Third attempt from SAME forwarded IP is rate-limited
    const sameIpBlocked = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-forwarded-for': '203.0.113.10' },
      payload: { email: 'another@example.com', password: 'WrongPassword1!' },
    });
    expect(sameIpBlocked.statusCode).toBe(429);
    expect(sameIpBlocked.json().code).toBe(ERROR_CODES.RATE_LIMIT_EXCEEDED);

    // Different forwarded IP is NOT blocked (proving trustProxy separates client IPs)
    const otherIpAllowed = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-forwarded-for': '198.51.100.20' },
      payload: { email: 'target-victim@example.com', password: 'WrongPassword1!' },
    });
    expect(otherIpAllowed.statusCode).toBe(401);

    // Second IP targeting the SAME account email
    const otherIp2 = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-forwarded-for': '198.51.100.21' },
      payload: { email: 'target-victim@example.com', password: 'WrongPassword1!' },
    });
    expect(otherIp2.statusCode).toBe(401);

    // Third IP targeting the SAME account email is blocked by per-account bucket
    const accountBlocked = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-forwarded-for': '198.51.100.22' },
      payload: { email: 'target-victim@example.com', password: 'WrongPassword1!' },
    });
    expect(accountBlocked.statusCode).toBe(429);

    await app.close();
  });

  it('enforces auth, CSRF, password check, deletes user + sessions, and emits AccountDeletionRequestedEvent', async () => {
    const app = await buildApp({
      pool,
      logLevel: 'silent',
      allowedOrigin: 'http://localhost:5173',
    });
    const eventBus = app.get<DomainEventBus>(DOMAIN_EVENT_BUS);
    const deletionEvents: AccountDeletionRequestedEvent[] = [];
    eventBus.subscribe<AccountDeletionRequestedEvent>(ACCOUNT_DELETION_REQUESTED_EVENT, async (event) => {
      deletionEvents.push(event);
    });

    const actor = await registerTestUser(app, 'Diana', 'diana@example.com');

    const wrongPass = await app.inject({
      method: 'POST',
      url: '/auth/account/delete',
      headers: actor.mutationHeaders,
      payload: { password: 'WrongPassword!' },
    });
    expect(wrongPass.statusCode).toBe(401);
    expect(wrongPass.json().code).toBe('INVALID_PASSWORD');

    const ok = await app.inject({
      method: 'POST',
      url: '/auth/account/delete',
      headers: actor.mutationHeaders,
      payload: { password: 'SenhaSuperSegura123!' },
    });
    expect(ok.statusCode).toBe(204);
    expect(deletionEvents).toHaveLength(1);
    expect(deletionEvents[0]?.payload.userId).toBe(actor.user.id);

    const remainingUsers = await pool.query('SELECT id FROM users WHERE id = $1', [actor.user.id]);
    const remainingSessions = await pool.query('SELECT id FROM sessions WHERE user_id = $1', [actor.user.id]);
    expect(remainingUsers.rows).toHaveLength(0);
    expect(remainingSessions.rows).toHaveLength(0);

    await app.close();
  });

  it('sets Secure cookie + Helmet headers in production and never leaks secrets in live login logs (SEC-01, SEC-09, #6)', async () => {
    const logChunks: string[] = [];
    const logStream = new PassThrough();
    logStream.on('data', (chunk: Buffer) => logChunks.push(chunk.toString('utf8')));

    const app = await buildApp({
      pool,
      logLevel: 'info',
      logStream,
      isProduction: true,
      registrationEnabled: true,
    });

    const secretPassword = 'ProdSecretPassword999!';
    const secretEmail = 'prod.logger.check@example.com';

    const regRes = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        name: 'Prod Check',
        email: secretEmail,
        password: secretPassword,
      },
    });
    expect(regRes.statusCode).toBe(201);
    expect(regRes.headers['x-content-type-options']).toBe('nosniff');
    expect(regRes.headers['x-frame-options']).toBe('DENY');
    expect(regRes.headers['strict-transport-security']).toContain('max-age=');

    const sender = app.get<InMemoryEmailSender>(EMAIL_SENDER_PORT);
    const verifyToken = sender.extractLastTokenFor(secretEmail, 'verify-email')!;
    await app.inject({ method: 'POST', url: '/auth/verify-email', payload: { token: verifyToken } });

    const loginRes = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: {
        email: secretEmail,
        password: secretPassword,
      },
    });
    expect(loginRes.statusCode).toBe(200);
    const loginSetCookies = ([] as string[]).concat(loginRes.headers['set-cookie'] ?? []);
    const sessionHeader = loginSetCookies.find((h) => h.startsWith(`${SESSION_COOKIE_NAME}=`));
    const csrfHeader = loginSetCookies.find((h) => h.startsWith(`${CSRF_COOKIE_NAME}=`));
    expect(sessionHeader).toContain('HttpOnly');
    expect(sessionHeader).toContain('SameSite=Lax');
    expect(sessionHeader).toContain('Secure');
    expect(csrfHeader).toContain('SameSite=Lax');
    expect(csrfHeader).toContain('Secure');

    const sessionToken = extractCookieValue(loginRes.headers['set-cookie'], SESSION_COOKIE_NAME)!;

    await app.close();

    const capturedLogs = logChunks.join('\n');
    expect(capturedLogs.length).toBeGreaterThan(0);
    expect(capturedLogs).not.toContain(secretPassword);
    expect(capturedLogs).not.toContain(secretEmail);
    expect(capturedLogs).not.toContain(sessionToken);
    expect(capturedLogs).not.toContain(verifyToken);
  });

  it('persists and updates user timezone and defaultCurrencyCode via PATCH /auth/preferences (#20)', async () => {
    const app = await buildApp({
      pool,
      logLevel: 'silent',
    });

    const alice = await registerTestUser(app, 'Alice Prefs', 'alice-prefs@example.com');
    expect(alice.user.timezone).toBe('America/Sao_Paulo');
    expect(alice.user.defaultCurrencyCode).toBe('BRL');

    const badTz = await app.inject({
      method: 'PATCH',
      url: '/auth/preferences',
      headers: alice.mutationHeaders,
      payload: { timezone: 'Mars/Olympus' },
    });
    expect(badTz.statusCode).toBe(400);

    const updatedRes = await app.inject({
      method: 'PATCH',
      url: '/auth/preferences',
      headers: alice.mutationHeaders,
      payload: { timezone: 'Europe/Lisbon', defaultCurrencyCode: 'EUR' },
    });
    expect(updatedRes.statusCode).toBe(200);
    expect(updatedRes.json().user.timezone).toBe('Europe/Lisbon');
    expect(updatedRes.json().user.defaultCurrencyCode).toBe('EUR');

    const meRes = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { cookie: alice.cookie },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().user.timezone).toBe('Europe/Lisbon');
    expect(meRes.json().user.defaultCurrencyCode).toBe('EUR');

    await app.close();
  });
});
