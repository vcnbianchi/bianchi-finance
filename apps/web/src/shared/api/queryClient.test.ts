import { ERROR_CODES } from '@bianchi-finance/shared';
import { describe, expect, it, vi } from 'vitest';
import { ApiContractError, ApiError } from './apiError.js';
import { createAppQueryClient, shouldRetryQuery } from './queryClient.js';
import {
  invalidateAfterAccountMutation,
  invalidateAfterAdjustmentMutation,
  invalidateAfterCardMutation,
  invalidateAfterCategoryMutation,
  invalidateAfterImportConfirm,
  invalidateAfterSettlementMutation,
  invalidateAfterSharingMutation,
  invalidateAfterTransactionMutation,
  queryKeys,
} from './queryKeys.js';

describe('queryClient retry policy and cross-domain invalidation (ADR-0014)', () => {
  it('never retries 4xx ApiErrors or ApiContractErrors, and retries 5xx/network errors once', () => {
    const clientError = new ApiError({ status: 400, code: ERROR_CODES.BAD_REQUEST, message: 'Bad' });
    const conflictError = new ApiError({ status: 409, code: ERROR_CODES.CONFLICT, message: 'Conflict' });
    const serverError = new ApiError({ status: 503, code: ERROR_CODES.EXTERNAL_SERVICE_ERROR, message: 'Down' });
    const contractError = new ApiContractError({ url: '/dashboard', method: 'GET', issues: [] });

    expect(shouldRetryQuery(0, clientError)).toBe(false);
    expect(shouldRetryQuery(0, conflictError)).toBe(false);
    expect(shouldRetryQuery(0, contractError)).toBe(false);
    expect(shouldRetryQuery(0, serverError)).toBe(true);
    expect(shouldRetryQuery(1, serverError)).toBe(false);
    expect(shouldRetryQuery(0, new TypeError('Failed to fetch'))).toBe(true);
    expect(shouldRetryQuery(1, new TypeError('Failed to fetch'))).toBe(false);
  });

  it('invalidates all affected cross-screen queries on transaction mutation', async () => {
    const queryClient = createAppQueryClient();
    const spy = vi.spyOn(queryClient, 'invalidateQueries');

    await invalidateAfterTransactionMutation(queryClient, ['card-1']);

    const invalidatedKeys = spy.mock.calls.map((call) => call[0]?.queryKey);
    expect(invalidatedKeys).toContainEqual(queryKeys.transactions.all);
    expect(invalidatedKeys).toContainEqual(queryKeys.dashboard.all);
    expect(invalidatedKeys).toContainEqual(queryKeys.accounts.all);
    expect(invalidatedKeys).toContainEqual(queryKeys.installmentPurchases.all);
    expect(invalidatedKeys).toContainEqual(queryKeys.sharing.transactions());
    expect(invalidatedKeys).toContainEqual(queryKeys.statements.byCard('card-1'));
  });

  it('invalidates dashboard and dependent caches across all domain mutation helpers', async () => {
    const queryClient = createAppQueryClient();
    const spy = vi.spyOn(queryClient, 'invalidateQueries');

    await invalidateAfterAccountMutation(queryClient);
    await invalidateAfterCardMutation(queryClient);
    await invalidateAfterCategoryMutation(queryClient);
    await invalidateAfterAdjustmentMutation(queryClient, 'tx-1');
    await invalidateAfterImportConfirm(queryClient);
    await invalidateAfterSharingMutation(queryClient);
    await invalidateAfterSettlementMutation(queryClient);

    const invalidatedKeys = spy.mock.calls.map((call) => call[0]?.queryKey);
    expect(invalidatedKeys).toContainEqual(queryKeys.dashboard.all);
    expect(invalidatedKeys).toContainEqual(queryKeys.accounts.all);
    expect(invalidatedKeys).toContainEqual(queryKeys.creditCards.all);
    expect(invalidatedKeys).toContainEqual(queryKeys.categories.all);
    expect(invalidatedKeys).toContainEqual(queryKeys.documents.all);
    expect(invalidatedKeys).toContainEqual(queryKeys.importBatches.all);
    expect(invalidatedKeys).toContainEqual(queryKeys.sharing.all);
    expect(invalidatedKeys).toContainEqual(queryKeys.sharing.balances());
    expect(invalidatedKeys).toContainEqual(queryKeys.expenseAdjustments.byTransaction('tx-1'));
  });
});
