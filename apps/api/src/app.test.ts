import { Writable } from 'node:stream';
import { Pool } from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_TEST_URL ??
  'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance_test';

describe('API foundation (/health and logger redaction)', () => {
  const pool = new Pool({
    connectionString: TEST_DATABASE_URL,
    connectionTimeoutMillis: 3000,
  });

  afterAll(async () => {
    await pool.end();
  });

  it('returns 200 and database up when PostgreSQL is reachable', async () => {
    const app = await buildApp({ pool, logLevel: 'silent' });
    const response = await app.inject({ method: 'GET', url: '/health' });
    await app.close();

    expect(response.statusCode).toBe(200);
    const payload = response.json();
    expect(payload.status).toBe('ok');
    expect(payload.service).toBe('bianchi-finance-api');
    expect(payload.dependencies.database).toBe('up');
    expect(typeof payload.timestamp).toBe('string');
  });

  it('returns 503 cleanly without stack trace when PostgreSQL is unreachable', async () => {
    const brokenPool = new Pool({
      connectionString: 'postgresql://invalid:invalid@127.0.0.1:59999/nope',
      connectionTimeoutMillis: 500,
    });
    const app = await buildApp({ pool: brokenPool, logLevel: 'silent' });

    const response = await app.inject({ method: 'GET', url: '/health' });
    await app.close();
    await brokenPool.end();

    expect(response.statusCode).toBe(503);
    const rawBody = response.body;
    expect(rawBody).not.toContain('stack');
    expect(rawBody).not.toContain('invalid:invalid');
    expect(response.json()).toMatchObject({
      status: 'degraded',
      dependencies: { database: 'down' },
    });
  });

  it('redacts sensitive fields, email, and headers from structured logs (SEC-09)', async () => {
    const lines: string[] = [];
    const memoryStream = new Writable({
      write(chunk, _encoding, callback) {
        lines.push(chunk.toString());
        callback();
      },
    });

    const app = await buildApp({ pool, logLevel: 'info', logStream: memoryStream });
    app.log.info(
      {
        email: 'alice@example.com',
        password: 'super-secret-password',
        token: 'session-token-123',
        nested: { secret: 'api-secret-xyz', cookie: 'sid=abc', email: 'bob@example.com' },
        req: {
          headers: {
            authorization: 'Bearer top-secret',
            cookie: 'session=raw-cookie-value',
          },
        },
      },
      'Sensitive log test',
    );
    await app.close();

    const output = lines.join('\n');
    expect(output).toContain('[REDACTED]');
    expect(output).not.toContain('alice@example.com');
    expect(output).not.toContain('bob@example.com');
    expect(output).not.toContain('super-secret-password');
    expect(output).not.toContain('session-token-123');
    expect(output).not.toContain('api-secret-xyz');
    expect(output).not.toContain('sid=abc');
    expect(output).not.toContain('Bearer top-secret');
    expect(output).not.toContain('raw-cookie-value');
  });
});
