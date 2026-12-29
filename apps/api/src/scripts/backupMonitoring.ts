import { z } from 'zod';
import { isPrivateInternalEndpoint } from '../config/networkUtils.js';
import { createObservabilityFromEnv } from '../shared/infrastructure/observability/observabilityService.js';
import { sanitizeErrorSummary } from '../shared/infrastructure/observability/sanitization.js';
import {
  WEBHOOK_ALERT_FORMATS,
  WebhookAlertSender,
  type WebhookAlertFormat,
} from '../shared/infrastructure/observability/webhookAlertSender.js';
import type { ObservabilityPort } from '../shared/application/ports/observabilityPort.js';

export const BACKUP_HEARTBEAT_MODES = ['auto', 'healthchecks', 'uptime-kuma'] as const;
export type BackupHeartbeatMode = (typeof BACKUP_HEARTBEAT_MODES)[number];
export type ResolvedBackupHeartbeatMode = Exclude<BackupHeartbeatMode, 'auto'>;

const optionalUrlSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().url().optional(),
);

const optionalTrimmedString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().min(1).optional(),
);

const backupMonitoringEnvSchema = z.object({
  BACKUP_HEARTBEAT_URL: optionalUrlSchema,
  BACKUP_HEARTBEAT_MODE: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.enum(BACKUP_HEARTBEAT_MODES).default('auto'),
  ),
  ALERT_WEBHOOK_URL: optionalUrlSchema,
  ALERT_WEBHOOK_FORMAT: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.enum(WEBHOOK_ALERT_FORMATS).default('auto'),
  ),
  ALERT_WEBHOOK_TOKEN: optionalTrimmedString,
  SENTRY_DSN: optionalUrlSchema,
  SENTRY_ENVIRONMENT: optionalTrimmedString,
  SENTRY_RELEASE: optionalTrimmedString,
});

export interface BackupMonitoringConfig {
  heartbeatUrl: string | null;
  heartbeatMode: ResolvedBackupHeartbeatMode;
  webhookUrl: string | null;
  webhookFormat: WebhookAlertFormat;
  webhookToken?: string;
  sentryDsn: string | null;
  sentryRelease?: string;
  environment: string;
}

export interface BackupSuccessSummary {
  durationMs: number;
  storageObjectCount: number;
  offsiteUploaded: boolean;
}

export interface BackupMonitorOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  observability?: ObservabilityPort;
  onWarning?: (message: string, error?: unknown) => void;
}

const DEFAULT_HEARTBEAT_TIMEOUT_MS = 5_000;

export function resolveHeartbeatMode(
  url: string,
  configured: BackupHeartbeatMode = 'auto',
): ResolvedBackupHeartbeatMode {
  if (configured !== 'auto') {
    return configured;
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return 'healthchecks';
  }

  if (parsed.pathname.toLowerCase().includes('/api/push/')) {
    return 'uptime-kuma';
  }
  return 'healthchecks';
}

function assertProductionUrl(name: string, url: string | undefined, nodeEnv: string): void {
  if (nodeEnv !== 'production' || !url) {
    return;
  }
  if (!url.startsWith('https://') && !isPrivateInternalEndpoint(url)) {
    throw new Error(
      `Production backup monitoring requires HTTPS (TLS) for ${name} unless pointing to a private/internal network endpoint.`,
    );
  }
}

export function parseBackupMonitoringConfig(
  source: NodeJS.ProcessEnv = process.env,
  nodeEnv: string = source.NODE_ENV ?? 'development',
): BackupMonitoringConfig {
  const parsed = backupMonitoringEnvSchema.parse(source);

  assertProductionUrl('BACKUP_HEARTBEAT_URL', parsed.BACKUP_HEARTBEAT_URL, nodeEnv);
  assertProductionUrl('ALERT_WEBHOOK_URL', parsed.ALERT_WEBHOOK_URL, nodeEnv);
  assertProductionUrl('SENTRY_DSN', parsed.SENTRY_DSN, nodeEnv);

  const heartbeatUrl = parsed.BACKUP_HEARTBEAT_URL ?? null;

  return {
    heartbeatUrl,
    heartbeatMode: heartbeatUrl ? resolveHeartbeatMode(heartbeatUrl, parsed.BACKUP_HEARTBEAT_MODE) : 'healthchecks',
    webhookUrl: parsed.ALERT_WEBHOOK_URL ?? null,
    webhookFormat: parsed.ALERT_WEBHOOK_FORMAT,
    webhookToken: parsed.ALERT_WEBHOOK_TOKEN,
    sentryDsn: parsed.SENTRY_DSN ?? null,
    sentryRelease: parsed.SENTRY_RELEASE,
    environment: parsed.SENTRY_ENVIRONMENT ?? nodeEnv,
  };
}

function stripTrailingSlash(rawUrl: string): string {
  return rawUrl.replace(/\/+$/, '');
}

