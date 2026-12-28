import type { CategoryRepository } from '../../domain/repositories/categoryRepository.js';
import type { CreditCardRepository } from '../../domain/repositories/creditCardRepository.js';
import type { ExpenseAdjustmentRepository } from '../../domain/repositories/expenseAdjustmentRepository.js';
import type { FinancialAccountRepository } from '../../domain/repositories/financialAccountRepository.js';
import type { InstallmentPurchaseRepository } from '../../domain/repositories/installmentPurchaseRepository.js';
import type { StatementRepository } from '../../domain/repositories/statementRepository.js';
import type { TransactionRepository } from '../../domain/repositories/transactionRepository.js';

/**
 * Deletes all private Ledger records owned by a user during AccountDeletionRequestedEvent.
 * Note: Sharing runs before this cleanup (or detaches preserved shared transactions first)
 * so only remaining private transactions owned by userId are deleted here.
 */
export class CleanupUserLedgerUseCase {
  constructor(
    private readonly adjustmentRepository: ExpenseAdjustmentRepository,
    private readonly transactionRepository: TransactionRepository,
    private readonly installmentPurchaseRepository: InstallmentPurchaseRepository,
    private readonly statementRepository: StatementRepository,
    private readonly creditCardRepository: CreditCardRepository,
    private readonly financialAccountRepository: FinancialAccountRepository,
    private readonly categoryRepository: CategoryRepository,
  ) {}

  public async execute(ownerUserId: string): Promise<void> {
    await this.adjustmentRepository.deleteAllByOwner(ownerUserId);
    await this.transactionRepository.deleteAllByOwner(ownerUserId);
    await this.installmentPurchaseRepository.deleteAllByOwner(ownerUserId);
    await this.statementRepository.deleteAllByOwner(ownerUserId);
    await this.creditCardRepository.deleteAllByOwner(ownerUserId);
    await this.financialAccountRepository.deleteAllByOwner(ownerUserId);
    await this.categoryRepository.deleteAllByOwner(ownerUserId);
  }
}
