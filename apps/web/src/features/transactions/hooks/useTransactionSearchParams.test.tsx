import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { useTransactionSearchParams } from './useTransactionSearchParams.js';

function createWrapper(initialEntry: string) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <MemoryRouter initialEntries={[initialEntry]}>{children}</MemoryRouter>;
  };
}

describe('useTransactionSearchParams (URL state synchronization)', () => {
  it('hydrates filters and page from URL search params', () => {
    const { result } = renderHook(() => useTransactionSearchParams(), {
      wrapper: createWrapper('/transactions?type=expense&search=Mercado&page=3'),
    });

    expect(result.current.filters.type).toBe('expense');
    expect(result.current.filters.search).toBe('Mercado');
    expect(result.current.page).toBe(3);
  });

  it('resets page back to 1 when filters change and clears all params on clearFilters', () => {
    const { result } = renderHook(() => useTransactionSearchParams(), {
      wrapper: createWrapper('/transactions?type=income&page=4'),
    });

    act(() => {
      result.current.patchFilters({ type: 'expense' });
    });

    expect(result.current.filters.type).toBe('expense');
    expect(result.current.page).toBe(1);

    act(() => {
      result.current.setPage(2);
    });
    expect(result.current.page).toBe(2);

    act(() => {
      result.current.clearFilters();
    });
    expect(result.current.filters.type).toBe('');
    expect(result.current.page).toBe(1);
  });
});