function buildUptimeKumaUrl(baseUrl: string, params: Record<string, string>): string {
  const url = new URL(baseUrl);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

export class BackupMonitor {
  private readonly heartbeatUrl: string | null;
  private readonly heartbeatMode: ResolvedBackupHeartbeatMode;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly onWarning?: (message: string, error?: unknown) => void;
  private readonly webhookSender: WebhookAlertSender | null;
  private readonly observability: ObservabilityPort | null;

  constructor(
    config: {
      heartbeatUrl?: string | null;
      heartbeatMode?: ResolvedBackupHeartbeatMode;
      webhookUrl?: string | null;
      webhookFormat?: WebhookAlertFormat;
      webhookToken?: string;
      sentryDsn?: string | null;
      sentryRelease?: string;
      environment: string;
    },
    options: BackupMonitorOptions = {},
  ) {
    this.heartbeatUrl = config.heartbeatUrl ? stripTrailingSlash(config.heartbeatUrl) : null;
    this.heartbeatMode = config.heartbeatMode ?? 'healthchecks';
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_HEARTBEAT_TIMEOUT_MS;
    this.onWarning = options.onWarning;

    if (options.observability) {
      this.observability = options.observability;
      this.webhookSender = null;
    } else if (config.sentryDsn) {
      this.observability = createObservabilityFromEnv(
        {
          NODE_ENV: config.environment,
          SENTRY_DSN: config.sentryDsn,
          SENTRY_ENVIRONMENT: config.environment,
          SENTRY_RELEASE: config.sentryRelease,
          ALERT_WEBHOOK_URL: config.webhookUrl ?? undefined,
          ALERT_WEBHOOK_FORMAT: config.webhookFormat,
          ALERT_WEBHOOK_TOKEN: config.webhookToken,
        },
        {
          service: 'bianchi-finance-backup',
          onDeliveryError: (err) => this.onWarning?.('Backup alert webhook delivery failed', err),
        },
      );
      this.webhookSender = null;
    } else {
      this.observability = null;
      this.webhookSender = config.webhookUrl
        ? new WebhookAlertSender({
            url: config.webhookUrl,
            format: config.webhookFormat ?? 'auto',
            token: config.webhookToken,
            service: 'bianchi-finance-backup',
            environment: config.environment,
            cooldownMs: 0,
            timeoutMs: this.timeoutMs,
            fetchImpl: this.fetchImpl,
            onDeliveryError: (err) => this.onWarning?.('Backup alert webhook delivery failed', err),
          })
        : null;
    }
  }

  public async notifyStart(): Promise<void> {
    if (!this.heartbeatUrl || this.heartbeatMode !== 'healthchecks') {
      return;
    }
    await this.sendHeartbeat(`${this.heartbeatUrl}/start`, { method: 'GET' });
  }

  public async notifySuccess(summary: BackupSuccessSummary): Promise<boolean> {
    if (!this.heartbeatUrl) {
      return false;
    }

    if (this.heartbeatMode === 'uptime-kuma') {
      const targetUrl = buildUptimeKumaUrl(this.heartbeatUrl, {
        status: 'up',
        msg: `ok objects=${summary.storageObjectCount} offsite=${summary.offsiteUploaded}`,
        ping: String(Math.max(0, Math.round(summary.durationMs))),
      });
      return this.sendHeartbeat(targetUrl, { method: 'GET' });
    }

    const body = `status=ok objects=${summary.storageObjectCount} offsite=${summary.offsiteUploaded} durationMs=${Math.max(0, Math.round(summary.durationMs))}`;
    return this.sendHeartbeat(this.heartbeatUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      body,
    });
  }

  public async notifyFailure(error: unknown): Promise<void> {
    const summary = sanitizeErrorSummary(error);
    const errorText = `${summary.name}: ${summary.message}`;

    if (this.heartbeatUrl) {
      if (this.heartbeatMode === 'uptime-kuma') {
        const targetUrl = buildUptimeKumaUrl(this.heartbeatUrl, {
          status: 'down',
          msg: errorText.slice(0, 200),
        });
        await this.sendHeartbeat(targetUrl, { method: 'GET' });
      } else {
        await this.sendHeartbeat(`${this.heartbeatUrl}/fail`, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          body: errorText,
        });
      }
    }

    if (this.observability) {
      await this.observability.notifyAlert({
        event: 'backup_failed',
        severity: 'critical',
        title: 'Falha no backup criptografado',
        summary: errorText,
        bypassCooldown: true,
        metadata: { component: 'backup' },
      });
      await this.observability.reportServerError({
        error,
        errorCode: 'INTERNAL_ERROR',
        statusCode: 500,
        component: 'backup',
        skipWebhook: true,
      });
      await this.observability.close?.(3_000);
    } else if (this.webhookSender) {
      await this.webhookSender.send({
        event: 'backup_failed',
        severity: 'critical',
        title: 'Falha no backup criptografado',
        summary: errorText,
        bypassCooldown: true,
        metadata: { component: 'backup' },
      });
    }
  }

  private async sendHeartbeat(url: string, init: RequestInit): Promise<boolean> {
    try {
      const response = await this.fetchImpl(url, {
        ...init,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!response.ok) {
        this.onWarning?.(`Backup heartbeat returned HTTP ${response.status}`);
        return false;
      }
      return true;
    } catch (error) {
      this.onWarning?.('Backup heartbeat request failed', error);
      return false;
    }
  }
}
