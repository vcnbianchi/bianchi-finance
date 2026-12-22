export const DEFAULT_CURRENCY_CODE = 'BRL' as const;
export const DEFAULT_LOCALE = 'pt-BR' as const;

export type ServiceStatus = 'ok' | 'degraded';
export type DependencyStatus = 'up' | 'down';

export interface HealthResponse {
  status: ServiceStatus;
  service: 'bianchi-finance-api';
  timestamp: string;
  dependencies: {
    database: DependencyStatus;
  };
}
