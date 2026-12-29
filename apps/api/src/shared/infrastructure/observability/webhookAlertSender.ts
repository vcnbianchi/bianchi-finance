import type { OperationalAlertInput, OperationalAlertSeverity } from '../../application/ports/observabilityPort.js';
import { sanitizeHeaderAscii, sanitizeOperationalMessage } from './sanitization.js';

export const WEBHOOK_ALERT_FORMATS = ['auto', 'generic', 'discord', 'slack', 'ntfy', 'gotify'] as const;
export type WebhookAlertFormat = (typeof WEBHOOK_ALERT_FORMATS)[number];
export type ResolvedWebhookAlertFormat = Exclude<WebhookAlertFormat, 'auto'>;

export interface WebhookAlertSenderConfig {
  url: string;
  format?: WebhookAlertFormat;
  token?: string;
  service?: string;
  environment?: string;
  cooldownMs?: number;
  timeoutMs?: number;
  now?: () => number;
  fetchImpl?: typeof fetch;
  onDeliveryError?: (error: unknown) => void;
}

const DEFAULT_COOLDOWN_MS = 5 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 5_000;
const MAX_COOLDOWN_CACHE_ENTRIES = 500;

interface SeverityPresentation {
  label: string;
  discordColor: number;
  ntfyPriority: string;
  ntfyTag: string;
  gotifyPriority: number;
}

const SEVERITY_META: Record<OperationalAlertSeverity, SeverityPresentation> = {
  critical: {
    label: 'CRITICAL',
    discordColor: 0xd13438,
    ntfyPriority: 'urgent',
    ntfyTag: 'rotating_light',
    gotifyPriority: 8,
  },
  error: {
    label: 'ERROR',
    discordColor: 0xe67e22,
    ntfyPriority: 'high',
    ntfyTag: 'rotating_light',
    gotifyPriority: 5,
  },
  info: {
    label: 'INFO',
    discordColor: 0x107c10,
    ntfyPriority: 'default',
    ntfyTag: 'white_check_mark',
    gotifyPriority: 2,
  },
};

export function resolveWebhookFormat(url: string, configured: WebhookAlertFormat = 'auto'): ResolvedWebhookAlertFormat {
  if (configured !== 'auto') {
    return configured;
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return 'generic';
  }

  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname.toLowerCase();

  if ((host === 'discord.com' || host === 'discordapp.com') && pathname.includes('/api/webhooks/')) {
    return 'discord';
  }
  if (host === 'hooks.slack.com') {
    return 'slack';
  }
  if (host === 'ntfy.sh' || pathname.startsWith('/ntfy/')) {
    return 'ntfy';
  }
  if (pathname.endsWith('/message') && parsed.searchParams.has('token')) {
    return 'gotify';
  }
  return 'generic';
}

function sanitizeMetadata(metadata: OperationalAlertInput['metadata']): Record<string, string | number | boolean> {
  const result: Record<string, string | number | boolean> = {};
  if (!metadata) return result;

  for (const [key, value] of Object.entries(metadata)) {
    if (value === undefined) continue;
    if (typeof value === 'string') {
      result[key] = sanitizeOperationalMessage(value, 200);
    } else {
      result[key] = value;
    }
  }
  return result;
}

export class WebhookAlertSender {
  private readonly url: string;
  private readonly format: ResolvedWebhookAlertFormat;
  private readonly token?: string;
  private readonly service: string;
  private readonly environment: string;
  private readonly cooldownMs: number;
  private readonly timeoutMs: number;
  private readonly now: () => number;
  private readonly fetchImpl: typeof fetch;
  private readonly onDeliveryError?: (error: unknown) => void;
  private readonly lastSentByKey = new Map<string, number>();

  constructor(config: WebhookAlertSenderConfig) {
    this.url = config.url;
    this.format = resolveWebhookFormat(config.url, config.format ?? 'auto');
    this.token = config.token;
    this.service = config.service ?? 'bianchi-finance-api';
    this.environment = config.environment ?? 'development';
    this.cooldownMs = config.cooldownMs ?? DEFAULT_COOLDOWN_MS;
    this.timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.now = config.now ?? (() => Date.now());
    this.fetchImpl = config.fetchImpl ?? fetch;
    this.onDeliveryError = config.onDeliveryError;
  }

