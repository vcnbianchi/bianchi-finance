import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import { getCurrentLocalYearMonth, parseDashboardPeriod, useDashboardPeriod } from './useDashboard.js';

function createWrapper(initialEntry: string) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <MemoryRouter initialEntries={[initialEntry]}>{children}</MemoryRouter>;
  };
}

describe('parseDashboardPeriod', () => {
  it('parses valid year and month params and falls back on invalid values', () => {
    const fallback = { year: 2026, month: 4 };
    expect(parseDashboardPeriod(new URLSearchParams('year=2025&month=11'), fallback)).toEqual({
      year: 2025,
      month: 11,
    });
    expect(parseDashboardPeriod(new URLSearchParams('year=1999&month=5'), fallback)).toEqual(fallback);
    expect(parseDashboardPeriod(new URLSearchParams('year=2025&month=13'), fallback)).toEqual(fallback);
    expect(parseDashboardPeriod(new URLSearchParams('year=2025'), fallback)).toEqual(fallback);
  });
});

describe('useDashboardPeriod', () => {
  it('reads initial period from URL search params and updates URL on month navigation', () => {
    const { result } = renderHook(
      () => ({
        dashboard: useDashboardPeriod(),
        location: useLocation(),
      }),
      { wrapper: createWrapper('/?year=2025&month=12') },
    );

    expect(result.current.dashboard.period).toEqual({ year: 2025, month: 12 });
    expect(result.current.dashboard.isCurrentMonth).toBe(false);

    act(() => {
      result.current.dashboard.goToNextMonth();
    });

    expect(result.current.dashboard.period).toEqual({ year: 2026, month: 1 });
    expect(result.current.location.search).toBe('?year=2026&month=1');

    act(() => {
      result.current.dashboard.goToPreviousMonth();
    });

    expect(result.current.dashboard.period).toEqual({ year: 2025, month: 12 });
    expect(result.current.location.search).toBe('?year=2025&month=12');

    act(() => {
      result.current.dashboard.goToCurrentMonth();
    });

    expect(result.current.dashboard.period).toEqual(getCurrentLocalYearMonth());
    expect(result.current.dashboard.isCurrentMonth).toBe(true);
    expect(result.current.location.search).toBe('');
  });
});
