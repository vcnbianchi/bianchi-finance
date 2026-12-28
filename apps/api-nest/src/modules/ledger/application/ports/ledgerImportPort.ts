import type { DuplicateCandidateTransactionDto, ImportBatchItemType } from '@bianchi-finance/shared';

export interface LedgerImportPort {
  assertDestinationsOwned(
    ownerUserId: string,
    links: {
      financialAccountId?: string | null;
      creditCardId?: string | null;
      categoryId?: string | null;
    },
  ): Promise<void>;
  findDuplicateCandidates(
    ownerUserId: string,
    params: {
      minOccurredOn: string;
      maxOccurredOn: string;
      amountCentsList: number[];
    },
  ): Promise<DuplicateCandidateTransactionDto[]>;
  getTransactionsSummaryByIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<Map<string, DuplicateCandidateTransactionDto>>;
  assertOwnedTransactionForLinking(ownerUserId: string, transactionId: string): Promise<void>;
  createImportedTransaction(
    ownerUserId: string,
    input: {
      type: ImportBatchItemType;
      description: string;
      amountCents: number;
      occurredOn: string;
      financialAccountId: string | null;
      creditCardId: string | null;
      categoryId: string | null;
      importedDocumentId: string;
    },
  ): Promise<{ id: string; statementId: string | null }>;
  linkDocumentToTransaction(
    ownerUserId: string,
    transactionId: string,
    importedDocumentId: string,
  ): Promise<{ previousImportedDocumentId: string | null }>;
  reconcileStatementsStatuses(
    statementIds: readonly string[],
    ownerUserId: string,
  ): Promise<void>;
}
