import { DEFAULT_LOCALE, type HealthResponse } from '@bianchi-finance/shared';

export interface HealthViewModel {
  apiLabel: string;
  apiHealthy: boolean;
  dbLabel: string;
  dbHealthy: boolean;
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
      checkedAtLabel: 'Verificando...',
    };
  }

  if (hasRequestError || !health) {
    return {
      apiLabel: 'Indisponível',
      apiHealthy: false,
      dbLabel: 'Desconectado',
      dbHealthy: false,
      checkedAtLabel: formatCheckedAtPtBr(new Date().toISOString()),
    };
  }

  const apiHealthy = health.status === 'ok';
  const dbHealthy = health.dependencies.database === 'up';

  return {
    apiLabel: apiHealthy ? 'Operacional' : 'Degradado',
    apiHealthy,
    dbLabel: dbHealthy ? 'Conectado' : 'Desconectado',
    dbHealthy,
    checkedAtLabel: formatCheckedAtPtBr(health.timestamp),
  };
}
