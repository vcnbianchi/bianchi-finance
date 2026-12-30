import type { YearMonth } from '@bianchi-finance/shared';
import type { QueryClient } from '@tanstack/react-query';

export const queryKeys = {
  auth: {
    all: ['auth'] as const,
    me: () => ['auth', 'me'] as const,
    config: () => ['auth', 'config'] as const,
  },
  health: {
    all: ['health'] as const,
    status: () => ['health', 'status'] as const,
  },
  dashboard: {
    all: ['dashboard'] as const,
    month: (period: YearMonth) => ['dashboard', period.year, period.month] as const,
  },
  accounts: {
    all: ['accounts'] as const,
  },
  creditCards: {
    all: ['credit-cards'] as const,
  },
  statements: {
    all: ['statements'] as const,
    byCard: (creditCardId: string) => ['statements', creditCardId] as const,
  },
  categories: {
    all: ['categories'] as const,
  },
  transactions: {
    all: ['transactions'] as const,
    list: (filters: Record<string, unknown>) => ['transactions', 'list', filters] as const,
  },
  installmentPurchases: {
    all: ['installment-purchases'] as const,
    detail: (id: string) => ['installment-purchases', id] as const,
  },
  expenseAdjustments: {
    all: ['expense-adjustments'] as const,
    byTransaction: (transactionId: string) => ['expense-adjustments', transactionId] as const,
  },
  documents: {
    all: ['documents'] as const,
  },
  importBatches: {
    all: ['import-batches'] as const,
    detail: (batchId: string) => ['import-batches', batchId] as const,
  },
  sharing: {
    all: ['sharing'] as const,
    invitations: () => ['sharing', 'invitations'] as const,
    transactions: () => ['sharing', 'transactions'] as const,
    balances: () => ['sharing', 'balances'] as const,
    audit: (transactionId: string) => ['sharing', 'audit', transactionId] as const,
  },
} as const;

export async function invalidateAfterAccountMutation(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.accounts.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.sharing.balances() }),
  ]);
}

export async function invalidateAfterCardMutation(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.creditCards.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.statements.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
  ]);
}

export async function invalidateAfterCategoryMutation(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.categories.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.sharing.transactions() }),
  ]);
}

export async function invalidateAfterTransactionMutation(
  queryClient: QueryClient,
  affectedCardIds?: string[],
): Promise<void> {
  const tasks: Array<Promise<void>> = [
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.accounts.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.installmentPurchases.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.sharing.transactions() }),
  ];

  if (affectedCardIds && affectedCardIds.length > 0) {
    for (const cardId of affectedCardIds) {
      tasks.push(queryClient.invalidateQueries({ queryKey: queryKeys.statements.byCard(cardId) }));
    }
  } else {
    tasks.push(queryClient.invalidateQueries({ queryKey: queryKeys.statements.all }));
  }

  await Promise.all(tasks);
}

export async function invalidateAfterAdjustmentMutation(
  queryClient: QueryClient,
  transactionId?: string,
): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all }),
    transactionId
      ? queryClient.invalidateQueries({ queryKey: queryKeys.expenseAdjustments.byTransaction(transactionId) })
      : queryClient.invalidateQueries({ queryKey: queryKeys.expenseAdjustments.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.accounts.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.statements.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.sharing.all }),
  ]);
}

export async function invalidateAfterDocumentMutation(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.documents.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.importBatches.all }),
  ]);
}

export async function invalidateAfterImportConfirm(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.documents.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.importBatches.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.accounts.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.statements.all }),
  ]);
}

export async function invalidateAfterSharingMutation(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.sharing.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.transactions.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.accounts.all }),
  ]);
}

export async function invalidateAfterSettlementMutation(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.sharing.balances() }),
    queryClient.invalidateQueries({ queryKey: queryKeys.accounts.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
  ]);
}
