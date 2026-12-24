import { Pool } from 'pg';
import { PassThrough } from 'node:stream';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../app.js';
import { sha256Hex } from './crypto.js';
import { CSRF_COOKIE_NAME, SESSION_COOKIE_NAME } from './sessionService.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_TEST_URL ??
  'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance_test';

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

describe('Identity & Access (SEC-01, SEC-02, CA-01)', () => {
  const pool = new Pool({
    connectionString: TEST_DATABASE_URL,
    connectionTimeoutMillis: 3000,
  });

  beforeEach(async () => {
    await pool.query('TRUNCATE TABLE sessions, users CASCADE');
  });

  afterAll(async () => {
    await pool.end();
  });

  it('rejects private route /auth/me without a valid session cookie (CA-01)', async () => {
    const app = await buildApp({ pool, logLevel: 'silent' });
    const response = await app.inject({ method: 'GET', url: '/auth/me' });
    await app.close();

    expect(response.statusCode).toBe(401);
  });

  it('registers a user with Argon2id hash, SHA-256 session hash, HttpOnly cookie, and neutral duplicate error', async () => {
    const app = await buildApp({ pool, logLevel: 'silent' });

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
    const body = registerRes.json();
    expect(body.user.email).toBe('alice@example.com');
    expect(body.user.name).toBe('Alice Bianchi');
    expect(body.user.passwordHash).toBeUndefined();
    expect(typeof body.csrfToken).toBe('string');

    const rawSetCookie = registerRes.headers['set-cookie'];
    const cookieList = Array.isArray(rawSetCookie) ? rawSetCookie : [rawSetCookie ?? ''];
    const sessionHeader = cookieList.find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`)) ?? '';
    expect(sessionHeader).toContain('HttpOnly');
    expect(sessionHeader).toContain('SameSite=Lax');

    const rawSessionToken = extractCookieValue(rawSetCookie, SESSION_COOKIE_NAME);
    const rawCsrfCookie = extractCookieValue(rawSetCookie, CSRF_COOKIE_NAME);
    expect(rawSessionToken).toBeTruthy();
    expect(rawCsrfCookie).toBe(body.csrfToken);

    // Verify PostgreSQL stores Argon2id hash and SHA-256 token hash (never raw password/token).
    const dbUser = await pool.query('SELECT password_hash FROM users WHERE email_normalized = $1', [
      'alice@example.com',
    ]);
    expect(dbUser.rows[0].password_hash).toMatch(/^\$argon2id\$/);
    expect(dbUser.rows[0].password_hash).not.toContain('SenhaSegura123!');

    const dbSession = await pool.query('SELECT token_hash, csrf_token_hash FROM sessions');
    expect(dbSession.rows).toHaveLength(1);
    expect(dbSession.rows[0].token_hash).toBe(sha256Hex(rawSessionToken!));
    expect(dbSession.rows[0].token_hash).not.toBe(rawSessionToken);

    // Duplicate registration returns neutral anti-enumeration error.
    const dupRes = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        name: 'Outra Alice',
        email: 'alice@example.com',
        password: 'OutraSenhaSegura123!',
      },
    });
    expect(dupRes.statusCode).toBe(400);
    expect(dupRes.json().error).toBe('Não foi possível concluir o cadastro com os dados informados.');

    await app.close();
  });

  it('rotates session on login, enforces CSRF on logout, and immediately revokes session in PostgreSQL', async () => {
    const app = await buildApp({
      pool,
      logLevel: 'silent',
      allowedOrigin: 'http://localhost:5173',
    });

    const reg = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        name: 'Bob Silva',
        email: 'bob@example.com',
        password: 'SenhaSuperForte99!',
      },
    });
    const firstToken = extractCookieValue(reg.headers['set-cookie'], SESSION_COOKIE_NAME)!;

    // Login rotates the previous session.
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

    // Old session token must be rejected immediately.
    const oldMe = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { cookie: `${SESSION_COOKIE_NAME}=${firstToken}` },
    });
    expect(oldMe.statusCode).toBe(401);

    // New session token works.
    const newMe = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { cookie: `${SESSION_COOKIE_NAME}=${secondToken}` },
    });
    expect(newMe.statusCode).toBe(200);
    expect(newMe.json().user.email).toBe('bob@example.com');

    // Logout without CSRF token fails with 403 (SEC-02).
    const logoutNoCsrf = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      headers: { cookie: `${SESSION_COOKIE_NAME}=${secondToken}` },
    });
    expect(logoutNoCsrf.statusCode).toBe(403);

    // Logout with wrong Origin fails with 403 (SEC-02).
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

    // Logout with valid CSRF token succeeds and deletes session from PostgreSQL.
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

    // Reusing the revoked cookie fails immediately with 401.
    const afterLogoutMe = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: { cookie: `${SESSION_COOKIE_NAME}=${secondToken}` },
    });
    expect(afterLogoutMe.statusCode).toBe(401);

    await app.close();
  });

  it('returns identical neutral error for unknown email and wrong password and enforces rate limiting', async () => {
    const app = await buildApp({
      pool,
      logLevel: 'silent',
      authRateLimitMax: 2,
      authRateLimitWindowMs: 60_000,
    });

    await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: {
        name: 'Clara',
        email: 'clara@example.com',
        password: 'SenhaSeguraClara1!',
      },
    });

    const unknownUserRes = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'naoexiste@example.com', password: 'QualquerPassword1!' },
    });
    const wrongPassRes = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'clara@example.com', password: 'SenhaErradaQualquer1!' },
    });

    expect(unknownUserRes.statusCode).toBe(401);
    expect(wrongPassRes.statusCode).toBe(401);
    expect(unknownUserRes.json().error).toBe('E-mail ou senha inválidos.');
    expect(wrongPassRes.json().error).toBe(unknownUserRes.json().error);

    // 3rd attempt exceeds max: 2 and returns 429.
    const rateLimitedRes = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'clara@example.com', password: 'SenhaErradaQualquer1!' },
    });
    expect(rateLimitedRes.statusCode).toBe(429);

    await app.close();
  });

  it('enforces PostgreSQL core CHECK constraints against non-Argon2id passwords', async () => {
    await expect(
      pool.query(
        `INSERT INTO users (name, email_normalized, password_hash) VALUES ('Teste', 'teste@example.com', 'plaintext_password')`,
      ),
    ).rejects.toThrow();
  });

  it('sets Secure cookie attribute when isProduction=true and never leaks password, email, or cookies in live login logs (SEC-01, SEC-09)', async () => {
    const logChunks: string[] = [];
    const logStream = new PassThrough();
    logStream.on('data', (chunk: Buffer) => logChunks.push(chunk.toString('utf8')));

    const app = await buildApp({
      pool,
      logLevel: 'info',
      logStream,
      isProduction: true,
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

    const setCookies = ([] as string[]).concat(regRes.headers['set-cookie'] ?? []);
    const sessionHeader = setCookies.find((h) => h.startsWith(`${SESSION_COOKIE_NAME}=`));
    const csrfHeader = setCookies.find((h) => h.startsWith(`${CSRF_COOKIE_NAME}=`));
    expect(sessionHeader).toContain('HttpOnly');
    expect(sessionHeader).toContain('SameSite=Lax');
    expect(sessionHeader).toContain('Secure');
    expect(csrfHeader).toContain('SameSite=Lax');
    expect(csrfHeader).toContain('Secure');

    const sessionToken = extractCookieValue(regRes.headers['set-cookie'], SESSION_COOKIE_NAME);

    const loginRes = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { cookie: `${SESSION_COOKIE_NAME}=${sessionToken}` },
      payload: {
        email: secretEmail,
        password: secretPassword,
      },
    });
    expect(loginRes.statusCode).toBe(200);
    const loginSetCookies = ([] as string[]).concat(loginRes.headers['set-cookie'] ?? []);
    expect(loginSetCookies.find((h) => h.startsWith(`${SESSION_COOKIE_NAME}=`))).toContain('Secure');

    await app.close();

    const capturedLogs = logChunks.join('\n');
    expect(capturedLogs.length).toBeGreaterThan(0);
    expect(capturedLogs).not.toContain(secretPassword);
    expect(capturedLogs).not.toContain(secretEmail);
    expect(capturedLogs).not.toContain(sessionToken);
  });
});