  public async send(input: OperationalAlertInput): Promise<boolean> {
    const nowMs = this.now();
    if (input.dedupeKey && !input.bypassCooldown && this.cooldownMs > 0) {
      const lastSent = this.lastSentByKey.get(input.dedupeKey);
      if (lastSent !== undefined && nowMs - lastSent < this.cooldownMs) {
        return true;
      }
    }

    const meta = SEVERITY_META[input.severity];
    const title = sanitizeOperationalMessage(input.title, 160);
    const summary = sanitizeOperationalMessage(input.summary, 500);
    const metadata = sanitizeMetadata(input.metadata);
    const timestamp = new Date(nowMs).toISOString();
    const prefix = `[${meta.label}] [${this.service}/${this.environment}]`;

    const headers: Record<string, string> = {};
    if (this.token) {
      if (this.format === 'gotify') {
        headers['X-Gotify-Key'] = this.token;
      } else {
        headers['Authorization'] = `Bearer ${this.token}`;
      }
    }

    let body: string;
    if (this.format === 'discord') {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify({
        content: `${prefix} ${title}`,
        embeds: [
          {
            title,
            description: summary,
            color: meta.discordColor,
            timestamp,
            fields: Object.entries(metadata).map(([name, value]) => ({
              name,
              value: String(value),
              inline: true,
            })),
          },
        ],
      });
    } else if (this.format === 'slack') {
      headers['Content-Type'] = 'application/json';
      const metaLine = Object.entries(metadata)
        .map(([k, v]) => `${k}=${v}`)
        .join(' | ');
      body = JSON.stringify({
        text: metaLine ? `${prefix} *${title}*\n${summary}\n${metaLine}` : `${prefix} *${title}*\n${summary}`,
      });
    } else if (this.format === 'ntfy') {
      headers['Content-Type'] = 'text/plain; charset=utf-8';
      headers['Title'] = sanitizeHeaderAscii(`${prefix} ${title}`) || 'Bianchi Finance Alert';
      headers['Priority'] = meta.ntfyPriority;
      headers['Tags'] = meta.ntfyTag;
      const metaLine = Object.entries(metadata)
        .map(([k, v]) => `${k}: ${v}`)
        .join('\n');
      body = metaLine ? `${summary}\n\n${metaLine}` : summary;
    } else if (this.format === 'gotify') {
      headers['Content-Type'] = 'application/json';
      const metaLine = Object.entries(metadata)
        .map(([k, v]) => `${k}: ${v}`)
        .join('\n');
      body = JSON.stringify({
        title: `${prefix} ${title}`,
        message: metaLine ? `${summary}\n\n${metaLine}` : summary,
        priority: meta.gotifyPriority,
      });
    } else {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify({
        service: this.service,
        environment: this.environment,
        event: input.event,
        severity: input.severity,
        title,
        summary,
        timestamp,
        metadata,
      });
    }

    try {
      const response = await this.fetchImpl(this.url, {
        method: 'POST',
        headers,
        body,
        signal: AbortSignal.timeout(this.timeoutMs),
      });

      if (!response.ok) {
        this.onDeliveryError?.(new Error(`Alert webhook responded with HTTP ${response.status}`));
        return false;
      }

      if (input.dedupeKey && this.cooldownMs > 0) {
        this.rememberDedupeKey(input.dedupeKey, nowMs);
      }
      return true;
    } catch (error) {
      this.onDeliveryError?.(error);
      return false;
    }
  }

  private rememberDedupeKey(key: string, nowMs: number): void {
    if (this.lastSentByKey.size >= MAX_COOLDOWN_CACHE_ENTRIES) {
      const cutoff = nowMs - this.cooldownMs;
      for (const [k, ts] of this.lastSentByKey.entries()) {
        if (ts < cutoff) {
          this.lastSentByKey.delete(k);
        }
      }
      if (this.lastSentByKey.size >= MAX_COOLDOWN_CACHE_ENTRIES) {
        const oldestKey = this.lastSentByKey.keys().next().value;
        if (oldestKey !== undefined) {
          this.lastSentByKey.delete(oldestKey);
        }
      }
    }
    this.lastSentByKey.set(key, nowMs);
  }
}
