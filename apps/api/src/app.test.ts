import { Writable } from 'node:stream';
import type { Pool } from 'pg';
import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { AUDIT_LOG_PORT, type AuditLogPort } from './modules/audit/index.js';
import { ERROR_CODES } from './shared/domain/errors/domainError.js';

function createFakePool(healthy: boolean): Pool {
  return {
    query: async () => {
      if (!healthy) {
        throw new Error('postgresql://secret-user:secret-pass@127.0.0.1:5432/db down');
      }
      return { rows: [{ '?column?': 1 }] };
    },
  } as unknown as Pool;
}

describe('Bianchi Finance NestJS API foundation (/health, errors, AuditModule, logger redaction)', () => {
  it('serves GET /health via NestJS HealthController and wires AuditModule DI', async () => {
    const app = await buildApp({
      pool: createFakePool(true),
      logLevel: 'silent',
    });

    const response = await app.inject({ method: 'GET', url: '/health' });
    const auditPort = app.get<AuditLogPort>(AUDIT_LOG_PORT);
    await app.close();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'ok',
      service: 'bianchi-finance-api',
      dependencies: { database: 'up' },
    });
    expect(typeof auditPort.record).toBe('function');
  });

  it('returns 503 degraded on GET /health without leaking credentials when DB query fails', async () => {
    const app = await buildApp({
      pool: createFakePool(false),
      logLevel: 'silent',
    });

    const response = await app.inject({ method: 'GET', url: '/health' });
    await app.close();

    expect(response.statusCode).toBe(503);
    expect(response.body).not.toContain('secret-pass');
    expect(response.body).not.toContain('stack');
    expect(response.json()).toMatchObject({
      status: 'degraded',
      dependencies: { database: 'down' },
    });
  });

  it('returns standardized 404 JSON with stable code and requestId on unknown routes (#15)', async () => {
    const app = await buildApp({
      pool: createFakePool(true),
      logLevel: 'silent',
    });

    const response = await app.inject({ method: 'GET', url: '/does-not-exist' });
    await app.close();

    expect(response.statusCode).toBe(404);
    const body = response.json();
    expect(body.code).toBe(ERROR_CODES.NOT_FOUND);
    expect(typeof body.error).toBe('string');
    expect(typeof body.requestId).toBe('string');
  });

  it('redacts sensitive fields through FastifyAdapter Pino logger', async () => {
    const lines: string[] = [];
    const memoryStream = new Writable({
      write(chunk, _encoding, callback) {
        lines.push(chunk.toString());
        callback();
      },
    });

    const app = await buildApp({
      pool: createFakePool(true),
      logLevel: 'info',
      logStream: memoryStream,
    });

    app.log.info(
      {
        email: 'alice@example.com',
        password: 'super-secret-password',
        token: 'session-token-123',
      },
      'NestJS redaction check',
    );
    await app.close();

    const output = lines.join('\n');
    expect(output).toContain('[REDACTED]');
    expect(output).not.toContain('alice@example.com');
    expect(output).not.toContain('super-secret-password');
    expect(output).not.toContain('session-token-123');
  });
});
