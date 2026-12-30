import { Writable } from 'node:stream';
import type { Pool } from 'pg';
import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { loadEnv } from './config/env.js';
import { isPrivateInternalEndpoint, parseTrustProxyConfig } from './config/networkUtils.js';
import { extractRuntimeRoleFromUrls } from './db/rlsRole.js';
import { AUDIT_LOG_PORT, type AuditLogPort } from './modules/audit/index.js';
import type { FileStoragePort } from './modules/imported-documents/index.js';
import type { ObservabilityPort, ServerErrorReportInput } from './shared/application/ports/observabilityPort.js';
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

function createFakeStorage(healthy: boolean, mode: 'boolean' | 'throw' = 'boolean'): FileStoragePort {
  return {
    putObject: async () => undefined,
    getObject: async () => null,
    deleteObject: async () => undefined,
    objectExists: async () => false,
    checkHealth: async () => {
      if (!healthy && mode === 'throw') {
        throw new Error('http://minio-secret-user:minio-secret-pass@minio:9000 unreachable');
      }
      return healthy;
    },
  };
}

describe('Bianchi Finance NestJS API foundation (/health, Helmet, env validation, AuditModule, logger redaction)', () => {
  it('serves GET /health via NestJS HealthController with Helmet security headers and wires AuditModule DI', async () => {
    const app = await buildApp({
      pool: createFakePool(true),
      fileStorage: createFakeStorage(true),
      logLevel: 'silent',
    });

    const response = await app.inject({ method: 'GET', url: '/health' });
    const healthzResponse = await app.inject({ method: 'GET', url: '/healthz' });
    const auditPort = app.get<AuditLogPort>(AUDIT_LOG_PORT);
    await app.close();

    expect(response.statusCode).toBe(200);
    expect(healthzResponse.statusCode).toBe(200);
    expect(healthzResponse.json()).toMatchObject({
      status: 'ok',
      dependencies: { database: 'up', storage: 'up' },
    });
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['referrer-policy']).toBe('no-referrer');
    expect(response.headers['content-security-policy']).toContain("default-src 'none'");
    expect(response.json()).toMatchObject({
      status: 'ok',
      service: 'bianchi-finance-api',
      dependencies: { database: 'up', storage: 'up' },
    });
    expect(typeof auditPort.record).toBe('function');
  });

  it('returns 503 degraded on GET /health without leaking credentials when DB query fails', async () => {
    const app = await buildApp({
      pool: createFakePool(false),
      fileStorage: createFakeStorage(true),
      logLevel: 'silent',
    });

    const response = await app.inject({ method: 'GET', url: '/health' });
    await app.close();

    expect(response.statusCode).toBe(503);
    expect(response.body).not.toContain('secret-pass');
    expect(response.body).not.toContain('stack');
    expect(response.json()).toMatchObject({
      status: 'degraded',
      dependencies: { database: 'down', storage: 'up' },
    });
  });

  it('returns 503 degraded on GET /health without leaking credentials when S3/MinIO storage fails', async () => {
    const app = await buildApp({
      pool: createFakePool(true),
      fileStorage: createFakeStorage(false, 'throw'),
      logLevel: 'silent',
    });

    const response = await app.inject({ method: 'GET', url: '/health' });
    await app.close();

    expect(response.statusCode).toBe(503);
    expect(response.body).not.toContain('minio-secret-pass');
    expect(response.body).not.toContain('stack');
    expect(response.json()).toMatchObject({
      status: 'degraded',
      dependencies: { database: 'up', storage: 'down' },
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

    // Solo production mode (e.g. Azure VM + Docker Compose): closed registration by default, no SMTP needed,
    // internal http://minio:9000 allowed, SSE unset by default for MinIO without KMS (#37)
    const soloProd = loadEnv({
      NODE_ENV: 'production',
      WEB_ORIGIN: 'https://finance.example.com',
      TRUST_PROXY: '1',
      DATABASE_URL: 'postgresql://bianchi_prod:StrongRandomPass123!@postgres:5432/bianchi_finance',
      OBJECT_STORAGE_ENDPOINT: 'http://minio:9000',
      OBJECT_STORAGE_ACCESS_KEY_ID: 'prod_minio_key',
      OBJECT_STORAGE_SECRET_ACCESS_KEY: 'StrongMinioSecret123!',
    });
    expect(soloProd.registrationEnabled).toBe(false);
    expect(soloProd.OBJECT_STORAGE_SERVER_SIDE_ENCRYPTION).toBeUndefined();
    expect(typeof soloProd.trustProxy).toBe('function');

    // Open registration in production WITHOUT SMTP must fail-fast
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        WEB_ORIGIN: 'https://finance.example.com',
        AUTH_REGISTRATION_ENABLED: 'true',
        DATABASE_URL: 'postgresql://bianchi_prod:StrongRandomPass123!@postgres:5432/bianchi_finance',
        OBJECT_STORAGE_ENDPOINT: 'http://minio:9000',
        OBJECT_STORAGE_ACCESS_KEY_ID: 'prod_minio_key',
        OBJECT_STORAGE_SECRET_ACCESS_KEY: 'StrongMinioSecret123!',
      }),
    ).toThrow(/SMTP_HOST/);

    // Public object storage endpoint over HTTP in production must be rejected
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        WEB_ORIGIN: 'https://finance.example.com',
        DATABASE_URL: 'postgresql://bianchi_prod:StrongRandomPass123!@postgres:5432/bianchi_finance',
        OBJECT_STORAGE_ENDPOINT: 'http://storage.public.example.com',
        OBJECT_STORAGE_ACCESS_KEY_ID: 'prod_minio_key',
        OBJECT_STORAGE_SECRET_ACCESS_KEY: 'StrongMinioSecret123!',
      }),
    ).toThrow(/OBJECT_STORAGE_ENDPOINT.*HTTPS/);

    // Default local MinIO credentials must be rejected in production even on internal endpoints
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        WEB_ORIGIN: 'https://finance.example.com',
        TRUST_PROXY: '1',
        DATABASE_URL: 'postgresql://bianchi_prod:StrongRandomPass123!@postgres:5432/bianchi_finance',
        OBJECT_STORAGE_ENDPOINT: 'http://minio:9000',
        OBJECT_STORAGE_ACCESS_KEY_ID: 'bianchi_minio',
        OBJECT_STORAGE_SECRET_ACCESS_KEY: 'StrongMinioSecret123!',
      }),
    ).toThrow(/OBJECT_STORAGE_ACCESS_KEY_ID/);

    // Observability env validation in production (#17): HTTPS or internal endpoints allowed; public HTTP rejected
    const prodObs = loadEnv({
      NODE_ENV: 'production',
      WEB_ORIGIN: 'https://finance.example.com',
      TRUST_PROXY: '1',
      DATABASE_URL: 'postgresql://bianchi_prod:StrongRandomPass123!@postgres:5432/bianchi_finance',
      OBJECT_STORAGE_ENDPOINT: 'http://minio:9000',
      OBJECT_STORAGE_ACCESS_KEY_ID: 'prod_minio_key',
      OBJECT_STORAGE_SECRET_ACCESS_KEY: 'StrongMinioSecret123!',
      ALERT_WEBHOOK_URL: 'http://ntfy:80/bianchi-alerts',
      ALERT_WEBHOOK_FORMAT: 'ntfy',
      ALERT_COOLDOWN_MS: '120000',
      HEALTH_MONITOR_INTERVAL_MS: '30000',
      SENTRY_DSN: 'https://public@o123.ingest.sentry.io/456',
    });
    expect(prodObs.ALERT_WEBHOOK_FORMAT).toBe('ntfy');
    expect(prodObs.ALERT_COOLDOWN_MS).toBe(120_000);
    expect(prodObs.HEALTH_MONITOR_INTERVAL_MS).toBe(30_000);
    expect(prodObs.SENTRY_DSN).toBe('https://public@o123.ingest.sentry.io/456');

    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        WEB_ORIGIN: 'https://finance.example.com',
        TRUST_PROXY: '1',
        DATABASE_URL: 'postgresql://bianchi_prod:StrongRandomPass123!@postgres:5432/bianchi_finance',
        OBJECT_STORAGE_ENDPOINT: 'http://minio:9000',
        OBJECT_STORAGE_ACCESS_KEY_ID: 'prod_minio_key',
        OBJECT_STORAGE_SECRET_ACCESS_KEY: 'StrongMinioSecret123!',
        ALERT_WEBHOOK_URL: 'http://alerts.public.example.com/hook',
      }),
    ).toThrow(/ALERT_WEBHOOK_URL.*HTTPS/);

    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        WEB_ORIGIN: 'https://finance.example.com',
        TRUST_PROXY: '1',
        DATABASE_URL: 'postgresql://bianchi_prod:StrongRandomPass123!@postgres:5432/bianchi_finance',
        OBJECT_STORAGE_ENDPOINT: 'http://minio:9000',
        OBJECT_STORAGE_ACCESS_KEY_ID: 'prod_minio_key',
        OBJECT_STORAGE_SECRET_ACCESS_KEY: 'StrongMinioSecret123!',
        ALERT_WEBHOOK_URL: 'ftp://ntfy/bianchi-alerts',
      }),
    ).toThrow(/http:\/\/ or https:\/\//);

    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        WEB_ORIGIN: 'https://finance.example.com',
        TRUST_PROXY: '1',
        DATABASE_URL: 'postgresql://bianchi_prod:StrongRandomPass123!@postgres:5432/bianchi_finance',
        OBJECT_STORAGE_ENDPOINT: 'http://minio:9000',
        OBJECT_STORAGE_ACCESS_KEY_ID: 'prod_minio_key',
        OBJECT_STORAGE_SECRET_ACCESS_KEY: 'StrongMinioSecret123!',
        SENTRY_DSN: 'http://public@sentry.public.example.com/1',
      }),
    ).toThrow(/SENTRY_DSN.*HTTPS/);

    // Runtime RLS role enforcement & credential validation (#23)
    expect(soloProd.enforceRlsRuntimeRole).toBe(true);
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        WEB_ORIGIN: 'https://finance.example.com',
        TRUST_PROXY: '1',
        DATABASE_URL: 'postgresql://bianchi_app:change_me_local_app_only@postgres:5432/bianchi_finance',
        OBJECT_STORAGE_ENDPOINT: 'http://minio:9000',
        OBJECT_STORAGE_ACCESS_KEY_ID: 'prod_minio_key',
        OBJECT_STORAGE_SECRET_ACCESS_KEY: 'StrongMinioSecret123!',
      }),
    ).toThrow(/DATABASE_URL/);

    expect(
      extractRuntimeRoleFromUrls({
        migrationUrl: 'postgresql://bianchi:adminpass@localhost:5432/bianchi_finance',
        runtimeUrl: 'postgresql://bianchi_app:apppass@localhost:5432/bianchi_finance',
      }),
    ).toEqual({
      roleName: 'bianchi_app',
      password: 'apppass',
      databaseName: 'bianchi_finance',
    });

    expect(
      extractRuntimeRoleFromUrls({
        migrationUrl: 'postgresql://bianchi:adminpass@localhost:5432/bianchi_finance',
        runtimeUrl: 'postgresql://bianchi:adminpass@localhost:5432/bianchi_finance',
      }),
    ).toBeNull();
  });

  it('reports unhandled 5xx errors to ObservabilityPort while ignoring 4xx client errors (#17)', async () => {
    const reported: ServerErrorReportInput[] = [];
    const observability: ObservabilityPort = {
      notifyAlert: async () => true,
      reportServerError: async (input) => {
        reported.push(input);
      },
    };

    const app = await buildApp({
      pool: createFakePool(false),
      fileStorage: createFakeStorage(true),
      observability,
      logLevel: 'silent',
    });

    // 404 client error must NOT trigger server error observability
    const notFound = await app.inject({ method: 'GET', url: '/unknown-route?search=secret' });
    expect(notFound.statusCode).toBe(404);
    expect(reported).toHaveLength(0);

    // 500 server error (failing DB query on login) MUST trigger observability with stripped query path
    const serverError = await app.inject({
      method: 'POST',
      url: '/auth/login?debug=sensitive',
      payload: { email: 'alice@example.com', password: 'SenhaSuperSegura123!' },
    });
    await app.close();

    expect(serverError.statusCode).toBe(500);
    expect(reported).toHaveLength(1);
    expect(reported[0]).toMatchObject({
      statusCode: 500,
      errorCode: ERROR_CODES.INTERNAL_ERROR,
      method: 'POST',
      path: '/auth/login',
    });
    expect(typeof reported[0]?.requestId).toBe('string');
  });
});
