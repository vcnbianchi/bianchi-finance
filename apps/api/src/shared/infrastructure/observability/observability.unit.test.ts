import { describe, expect, it, vi } from 'vitest';
import { DependencyHealthMonitor } from './dependencyHealthMonitor.js';
import { OperationalObservabilityService } from './observabilityService.js';
import { sanitizeOperationalMessage, stripUrlQuery } from './sanitization.js';
import { sanitizeSentryEvent, type ErrorTracker } from './sentryErrorTracker.js';
import { resolveWebhookFormat, WebhookAlertSender } from './webhookAlertSender.js';

describe('Operational Observability — Sanitization & WebhookAlertSender', () => {
  it('redacts connection-string credentials, emails, auth tokens, Cookie headers, JSON secrets, SQL dumps, and query strings', () => {
    const raw = [
      'Failed connecting postgresql://bianchi_prod:SuperSecret123@db.internal:5432/fin',
      'for alice@example.com with Authorization: Bearer secret-jwt-token',
      'and Authorization: Basic dXNlcjpwYXNz',
      'Cookie: lang=pt; bianchi_session=raw-session-token',
      'payload={"password":"p1","amountCents":98500,"description":"Salario confidencial"}',
      'at https://finance.example.com/transactions?search=aluguel&token=abc',
      'Failed query: select * from transactions where description = $1\nparams: ["Aluguel", 250000]',
    ].join('\n');

    const sanitized = sanitizeOperationalMessage(raw, 1_500);

    expect(sanitized).not.toContain('SuperSecret123');
    expect(sanitized).not.toContain('bianchi_prod');
    expect(sanitized).not.toContain('alice@example.com');
    expect(sanitized).not.toContain('secret-jwt-token');
    expect(sanitized).not.toContain('dXNlcjpwYXNz');
    expect(sanitized).not.toContain('raw-session-token');
    expect(sanitized).not.toContain('p1');
    expect(sanitized).not.toContain('98500');
    expect(sanitized).not.toContain('Salario confidencial');
    expect(sanitized).not.toContain('search=aluguel');
    expect(sanitized).not.toContain('Aluguel');
    expect(sanitized).toContain('postgresql://[REDACTED]@db.internal:5432/fin');
    expect(sanitized).toContain('[REDACTED_EMAIL]');
    expect(sanitized).toContain('Bearer [REDACTED]');
    expect(sanitized).toContain('Basic [REDACTED]');
    expect(sanitized).toContain('Failed query: [REDACTED_SQL]');
    expect(sanitized).toContain('https://finance.example.com/transactions');

    expect(stripUrlQuery('/transactions?search=mercado&page=2')).toBe('/transactions');
    expect(stripUrlQuery('/health')).toBe('/health');
  });

  it('auto-detects webhook provider formats (including Gotify) and sends sanitized payloads with provider auth headers', async () => {
    expect(resolveWebhookFormat('https://discord.com/api/webhooks/123/abc', 'auto')).toBe('discord');
    expect(resolveWebhookFormat('https://hooks.slack.com/services/T00/B00/XXX', 'auto')).toBe('slack');
    expect(resolveWebhookFormat('https://ntfy.sh/bianchi-alerts', 'auto')).toBe('ntfy');
    expect(resolveWebhookFormat('https://gotify.internal/message?token=abc', 'auto')).toBe('gotify');
    expect(resolveWebhookFormat('https://alerts.internal/hook', 'auto')).toBe('generic');
    expect(resolveWebhookFormat('https://alerts.internal/hook', 'ntfy')).toBe('ntfy');
    expect(resolveWebhookFormat('https://gotify.internal/message', 'gotify')).toBe('gotify');

    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init: init ?? {} });
      return new Response('ok', { status: 200 });
    });

    const discordSender = new WebhookAlertSender({
      url: 'https://discord.com/api/webhooks/123/abc',
      format: 'auto',
      environment: 'production',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await discordSender.send({
      event: 'dependency_down',
      severity: 'critical',
      title: 'Banco de dados indisponível',
      summary: 'postgresql://user:secret@postgres:5432/db refused',
      metadata: { dependency: 'database' },
    });

    expect(calls).toHaveLength(1);
    const discordBody = JSON.parse(String(calls[0]!.init.body)) as {
      content: string;
      embeds: Array<{ title: string; description: string }>;
    };
    expect(discordBody.content).toContain('Banco de dados indisponível');
    expect(discordBody.embeds[0]!.description).not.toContain('secret');

    const ntfySender = new WebhookAlertSender({
      url: 'https://ntfy.internal/bianchi',
      format: 'ntfy',
      token: 'tk_ntfy_123',
      environment: 'production',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await ntfySender.send({
      event: 'backup_failed',
      severity: 'critical',
      title: 'Backup falhou',
      summary: 'Falha ao enviar para R2',
    });

    expect(calls).toHaveLength(2);
    const ntfyHeaders = calls[1]!.init.headers as Record<string, string>;
    expect(ntfyHeaders['Authorization']).toBe('Bearer tk_ntfy_123');
    expect(ntfyHeaders['Priority']).toBe('urgent');
    expect(String(calls[1]!.init.body)).toContain('Falha ao enviar para R2');

    const gotifySender = new WebhookAlertSender({
      url: 'https://gotify.internal/message',
      format: 'gotify',
      token: 'app_gotify_token',
      environment: 'production',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    await gotifySender.send({
      event: 'dependency_down',
      severity: 'critical',
      title: 'MinIO fora',
      summary: 'HeadBucket timeout',
      metadata: { dependency: 'storage' },
    });

    expect(calls).toHaveLength(3);
    const gotifyHeaders = calls[2]!.init.headers as Record<string, string>;
    const gotifyBody = JSON.parse(String(calls[2]!.init.body)) as {
      title: string;
      message: string;
      priority: number;
    };
    expect(gotifyHeaders['X-Gotify-Key']).toBe('app_gotify_token');
    expect(gotifyHeaders['Authorization']).toBeUndefined();
    expect(gotifyBody.title).toContain('MinIO fora');
    expect(gotifyBody.message).toContain('HeadBucket timeout');
    expect(gotifyBody.priority).toBe(8);
  });

  it('deduplicates repeated alerts within the cooldown window unless bypassCooldown is set, and never throws on network error', async () => {
    let nowMs = 1_000_000;
    const fetchMock = vi.fn(async () => new Response('ok', { status: 200 }));
    const deliveryErrors: unknown[] = [];

    const sender = new WebhookAlertSender({
      url: 'https://alerts.internal/hook',
      format: 'generic',
      environment: 'production',
      cooldownMs: 60_000,
      now: () => nowMs,
      fetchImpl: fetchMock as unknown as typeof fetch,
      onDeliveryError: (err) => deliveryErrors.push(err),
    });

    await sender.send({
      event: 'unhandled_server_error',
      severity: 'error',
      title: 'Erro 500',
      summary: 'Falha interna',
      dedupeKey: 'GET:/transactions:INTERNAL_ERROR',
    });
    await sender.send({
      event: 'unhandled_server_error',
      severity: 'error',
      title: 'Erro 500',
      summary: 'Falha interna',
      dedupeKey: 'GET:/transactions:INTERNAL_ERROR',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Bypass cooldown for state transitions
    await sender.send({
      event: 'unhandled_server_error',
      severity: 'error',
      title: 'Erro 500',
      summary: 'Falha interna',
      dedupeKey: 'GET:/transactions:INTERNAL_ERROR',
      bypassCooldown: true,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Advance past cooldown -> allowed again
    nowMs += 61_000;
    await sender.send({
      event: 'unhandled_server_error',
      severity: 'error',
      title: 'Erro 500',
      summary: 'Falha interna',
      dedupeKey: 'GET:/transactions:INTERNAL_ERROR',
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);

    // Network failure must be absorbed via onDeliveryError and return false without rejecting
    fetchMock.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await expect(
      sender.send({
        event: 'dependency_down',
        severity: 'critical',
        title: 'Storage fora',
        summary: 'MinIO down',
      }),
    ).resolves.toBe(false);
    expect(deliveryErrors).toHaveLength(1);
  });

  it('strips cookies, auth headers, body data, query strings, extra/unsafe contexts, user PII, and credentials in Sentry beforeSend sanitizer', () => {
    const cleaned = sanitizeSentryEvent({
      message: 'DB failure postgresql://prod:pw123@postgres:5432/fin for user@example.com',
      extra: { query: 'SELECT * FROM transactions', detail: 'Key (email)=(alice@example.com)' },
      contexts: {
        runtime: { name: 'node', version: '26.15.0' },
        db: { statement: 'INSERT INTO transactions VALUES (12345)' },
      },
      user: { id: 'u-1', email: 'user@example.com', ip_address: '203.0.113.5', username: 'alice' },
      request: {
        url: 'https://finance.example.com/transactions?search=aluguel',
        query_string: 'search=aluguel',
        cookies: { bianchi_session: 'raw-session-token' },
        data: { description: 'Salario secreto', amountCents: 123456 },
        headers: {
          authorization: 'Bearer secret',
          cookie: 'bianchi_session=raw-session-token',
          'x-csrf-token': 'csrf-123',
          'user-agent': 'Mozilla/5.0',
        },
      },
      exception: {
        values: [
          {
            type: 'Error',
            value: 'Connection failed postgresql://prod:pw123@postgres:5432/fin',
          },
        ],
      },
      breadcrumbs: [
        {
          message: 'Query https://finance.example.com/api?token=abc for user@example.com',
          data: { password: 'secret', url: 'https://finance.example.com/items?search=pix' },
        },
      ],
    });

    expect(cleaned).not.toBeNull();
    expect(cleaned?.message).not.toContain('pw123');
    expect(cleaned?.message).not.toContain('user@example.com');
    expect(cleaned?.extra).toBeUndefined();
    expect(cleaned?.contexts).toEqual({ runtime: { name: 'node', version: '26.15.0' } });
    expect(cleaned?.user).toEqual({ id: 'u-1' });
    expect(cleaned?.request?.cookies).toBeUndefined();
    expect(cleaned?.request?.data).toBeUndefined();
    expect(cleaned?.request?.query_string).toBeUndefined();
    expect(cleaned?.request?.url).toBe('https://finance.example.com/transactions');
    expect(cleaned?.request?.headers).toEqual({ 'user-agent': 'Mozilla/5.0' });
    expect(cleaned?.exception?.values?.[0]?.value).not.toContain('pw123');
    expect(cleaned?.breadcrumbs?.[0]?.message).not.toContain('user@example.com');
    expect(cleaned?.breadcrumbs?.[0]?.data).toBeUndefined();
  });

  it('DependencyHealthMonitor alerts on up->down transition, retries if webhook delivery fails transiently, avoids spam once delivered, and alerts on recovery', async () => {
    const sentAlerts: Array<{ event: string; severity: string; title: string }> = [];
    const trackedErrors: Array<{ error: unknown; component?: string }> = [];

    const errorTracker: ErrorTracker = {
      captureException: (error, context) => {
        trackedErrors.push({ error, component: context?.component });
      },
      close: async () => undefined,
    };

    let shouldFailNextWebhook = true;
    const webhookFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      if (shouldFailNextWebhook) {
        shouldFailNextWebhook = false;
        throw new Error('Transient DNS failure');
      }
      const payload = JSON.parse(String(init?.body)) as { event: string; severity: string; title: string };
      sentAlerts.push({ event: payload.event, severity: payload.severity, title: payload.title });
      return new Response('ok', { status: 200 });
    });

    const observability = new OperationalObservabilityService({
      webhookSender: new WebhookAlertSender({
        url: 'https://alerts.internal/hook',
        format: 'generic',
        fetchImpl: webhookFetch as unknown as typeof fetch,
      }),
      errorTracker,
    });

    let currentState = { database: true, storage: true };
    const monitor = new DependencyHealthMonitor({
      checkDependencies: async () => currentState,
      observability,
    });

    // 1. Healthy -> no alerts
    await monitor.checkOnce();
    expect(sentAlerts).toHaveLength(0);
    expect(trackedErrors).toHaveLength(0);

    // 2. Storage drops, webhook fails transiently -> error tracked once, down alert marked pending
    currentState = { database: true, storage: false };
    await monitor.checkOnce();
    expect(sentAlerts).toHaveLength(0);
    expect(trackedErrors).toHaveLength(1);

    // 3. Next tick while still down -> retries and delivers down alert (without duplicating errorTracker)
    await monitor.checkOnce();
    expect(sentAlerts).toHaveLength(1);
    expect(sentAlerts[0]).toMatchObject({ event: 'dependency_down', severity: 'critical' });
    expect(trackedErrors).toHaveLength(1);

    // 4. Subsequent tick while still down -> no spam now that alert was delivered
    await monitor.checkOnce();
    expect(sentAlerts).toHaveLength(1);

    // 5. Storage recovers -> info recovery alert
    currentState = { database: true, storage: true };
    await monitor.checkOnce();
    expect(sentAlerts).toHaveLength(2);
    expect(sentAlerts[1]).toMatchObject({ event: 'dependency_recovered', severity: 'info' });
  });
});
