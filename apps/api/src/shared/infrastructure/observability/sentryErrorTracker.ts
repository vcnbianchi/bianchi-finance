import * as Sentry from '@sentry/node';
import { sanitizeOperationalMessage, stripUrlQuery } from './sanitization.js';

export interface ErrorTrackerContext {
  requestId?: string;
  errorCode?: string;
  statusCode?: number;
  method?: string;
  path?: string;
  component?: string;
  level?: 'fatal' | 'error' | 'warning' | 'info';
}

export interface ErrorTracker {
  captureException(error: unknown, context?: ErrorTrackerContext): void;
  flush(timeoutMs?: number): Promise<void>;
  close(timeoutMs?: number): Promise<void>;
}

export interface SentryErrorTrackerConfig {
  dsn: string;
  environment: string;
  release?: string;
}

const SENSITIVE_HEADER_KEYS = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'x-csrf-token',
  'x-api-key',
  'proxy-authorization',
]);

/**
 * Strips cookies, request payloads, query strings, sensitive headers, user PII, and
 * embedded credentials from Sentry/GlitchTip events before transmission (SEC-09 / T-09).
 */
export function sanitizeSentryEvent<T extends Partial<Sentry.ErrorEvent>>(event: T): T {
  const sanitized: T = { ...event };

  if (typeof sanitized.message === 'string') {
    sanitized.message = sanitizeOperationalMessage(sanitized.message, 1_000);
  }

  if (sanitized.user) {
    const safeUser: Sentry.User = {};
    if (sanitized.user.id !== undefined) {
      safeUser.id = sanitized.user.id;
    }
    sanitized.user = Object.keys(safeUser).length > 0 ? safeUser : undefined;
  }

  if (sanitized.request) {
    const nextRequest = { ...sanitized.request };
    delete nextRequest.cookies;
    delete nextRequest.data;
    delete nextRequest.query_string;

    if (typeof nextRequest.url === 'string') {
      nextRequest.url = stripUrlQuery(nextRequest.url);
    }

    if (nextRequest.headers && typeof nextRequest.headers === 'object') {
      const safeHeaders: Record<string, string> = {};
      for (const [key, value] of Object.entries(nextRequest.headers)) {
        if (SENSITIVE_HEADER_KEYS.has(key.toLowerCase())) {
          continue;
        }
        if (typeof value === 'string') {
          safeHeaders[key] = sanitizeOperationalMessage(value, 200);
        }
      }
      nextRequest.headers = safeHeaders;
    }

    sanitized.request = nextRequest;
  }

  if (sanitized.exception?.values) {
    sanitized.exception = {
      ...sanitized.exception,
      values: sanitized.exception.values.map((item) => ({
        ...item,
        ...(typeof item.value === 'string' ? { value: sanitizeOperationalMessage(item.value, 1_000) } : {}),
      })),
    };
  }

  if (Array.isArray(sanitized.breadcrumbs)) {
    sanitized.breadcrumbs = sanitized.breadcrumbs.map((crumb) => {
      const nextCrumb = { ...crumb };
      if (typeof nextCrumb.message === 'string') {
        nextCrumb.message = sanitizeOperationalMessage(nextCrumb.message, 300);
      }
      delete nextCrumb.data;
      return nextCrumb;
    });
  }

  return sanitized;
}

export class SentryErrorTracker implements ErrorTracker {
  constructor(config: SentryErrorTrackerConfig) {
    Sentry.init({
      dsn: config.dsn,
      environment: config.environment,
      ...(config.release ? { release: config.release } : {}),
      // Strict privacy defaults for personal finance data (SEC-09 / T-09 / Sentry Node v11).
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
        databaseQueryData: false,
        stackFrameVariables: false,
      },
      // Minimal observability without full OpenTelemetry tracing overhead (#17).
      enableOpenTelemetrySetup: false,
      enableRuntimeChannelInjection: false,
      tracesSampleRate: 0,
      beforeSend(event) {
        return sanitizeSentryEvent(event);
      },
    });
  }

  public captureException(error: unknown, context: ErrorTrackerContext = {}): void {
    const tags: Record<string, string> = {};
    if (context.requestId) tags.requestId = sanitizeOperationalMessage(context.requestId, 80);
    if (context.errorCode) tags.errorCode = sanitizeOperationalMessage(context.errorCode, 80);
    if (context.statusCode !== undefined) tags.statusCode = String(context.statusCode);
    if (context.method) tags.method = sanitizeOperationalMessage(context.method, 16);
    if (context.path) tags.path = sanitizeOperationalMessage(stripUrlQuery(context.path), 160);
    if (context.component) tags.component = sanitizeOperationalMessage(context.component, 80);

    Sentry.captureException(error, {
      level: context.level ?? 'error',
      tags,
    });
  }

  public async flush(timeoutMs: number = 3_000): Promise<void> {
    await Sentry.flush(timeoutMs);
  }

  public async close(timeoutMs: number = 3_000): Promise<void> {
    await Sentry.close(timeoutMs);
  }
}
