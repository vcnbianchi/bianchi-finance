import type {
  ObservabilityPort,
  OperationalAlertInput,
  ServerErrorReportInput,
} from '../../application/ports/observabilityPort.js';
import { sanitizeErrorSummary, stripUrlQuery } from './sanitization.js';
import { SentryErrorTracker, type ErrorTracker } from './sentryErrorTracker.js';
import { WebhookAlertSender, type WebhookAlertFormat } from './webhookAlertSender.js';

export interface OperationalObservabilityServiceOptions {
  webhookSender?: WebhookAlertSender | null;
  errorTracker?: ErrorTracker | null;
}

export class OperationalObservabilityService implements ObservabilityPort {
  private readonly webhookSender: WebhookAlertSender | null;
  private readonly errorTracker: ErrorTracker | null;

  constructor(options: OperationalObservabilityServiceOptions = {}) {
    this.webhookSender = options.webhookSender ?? null;
    this.errorTracker = options.errorTracker ?? null;
  }

  public async notifyAlert(input: OperationalAlertInput): Promise<boolean> {
    if (!this.webhookSender) {
      return true;
    }
    return this.webhookSender.send(input);
  }

  public async reportServerError(input: ServerErrorReportInput): Promise<void> {
    const safePath = input.path ? stripUrlQuery(input.path) : undefined;
    const summary = sanitizeErrorSummary(input.error);

    if (this.errorTracker) {
      this.errorTracker.captureException(input.error, {
        requestId: input.requestId,
        errorCode: input.errorCode,
        statusCode: input.statusCode,
        method: input.method,
        path: safePath,
        component: input.component ?? 'http',
        level: input.statusCode && input.statusCode >= 500 ? 'error' : 'warning',
      });
    }

    if (this.webhookSender && !input.skipWebhook) {
      const routeLabel = input.method && safePath ? `${input.method} ${safePath}` : (input.component ?? 'api');
      const code = input.errorCode ?? 'INTERNAL_ERROR';
      await this.webhookSender.send({
        event: 'unhandled_server_error',
        severity: input.statusCode === 503 ? 'critical' : 'error',
        title: `Erro ${input.statusCode ?? 500} em ${routeLabel}`,
        summary: `${summary.name}: ${summary.message}`,
        dedupeKey: `server_error:${input.component ?? 'http'}:${routeLabel}:${code}`,
        metadata: {
          code,
          statusCode: input.statusCode,
          requestId: input.requestId,
          component: input.component,
        },
      });
    }
  }

  public async close(timeoutMs: number = 3_000): Promise<void> {
    await this.errorTracker?.close(timeoutMs);
  }
}

export interface ObservabilityEnvLike {
  NODE_ENV?: string;
  ALERT_WEBHOOK_URL?: string;
  ALERT_WEBHOOK_FORMAT?: WebhookAlertFormat;
  ALERT_WEBHOOK_TOKEN?: string;
  ALERT_COOLDOWN_MS?: number;
  SENTRY_DSN?: string;
  SENTRY_ENVIRONMENT?: string;
  SENTRY_RELEASE?: string;
}

export function createObservabilityFromEnv(
  env: ObservabilityEnvLike,
  options: {
    service?: string;
    cooldownMs?: number;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
    onDeliveryError?: (error: unknown) => void;
  } = {},
): OperationalObservabilityService {
  const environment = env.SENTRY_ENVIRONMENT ?? env.NODE_ENV ?? 'development';
  const service = options.service ?? 'bianchi-finance-api';

  const webhookSender = env.ALERT_WEBHOOK_URL
    ? new WebhookAlertSender({
        url: env.ALERT_WEBHOOK_URL,
        format: env.ALERT_WEBHOOK_FORMAT ?? 'auto',
        token: env.ALERT_WEBHOOK_TOKEN,
        service,
        environment,
        cooldownMs: options.cooldownMs ?? env.ALERT_COOLDOWN_MS,
        timeoutMs: options.timeoutMs,
        fetchImpl: options.fetchImpl,
        onDeliveryError: options.onDeliveryError,
      })
    : null;

  const errorTracker = env.SENTRY_DSN
    ? new SentryErrorTracker({
        dsn: env.SENTRY_DSN,
        environment,
        release: env.SENTRY_RELEASE,
      })
    : null;

  return new OperationalObservabilityService({
    webhookSender,
    errorTracker,
  });
}
