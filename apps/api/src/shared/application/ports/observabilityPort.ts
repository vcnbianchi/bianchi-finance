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

export interface ServerErrorReportInput {
  error: unknown;
  requestId?: string;
  errorCode?: string;
  statusCode?: number;
  method?: string;
  path?: string;
  component?: string;
  skipWebhook?: boolean;
}

export interface ObservabilityPort {
  notifyAlert(input: OperationalAlertInput): Promise<void>;
  reportServerError(input: ServerErrorReportInput): Promise<void>;
  flush?(timeoutMs?: number): Promise<void>;
  close?(timeoutMs?: number): Promise<void>;
}

export class NoopObservabilityService implements ObservabilityPort {
  public async notifyAlert(): Promise<void> {}
  public async reportServerError(): Promise<void> {}
  public async flush(): Promise<void> {}
  public async close(): Promise<void> {}
}
