import {
  dashboardResponseSchema,
  type DashboardQueryInput,
  type DashboardResponse,
  type YearMonth,
} from '@bianchi-finance/shared';
import { requestJson } from '../../../shared/api/index.js';

export async function fetchDashboard(period: YearMonth, signal?: AbortSignal): Promise<DashboardResponse> {
  const queryParams: DashboardQueryInput = {
    year: period.year,
    month: period.month,
  };
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(queryParams)) {
    if (value !== undefined) params.set(key, String(value));
  }
  return requestJson(`/dashboard?${params.toString()}`, dashboardResponseSchema, { signal });
}
