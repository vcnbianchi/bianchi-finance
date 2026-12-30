import { healthResponseSchema, type HealthResponse } from '@bianchi-finance/shared';
import { parseApiResponse } from '../../../shared/api/index.js';

export async function fetchHealthStatus(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch('/health', {
    headers: { Accept: 'application/json' },
    signal,
  });
  const raw: unknown = await response.json();
  return parseApiResponse(healthResponseSchema, raw, { url: '/health', method: 'GET' });
}
