import { describe, expect, it, vi } from 'vitest';
import { DependencyHealthMonitor } from './dependencyHealthMonitor.js';
import { OperationalObservabilityService } from './observabilityService.js';
import { sanitizeOperationalMessage, stripUrlQuery } from './sanitization.js';
import { sanitizeSentryEvent, type ErrorTracker } from './sentryErrorTracker.js';
import { resolveWebhookFormat, WebhookAlertSender } from './webhookAlertSender.js';

describe('Operational Observability — Sanitization & WebhookAlertSender', () => {
  it('redacts connection-string credentials, emails, bearer tokens, and query strings from operational messages', () => {
    const raw =
      'Failed connecting postgresql://bianchi_prod:SuperSecret123@db.internal:5432/fin for alice@example.com with Authorization: Bearer secret-jwt-token at https://finance.example.com/transactions?search=aluguel&token=abc';

    const sanitized = sanitizeOperationalMessage(raw);

    expect(sanitized).not.toContain('SuperSecret123');
    expect(sanitized).not.toContain('bianchi_prod');
    expect(sanitized).not.toContain('alice@example.com');
    expect(sanitized).not.toContain('secret-jwt-token');
    expect(sanitized).not.toContain('search=aluguel');
    expect(sanitized).toContain('postgresql://[REDACTED]@db.internal:5432/fin');
    expect(sanitized).toContain('[REDACTED_EMAIL]');
    expect(sanitized).toContain('Bearer [REDACTED]');
    expect(sanitized).toContain('https://finance.example.com/transactions');

    expect(stripUrlQuery('/transactions?search=mercado&page=2')).toBe('/transactions');
    expect(stripUrlQuery('/health')).toBe('/health');
  });

  it('auto-detects webhook provider formats and sends sanitized payloads with optional Bearer token', async () => {
    expect(resolveWebhookFormat('https://discord.com/api/webhooks/123/abc', 'auto')).toBe('discord');
    expect(resolveWebhookFormat('https://hooks.slack.com/services/T00/B00/XXX', 'auto')).toBe('slack');
    expect(resolveWebhookFormat('https://ntfy.sh/bianchi-alerts', 'auto')).toBe('ntfy');
    expect(resolveWebhookFormat('https://alerts.internal/hook', 'auto')).toBe('generic');
    expect(resolveWebhookFormat('https://alerts.internal/hook', 'ntfy')).toBe('ntfy');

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

    // Network failure must be absorbed via onDeliveryError and not reject
    fetchMock.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await expect(
      sender.send({
        event: 'dependency_down',
        severity: 'critical',
        title: 'Storage fora',
        summary: 'MinIO down',
      }),
    ).resolves.toBeUndefined();
    expect(deliveryErrors).toHaveLength(1);
  });

  it('strips cookies, auth headers, body data, query strings, user PII, and credentials in Sentry beforeSend sanitizer', () => {
    const cleaned = sanitizeSentryEvent({
      message: 'DB failure postgresql://prod:pw123@postgres:5432/fin for user@example.com',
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

  it('DependencyHealthMonitor alerts on up->down transition, avoids spam while down, and alerts on down->up recovery', async () => {
    const sentAlerts: Array<{ event: string; severity: string; title: string; dedupeKey?: string }> = [];
    const trackedErrors: Array<{ error: unknown; component?: string }> = [];

    const errorTracker: ErrorTracker = {
      captureException: (error, context) => {
        trackedErrors.push({ error, component: context?.component });
      },
      flush: async () => undefined,
      close: async () => undefined,
    };

    const webhookFetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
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

    // 2. Storage drops -> critical alert + error tracked
    currentState = { database: true, storage: false };
    await monitor.checkOnce();
    expect(sentAlerts).toHaveLength(1);
    expect(sentAlerts[0]).toMatchObject({ event: 'dependency_down', severity: 'critical' });
    expect(trackedErrors).toHaveLength(1);

    // 3. Storage still down -> no duplicate alert
    await monitor.checkOnce();
    expect(sentAlerts).toHaveLength(1);

    // 4. Storage recovers -> info recovery alert
    currentState = { database: true, storage: true };
    await monitor.checkOnce();
    expect(sentAlerts).toHaveLength(2);
    expect(sentAlerts[1]).toMatchObject({ event: 'dependency_recovered', severity: 'info' });
  });
});
