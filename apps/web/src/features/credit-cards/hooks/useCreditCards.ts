import type { CreateCardBodyInput, StatementDto, UpdateCardBodyInput } from '@bianchi-finance/shared';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef } from 'react';
import { invalidateAfterCardMutation, queryKeys } from '../../../shared/api/index.js';
import {
  STATEMENT_TRANSACTIONS_PAGE_SIZE,
  archiveCreditCard,
  createCreditCard,
  listCardStatements,
  listCreditCards,
  listStatementTransactions,
  unarchiveCreditCard,
  updateCreditCard,
} from '../api/creditCardsApi.js';

export function useCreditCardsQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.creditCards.all,
    queryFn: ({ signal }) => listCreditCards(signal),
    enabled,
  });
}

export function useCardStatementsQuery(creditCardId: string | null) {
  return useQuery({
    queryKey: queryKeys.statements.byCard(creditCardId ?? ''),
    queryFn: ({ signal }) => listCardStatements(creditCardId!, signal),
    enabled: Boolean(creditCardId),
  });
}

export function useStatementTransactionsQuery(creditCardId: string | null, statementId: string | null) {
  return useQuery({
    queryKey: queryKeys.transactions.list({
      creditCardId: creditCardId ?? '',
      statementId: statementId ?? '',
      pageSize: STATEMENT_TRANSACTIONS_PAGE_SIZE,
    }),
    queryFn: ({ signal }) => listStatementTransactions(creditCardId!, statementId!, signal),
    enabled: Boolean(creditCardId && statementId),
  });
}

const EMPTY_STATEMENTS: StatementDto[] = [];

export function useStatementsByCards(cardIds: readonly string[]) {
  const queries = useQueries({
    queries: cardIds.map((cardId) => ({
      queryKey: queryKeys.statements.byCard(cardId),
      queryFn: ({ signal }: { signal: AbortSignal }) => listCardStatements(cardId, signal),
    })),
  });

  const previousRef = useRef<Record<string, StatementDto[]>>({});

  const statementsByCard = useMemo(() => {
    const prev = previousRef.current;
    const prevKeys = Object.keys(prev);
    let unchanged = prevKeys.length === cardIds.length;

    const next: Record<string, StatementDto[]> = {};
    cardIds.forEach((cardId, idx) => {
      const list = queries[idx]?.data ?? EMPTY_STATEMENTS;
      next[cardId] = list;
      if (unchanged && prev[cardId] !== list) {
        unchanged = false;
      }
    });

    if (unchanged) {
      return prev;
    }
    previousRef.current = next;
    return next;
  }, [cardIds, queries]);

  const isPending = queries.some((q) => q.isPending);

  return { statementsByCard, isPending };
}

export function useCreateCreditCardMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateCardBodyInput) => createCreditCard(payload),
    onSuccess: async () => {
      await invalidateAfterCardMutation(queryClient);
    },
  });
}

export function useUpdateCreditCardMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateCardBodyInput }) => updateCreditCard(id, payload),
    onSuccess: async () => {
      await invalidateAfterCardMutation(queryClient);
    },
  });
}

export function useArchiveCreditCardMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => archiveCreditCard(id),
    onSuccess: async () => {
      await invalidateAfterCardMutation(queryClient);
    },
  });
}

export function useUnarchiveCreditCardMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => unarchiveCreditCard(id),
    onSuccess: async () => {
      await invalidateAfterCardMutation(queryClient);
    },
  });
}
