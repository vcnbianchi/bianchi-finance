import { Writable } from 'node:stream';
import type { Pool } from 'pg';
import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { loadEnv } from './config/env.js';
import { isPrivateInternalEndpoint, parseTrustProxyConfig } from './config/networkUtils.js';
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

describe('Bianchi Finance NestJS API foundation (/health, Helmet, env validation, AuditModule, logger redaction)', () => {
  it('serves GET /health via NestJS HealthController with Helmet security headers and wires AuditModule DI', async () => {
    const app = await buildApp({
      pool: createFakePool(true),
      logLevel: 'silent',
    });

    const response = await app.inject({ method: 'GET', url: '/health' });
    const auditPort = app.get<AuditLogPort>(AUDIT_LOG_PORT);
    await app.close();

    expect(response.statusCode).toBe(200);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['referrer-policy']).toBe('no-referrer');
    expect(response.headers['content-security-policy']).toContain("default-src 'none'");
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
        newPassword: 'another-secret-password',
        token: 'session-token-123',
      },
      'NestJS redaction check',
    );
    await app.close();

    const output = lines.join('\n');
    expect(output).toContain('[REDACTED]');
    expect(output).not.toContain('alice@example.com');
    expect(output).not.toContain('super-secret-password');
    expect(output).not.toContain('another-secret-password');
    expect(output).not.toContain('session-token-123');
  });

  it('validates production env rules for internal MinIO HTTP, closed-by-default registration, SMTP fail-fast, and TRUST_PROXY (#6, #11)', () => {
    expect(isPrivateInternalEndpoint('http://minio:9000')).toBe(true);
    expect(isPrivateInternalEndpoint('http://127.0.0.1:9000')).toBe(true);
    expect(isPrivateInternalEndpoint('http://10.0.0.5:9000')).toBe(true);
    expect(isPrivateInternalEndpoint('http://s3.amazonaws.com')).toBe(false);
    expect(isPrivateInternalEndpoint('http://storage.example.com:9000')).toBe(false);

    const oneHop = parseTrustProxyConfig('1', true);
    expect(typeof oneHop).toBe('function');
    if (typeof oneHop === 'function') {
      expect(oneHop('127.0.0.1', 0)).toBe(true);
      expect(oneHop('203.0.113.10', 1)).toBe(false);
    }
    expect(parseTrustProxyConfig('loopback,uniquelocal', true)).toEqual(['loopback', 'uniquelocal']);
    expect(() => parseTrustProxyConfig('true', true)).toThrow(/TRUST_PROXY=true/);

    // Solo production mode: closed registration by default, no SMTP needed, internal http://minio:9000 allowed
    const soloProd = loadEnv({
      NODE_ENV: 'production',
      WEB_ORIGIN: 'https://finance.example.com',
      TRUST_PROXY: '1',
      DATABASE_URL: 'postgresql://bianchi_prod:StrongRandomPass123!@postgres:5432/bianchi_finance',
      S3_ENDPOINT: 'http://minio:9000',
      S3_ACCESS_KEY_ID: 'prod_minio_key',
      S3_SECRET_ACCESS_KEY: 'StrongMinioSecret123!',
    });
    expect(soloProd.registrationEnabled).toBe(false);
    expect(typeof soloProd.trustProxy).toBe('function');

    // Open registration in production WITHOUT SMTP must fail-fast
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        WEB_ORIGIN: 'https://finance.example.com',
        AUTH_REGISTRATION_ENABLED: 'true',
        DATABASE_URL: 'postgresql://bianchi_prod:StrongRandomPass123!@postgres:5432/bianchi_finance',
        S3_ENDPOINT: 'http://minio:9000',
        S3_ACCESS_KEY_ID: 'prod_minio_key',
        S3_SECRET_ACCESS_KEY: 'StrongMinioSecret123!',
      }),
    ).toThrow(/SMTP_HOST/);

    // Public S3 endpoint over HTTP in production must be rejected
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        WEB_ORIGIN: 'https://finance.example.com',
        DATABASE_URL: 'postgresql://bianchi_prod:StrongRandomPass123!@postgres:5432/bianchi_finance',
        S3_ENDPOINT: 'http://s3.public.example.com',
        S3_ACCESS_KEY_ID: 'prod_minio_key',
        S3_SECRET_ACCESS_KEY: 'StrongMinioSecret123!',
      }),
    ).toThrow(/HTTPS/);
  });
});
