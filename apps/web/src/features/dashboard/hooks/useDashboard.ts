import { shiftYearMonth, type YearMonth } from '@bianchi-finance/shared';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { queryKeys } from '../../../shared/api/index.js';
import { formatMonthLabel, getCurrentLocalYearMonth } from '../../../shared/model/financeMetadata.js';
import { fetchDashboard } from '../api/dashboardApi.js';

export { formatMonthLabel, getCurrentLocalYearMonth };

export const MIN_DASHBOARD_YEAR = 2000;
export const MAX_DASHBOARD_YEAR = 2100;

export function parseDashboardPeriod(params: URLSearchParams, fallback: YearMonth): YearMonth {
  const rawYear = params.get('year');
  const rawMonth = params.get('month');
  if (!rawYear || !rawMonth) return fallback;

  const year = Number(rawYear);
  const month = Number(rawMonth);
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    year < MIN_DASHBOARD_YEAR ||
    year > MAX_DASHBOARD_YEAR ||
    month < 1 ||
    month > 12
  ) {
    return fallback;
  }

  return { year, month };
}

/**
 * Synchronizes the selected dashboard reference period with URL search params (`?year=&month=`).
 */
export function useDashboardPeriod() {
  const [searchParams, setSearchParams] = useSearchParams();
  const currentMonth = useMemo(() => getCurrentLocalYearMonth(), []);
  const period = useMemo(() => parseDashboardPeriod(searchParams, currentMonth), [searchParams, currentMonth]);

  const isCurrentMonth = period.year === currentMonth.year && period.month === currentMonth.month;
  const canGoPrevious = !(period.year <= MIN_DASHBOARD_YEAR && period.month <= 1);
  const canGoNext = !(period.year >= MAX_DASHBOARD_YEAR && period.month >= 12);

  const setPeriod = useCallback(
    (next: YearMonth) => {
      const today = getCurrentLocalYearMonth();
      const params = new URLSearchParams(searchParams);
      if (next.year === today.year && next.month === today.month) {
        params.delete('year');
        params.delete('month');
      } else {
        params.set('year', String(next.year));
        params.set('month', String(next.month));
      }
      setSearchParams(params, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const goToPreviousMonth = useCallback(() => {
    if (!canGoPrevious) return;
    setPeriod(shiftYearMonth(period, -1));
  }, [canGoPrevious, period, setPeriod]);

  const goToNextMonth = useCallback(() => {
    if (!canGoNext) return;
    setPeriod(shiftYearMonth(period, 1));
  }, [canGoNext, period, setPeriod]);

  const goToCurrentMonth = useCallback(() => {
    setPeriod(getCurrentLocalYearMonth());
  }, [setPeriod]);

  return {
    period,
    isCurrentMonth,
    canGoPrevious,
    canGoNext,
    goToPreviousMonth,
    goToNextMonth,
    goToCurrentMonth,
  };
}

export function useDashboardQuery(period: YearMonth) {
  return useQuery({
    queryKey: queryKeys.dashboard.month(period),
    queryFn: ({ signal }) => fetchDashboard(period, signal),
  });
}
