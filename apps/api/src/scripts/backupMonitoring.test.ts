import { describe, expect, it, vi } from 'vitest';
import { BackupMonitor, parseBackupMonitoringConfig, resolveHeartbeatMode } from './backupMonitoring.js';

describe('Backup Monitoring — Dead-Man Switch & Failure Alerts (#17)', () => {
  it('validates BACKUP_HEARTBEAT_URL and ALERT_WEBHOOK_URL HTTPS rules in production while allowing internal endpoints', () => {
    expect(parseBackupMonitoringConfig({}, 'production')).toMatchObject({
      heartbeatUrl: null,
      webhookUrl: null,
      sentryDsn: null,
    });

    expect(() =>
      parseBackupMonitoringConfig(
        {
          BACKUP_HEARTBEAT_URL: 'http://hc-ping.public.example.com/uuid-123',
        },
        'production',
      ),
    ).toThrow(/HTTPS/);

    expect(() =>
      parseBackupMonitoringConfig(
        {
          ALERT_WEBHOOK_URL: 'http://alerts.public.example.com/hook',
        },
        'production',
      ),
    ).toThrow(/HTTPS/);

    expect(() =>
      parseBackupMonitoringConfig(
        {
          BACKUP_HEARTBEAT_URL: 'ftp://ntfy/bianchi',
        },
        'production',
      ),
    ).toThrow(/http:\/\/ or https:\/\//);

    expect(() =>
      parseBackupMonitoringConfig(
        {
          ALERT_WEBHOOK_URL: 'file://localhost/etc/passwd',
        },
        'development',
      ),
    ).toThrow(/http:\/\/ or https:\/\//);

    const internalProd = parseBackupMonitoringConfig(
      {
        BACKUP_HEARTBEAT_URL: 'http://uptime-kuma:3001/api/push/abc123',
        ALERT_WEBHOOK_URL: 'http://ntfy:80/bianchi-backups',
        ALERT_WEBHOOK_FORMAT: 'ntfy',
      },
      'production',
    );
    expect(internalProd.heartbeatUrl).toBe('http://uptime-kuma:3001/api/push/abc123');
    expect(internalProd.heartbeatMode).toBe('uptime-kuma');
    expect(internalProd.webhookUrl).toBe('http://ntfy:80/bianchi-backups');
    expect(internalProd.webhookFormat).toBe('ntfy');

    expect(resolveHeartbeatMode('https://hc-ping.com/11111111-2222-3333-4444-555555555555', 'auto')).toBe(
      'healthchecks',
    );
    expect(resolveHeartbeatMode('https://status.example.com/api/push/token123', 'auto')).toBe('uptime-kuma');
  });

  it('pings /start and base URL on success in Healthchecks.io mode without sending sensitive data', async () => {
    const calls: Array<{ url: string; method: string; body?: string }> = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({
        url: String(input),
        method: init?.method ?? 'GET',
        body: init?.body ? String(init.body) : undefined,
      });
      return new Response('OK', { status: 200 });
    });

    const monitor = new BackupMonitor(
      {
        heartbeatUrl: 'https://hc-ping.com/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/?create=1',
        heartbeatMode: 'healthchecks',
        environment: 'production',
      },
      { fetchImpl: fetchMock as unknown as typeof fetch },
    );

    await monitor.notifyStart();
    const sent = await monitor.notifySuccess({
      durationMs: 1240,
      storageObjectCount: 5,
      offsiteUploaded: true,
    });
    await monitor.close();

    expect(sent).toBe(true);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual({
      url: 'https://hc-ping.com/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/start?create=1',
      method: 'GET',
      body: undefined,
    });
    expect(calls[1]?.url).toBe('https://hc-ping.com/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee?create=1');
    expect(calls[1]?.method).toBe('POST');
    expect(calls[1]?.body).toContain('objects=5');
    expect(calls[1]?.body).toContain('offsite=true');
  });

  it('pings /fail AND sends a sanitized critical webhook alert on backup failure without leaking secrets', async () => {
    const calls: Array<{ url: string; method: string; body?: string }> = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({
        url: String(input),
        method: init?.method ?? 'GET',
        body: init?.body ? String(init.body) : undefined,
      });
      return new Response('OK', { status: 200 });
    });

    const monitor = new BackupMonitor(
      {
        heartbeatUrl: 'https://hc-ping.com/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        heartbeatMode: 'healthchecks',
        webhookUrl: 'https://alerts.example.com/hook',
        webhookFormat: 'generic',
        environment: 'production',
      },
      { fetchImpl: fetchMock as unknown as typeof fetch },
    );

    await monitor.notifyFailure(
      new Error('pg_dump failed for postgresql://bianchi_prod:TopSecretPass@postgres:5432/bianchi_finance'),
    );

    expect(calls).toHaveLength(2);
    expect(calls[0]?.url).toBe('https://hc-ping.com/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/fail');
    expect(calls[0]?.method).toBe('POST');
    expect(calls[0]?.body).not.toContain('TopSecretPass');
    expect(calls[0]?.body).toContain('postgresql://[REDACTED]@postgres:5432/bianchi_finance');

    expect(calls[1]?.url).toBe('https://alerts.example.com/hook');
    expect(calls[1]?.method).toBe('POST');
    const webhookBody = JSON.parse(calls[1]!.body!) as { event: string; severity: string; summary: string };
    expect(webhookBody.event).toBe('backup_failed');
    expect(webhookBody.severity).toBe('critical');
    expect(webhookBody.summary).not.toContain('TopSecretPass');
  });

  it('supports Uptime Kuma Push Monitor URLs for success and failure and absorbs monitor network errors', async () => {
    const calls: string[] = [];
    const warnings: unknown[] = [];
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      calls.push(String(input));
      return new Response('{"ok":true}', { status: 200 });
    });

    const monitor = new BackupMonitor(
      {
        heartbeatUrl: 'https://status.example.com/api/push/abc123',
        heartbeatMode: 'uptime-kuma',
        environment: 'production',
      },
      {
        fetchImpl: fetchMock as unknown as typeof fetch,
        onWarning: (msg) => warnings.push(msg),
      },
    );

    // Uptime Kuma does not use /start
    await monitor.notifyStart();
    expect(calls).toHaveLength(0);

    await monitor.notifySuccess({ durationMs: 420, storageObjectCount: 2, offsiteUploaded: false });
    expect(calls[0]).toContain('https://status.example.com/api/push/abc123?');
    expect(calls[0]).toContain('status=up');
    expect(calls[0]).toContain('ping=420');

    await monitor.notifyFailure(new Error('Disk full on /tmp/backups'));
    expect(calls[1]).toContain('status=down');
    expect(calls[1]).toContain('Disk+full');

    // Network failure on heartbeat must not reject
    fetchMock.mockRejectedValueOnce(new Error('ETIMEDOUT'));
    await expect(
      monitor.notifySuccess({ durationMs: 100, storageObjectCount: 0, offsiteUploaded: false }),
    ).resolves.toBe(false);
    expect(warnings.length).toBeGreaterThan(0);
  });
});
