import { API_ERROR_CODES } from '@bianchi-finance/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppQueryClient, queryKeys } from '../../../shared/api/index.js';
import { useRespondInvitationMutation, useUpdateSharedFieldsMutation } from './useSharing.js';

describe('useSharing mutations cross-screen invalidation and 409 VERSION_CONFLICT handling', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('invalidates sharing, transactions, dashboard, and accounts when accepting an invitation', async () => {
    const queryClient = createAppQueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            status: 'accepted',
            transaction: {
              id: '11111111-1111-4111-8111-111111111111',
              version: 1,
              type: 'expense',
              description: 'Jantar',
              occurredOn: '2026-12-20',
              currencyCode: 'BRL',
              cancelledAt: null,
              cancellationReason: null,
              sharedBy: { id: '22222222-2222-4222-8222-222222222222', name: 'Carla' },
              createdAt: '2026-12-20T12:00:00.000Z',
              updatedAt: '2026-12-20T12:00:00.000Z',
              viewerRole: 'viewer',
              visibilityScope: 'restricted',
              myShare: {
                id: '33333333-3333-4333-8333-333333333333',
                invitationStatus: 'accepted',
                needsReconfirmation: false,
                shareAmountCents: 10000,
                confirmedShareAmountCents: 10000,
                categoryId: null,
                privateNotes: null,
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useRespondInvitationMutation(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({
        shareId: '33333333-3333-4333-8333-333333333333',
        decision: 'accept',
      });
    });

    const invalidatedKeys = invalidateSpy.mock.calls.map((c) => c[0]?.queryKey);
    expect(invalidatedKeys).toContainEqual(queryKeys.sharing.all);
    expect(invalidatedKeys).toContainEqual(queryKeys.transactions.all);
    expect(invalidatedKeys).toContainEqual(queryKeys.dashboard.all);
    expect(invalidatedKeys).toContainEqual(queryKeys.accounts.all);
  });

  it('automatically invalidates sharing cache when updateSharedFields receives 409 VERSION_CONFLICT', async () => {
    const queryClient = createAppQueryClient();
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: 'Version conflict',
            code: API_ERROR_CODES.VERSION_CONFLICT,
            requestId: 'req-conflict',
            details: { expectedVersion: 1, currentVersion: 2 },
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useUpdateSharedFieldsMutation(), { wrapper });

    await expect(
      result.current.mutateAsync({
        transactionId: '11111111-1111-4111-8111-111111111111',
        payload: { description: 'Novo', expectedVersion: 1 },
      }),
    ).rejects.toMatchObject({ code: API_ERROR_CODES.VERSION_CONFLICT });

    const invalidatedKeys = invalidateSpy.mock.calls.map((c) => c[0]?.queryKey);
    expect(invalidatedKeys).toContainEqual(queryKeys.sharing.all);
  });
});
