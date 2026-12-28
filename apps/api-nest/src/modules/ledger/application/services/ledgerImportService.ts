import type { DuplicateCandidateTransactionDto, ImportBatchItemType } from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import { NotFoundError } from '../../../../shared/domain/errors/domainError.js';
import { Transaction } from '../../domain/entities/transaction.js';
import type { TransactionRepository } from '../../domain/repositories/transactionRepository.js';
import type { LedgerImportPort } from '../ports/ledgerImportPort.js';
import type {
  LedgerStatementReconciler,
  TransactionLinkResolver,
} from './ledgerBalanceService.js';

export class LedgerImportService implements LedgerImportPort {
  constructor(
    private readonly transactionRepository: TransactionRepository,
    private readonly linkResolver: TransactionLinkResolver,
    private readonly statementReconciler: LedgerStatementReconciler,
    private readonly clock: Clock,
  ) {}

  public async assertDestinationsOwned(
    ownerUserId: string,
    links: {
      financialAccountId?: string | null;
      creditCardId?: string | null;
      categoryId?: string | null;
    },
  ): Promise<void> {
    if (links.financialAccountId) {
      await this.linkResolver.assertAccountOwned(links.financialAccountId, ownerUserId);
    }
    if (links.creditCardId) {
      await this.linkResolver.assertCreditCardOwned(links.creditCardId, ownerUserId);
    }
    if (links.categoryId) {
      await this.linkResolver.assertCategoryOwned(links.categoryId, ownerUserId);
    }
  }

  public async findDuplicateCandidates(
    ownerUserId: string,
    params: { minOccurredOn: string; maxOccurredOn: string; amountCentsList: number[] },
  ): Promise<DuplicateCandidateTransactionDto[]> {
    return this.transactionRepository.findDuplicateCandidates(ownerUserId, params);
  }

  public async getTransactionsSummaryByIds(
    ownerUserId: string,
    transactionIds: readonly string[],
  ): Promise<Map<string, DuplicateCandidateTransactionDto>> {
    return this.transactionRepository.getSummariesByIds(ownerUserId, transactionIds);
  }

  public async assertOwnedTransactionForLinking(
    ownerUserId: string,
    transactionId: string,
  ): Promise<void> {
    const existing = await this.transactionRepository.findActiveByIdAndOwner(
      transactionId,
      ownerUserId,
    );
    if (!existing) {
      throw new NotFoundError(
        'Transação para vínculo não encontrada.',
        'LINK_TRANSACTION_NOT_FOUND',
      );
    }
  }

  public async createImportedTransaction(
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
  ): Promise<{ id: string; statementId: string | null }> {
    const resolved = await this.linkResolver.resolveAndValidate(ownerUserId, {
      type: input.type,
      description: input.description,
      amountCents: input.amountCents,
      occurredOn: input.occurredOn,
      financialAccountId: input.financialAccountId,
      destinationFinancialAccountId: null,
      creditCardId: input.creditCardId,
      statementId: null,
      categoryId: input.categoryId,
    });

    const entity = Transaction.create({
      ownerUserId,
      type: resolved.fields.type,
      description: resolved.fields.description,
      amountCents: resolved.fields.amountCents,
      occurredOn: resolved.fields.occurredOn,
      financialAccountId: resolved.fields.financialAccountId,
      destinationFinancialAccountId: null,
      creditCardId: resolved.creditCardId,
      statementId: resolved.fields.statementId,
      categoryId: resolved.fields.categoryId,
      importedDocumentId: input.importedDocumentId,
      now: this.clock.now(),
    });

    const persisted = await this.transactionRepository.create(entity);
    return {
      id: persisted.id,
      statementId: persisted.statementId,
    };
  }

  public async linkDocumentToTransaction(
    ownerUserId: string,
    transactionId: string,
    importedDocumentId: string,
  ): Promise<{ previousImportedDocumentId: string | null }> {
    const existing = await this.transactionRepository.findByIdAndOwnerForUpdate(
      transactionId,
      ownerUserId,
    );
    if (!existing || existing.isCancelled()) {
      throw new NotFoundError(
        'Transação para vínculo não encontrada.',
        'LINK_TRANSACTION_NOT_FOUND',
      );
    }

    await this.transactionRepository.setImportedDocumentId(
      transactionId,
      ownerUserId,
      importedDocumentId,
      this.clock.now(),
    );

    return { previousImportedDocumentId: existing.importedDocumentId };
  }

  public async reconcileStatementsStatuses(
    statementIds: readonly string[],
    ownerUserId: string,
  ): Promise<void> {
    await this.statementReconciler.reconcileStatuses(statementIds, ownerUserId);
  }
}
