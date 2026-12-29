import { DEFAULT_LOCALE, type HealthResponse } from '@bianchi-finance/shared';

export interface HealthViewModel {
  apiLabel: string;
  apiHealthy: boolean;
  dbLabel: string;
  dbHealthy: boolean;
  storageLabel: string;
  storageHealthy: boolean;
  checkedAtLabel: string;
}

export function formatCheckedAtPtBr(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return 'Indisponível';
  }

  const datePart = new Intl.DateTimeFormat(DEFAULT_LOCALE, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);

  const timePart = new Intl.DateTimeFormat(DEFAULT_LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);

  return `${datePart} às ${timePart}`;
}

export function isValidHealthResponse(payload: unknown): payload is HealthResponse {
  if (typeof payload !== 'object' || payload === null) {
    return false;
  }
  const candidate = payload as Partial<HealthResponse>;
  return (
    (candidate.status === 'ok' || candidate.status === 'degraded') &&
    typeof candidate.timestamp === 'string' &&
    typeof candidate.dependencies === 'object' &&
    candidate.dependencies !== null &&
    (candidate.dependencies.database === 'up' || candidate.dependencies.database === 'down') &&
    (candidate.dependencies.storage === 'up' || candidate.dependencies.storage === 'down')
  );
}

export function mapHealthToViewModel(
  health: HealthResponse | null,
  isLoading: boolean,
  hasRequestError: boolean,
): HealthViewModel {
  if (isLoading && !health) {
    return {
      apiLabel: 'Verificando...',
      apiHealthy: true,
      dbLabel: 'Verificando...',
      dbHealthy: true,
      storageLabel: 'Verificando...',
      storageHealthy: true,
      checkedAtLabel: 'Verificando...',
    };
  }

  if (hasRequestError || !isValidHealthResponse(health)) {
    return {
      apiLabel: 'Indisponível',
      apiHealthy: false,
      dbLabel: 'Desconectado',
      dbHealthy: false,
      storageLabel: 'Desconectado',
      storageHealthy: false,
      checkedAtLabel: formatCheckedAtPtBr(new Date().toISOString()),
    };
  }

  const apiHealthy = health.status === 'ok';
  const dbHealthy = health.dependencies.database === 'up';
  const storageHealthy = health.dependencies.storage === 'up';

  return {
    apiLabel: apiHealthy ? 'Operacional' : 'Degradado',
    apiHealthy,
    dbLabel: dbHealthy ? 'Conectado' : 'Desconectado',
    dbHealthy,
    storageLabel: storageHealthy ? 'Conectado' : 'Desconectado',
    storageHealthy,
    checkedAtLabel: formatCheckedAtPtBr(health.timestamp),
  };
}
