import { TRANSACTION_TYPES, type CategoryFilter, type TransactionType } from '@bianchi-finance/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { INITIAL_TRANSACTION_FILTERS, type TransactionFilterState } from '../../../shared/model/financeMetadata.js';

const SEARCH_DEBOUNCE_MS = 250;
const VALID_TYPES = new Set<string>(TRANSACTION_TYPES);

function parseFiltersFromSearchParams(params: URLSearchParams): TransactionFilterState {
  const rawType = params.get('type') ?? '';
  return {
    search: params.get('search') ?? '',
    startDate: params.get('startDate') ?? '',
    endDate: params.get('endDate') ?? '',
    type: VALID_TYPES.has(rawType) ? (rawType as TransactionType) : '',
    financialAccountId: params.get('financialAccountId') ?? '',
    creditCardId: params.get('creditCardId') ?? '',
    statementId: params.get('statementId') ?? '',
    categoryId: (params.get('categoryId') ?? '') as CategoryFilter | '',
  };
}

function parsePageFromSearchParams(params: URLSearchParams): number {
  const raw = Number(params.get('page'));
  return Number.isInteger(raw) && raw >= 1 ? raw : 1;
}

function buildSearchParams(filters: TransactionFilterState, page: number): URLSearchParams {
  const next = new URLSearchParams();
  if (filters.search.trim()) next.set('search', filters.search.trim());
  if (filters.startDate) next.set('startDate', filters.startDate);
  if (filters.endDate) next.set('endDate', filters.endDate);
  if (filters.type) next.set('type', filters.type);
  if (filters.financialAccountId) next.set('financialAccountId', filters.financialAccountId);
  if (filters.creditCardId) next.set('creditCardId', filters.creditCardId);
  if (filters.statementId) next.set('statementId', filters.statementId);
  if (filters.categoryId) next.set('categoryId', filters.categoryId);
  if (page > 1) next.set('page', String(page));
  return next;
}

/**
 * Synchronizes transaction list filters and pagination with URL search params (ADR-0014)
 * while keeping text search responsive via local state + debounce.
 */
export function useTransactionSearchParams() {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlFilters = useMemo(() => parseFiltersFromSearchParams(searchParams), [searchParams]);
  const page = useMemo(() => parsePageFromSearchParams(searchParams), [searchParams]);

  const [searchInput, setSearchInput] = useState(urlFilters.search);

  useEffect(() => {
    setSearchInput(urlFilters.search);
  }, [urlFilters.search]);

  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === urlFilters.search.trim()) return;
    const timer = window.setTimeout(() => {
      setSearchParams(buildSearchParams({ ...urlFilters, search: trimmed }, 1), { replace: true });
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [searchInput, urlFilters, setSearchParams]);

  const filters = useMemo<TransactionFilterState>(
    () => ({ ...urlFilters, search: searchInput }),
    [urlFilters, searchInput],
  );

  const patchFilters = useCallback(
    (patch: Partial<TransactionFilterState>) => {
      if (patch.search !== undefined && Object.keys(patch).length === 1) {
        setSearchInput(patch.search);
        return;
      }
      const nextFilters: TransactionFilterState = { ...urlFilters, search: searchInput, ...patch };
      if (patch.search !== undefined) {
        setSearchInput(patch.search);
      }
      setSearchParams(buildSearchParams(nextFilters, 1), { replace: true });
    },
    [urlFilters, searchInput, setSearchParams],
  );

  const clearFilters = useCallback(() => {
    setSearchInput('');
    setSearchParams(new URLSearchParams(), { replace: true });
  }, [setSearchParams]);

  const setPage = useCallback(
    (nextPage: number) => {
      const clamped = Math.max(1, nextPage);
      setSearchParams(buildSearchParams(urlFilters, clamped), { replace: true });
    },
    [urlFilters, setSearchParams],
  );

  const resetEmptyFilters = INITIAL_TRANSACTION_FILTERS;

  return {
    filters,
    queryFilters: urlFilters,
    page,
    patchFilters,
    clearFilters,
    setPage,
    resetEmptyFilters,
  };
}
