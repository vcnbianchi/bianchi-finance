export type OperationalAlertSeverity = 'critical' | 'error' | 'info';

export interface OperationalAlertInput {
  event: string;
  severity: OperationalAlertSeverity;
  title: string;
  summary: string;
  dedupeKey?: string;
  bypassCooldown?: boolean;
  metadata?: Record<string, string | number | boolean | undefined>;
}

export interface ErrorReportContext {
  requestId?: string;
  errorCode?: string;
  statusCode?: number;
  method?: string;
  path?: string;
  component?: string;
}

export interface ServerErrorReportInput extends ErrorReportContext {
  error: unknown;
  skipWebhook?: boolean;
}

export interface ObservabilityPort {
  /**
   * Sends an operational alert notification. Returns `false` only when delivery was attempted and failed
   * (allowing monitors to retry on the next tick). Returns `true` when delivered or when no channel is configured.
   */
  notifyAlert(input: OperationalAlertInput): Promise<boolean>;
  reportServerError(input: ServerErrorReportInput): Promise<void>;
  close?(timeoutMs?: number): Promise<void>;
}

export class NoopObservabilityService implements ObservabilityPort {
  public async notifyAlert(): Promise<boolean> {
    return true;
  }
  public async reportServerError(): Promise<void> {}
  public async close(): Promise<void> {}
}
