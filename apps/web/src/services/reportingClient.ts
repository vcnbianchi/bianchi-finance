import type { DashboardResponse, YearMonth } from '@bianchi-finance/shared';
import { requestJson } from './httpClient.js';

export async function fetchDashboard(
  period: YearMonth,
  signal?: AbortSignal,
): Promise<DashboardResponse> {
  const params = new URLSearchParams({
    year: String(period.year),
    month: String(period.month),
  });
  return requestJson<DashboardResponse>(`/dashboard?${params.toString()}`, { signal });
}
