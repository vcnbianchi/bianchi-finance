import type { StatementStatus, TransactionType } from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import { NotFoundError, ValidationError } from '../../../../shared/domain/errors/domainError.js';
import type { CategoryRepository } from '../../domain/repositories/categoryRepository.js';
import type { CreditCardRepository } from '../../domain/repositories/creditCardRepository.js';
import type { FinancialAccountRepository } from '../../domain/repositories/financialAccountRepository.js';
import type { StatementRepository } from '../../domain/repositories/statementRepository.js';
import type { TransactionRepository } from '../../domain/repositories/transactionRepository.js';
import {
  computeStatementTotals,
  resolveStatementCycleForDate,
  type StatementTotals,
} from '../../domain/services/statementCycle.js';
import type { TransactionLinks } from '../../domain/services/transactionLinkPolicy.js';
import type { AccountExternalFlowPort } from '../ports/accountExternalFlowPort.js';

export interface TransactionWriteInput extends TransactionLinks {
  type: TransactionType;
  description: string;
  amountCents: number;
  occurredOn: string;
}

export interface ResolvedTransactionFields {
  type: TransactionType;
  description: string;
  amountCents: number;
  occurredOn: string;
  financialAccountId: string | null;
  destinationFinancialAccountId: string | null;
  statementId: string | null;
  categoryId: string | null;
}

export class LedgerAccountBalanceService {
  constructor(
    private readonly transactionRepository: TransactionRepository,
    private readonly externalFlowPort: AccountExternalFlowPort,
  ) {}

  public async getFlowDeltasByAccountId(
    ownerUserId: string,
    accountId?: string,
  ): Promise<Map<string, number>> {
    const [ledgerDeltas, externalDeltas] = await Promise.all([
      this.transactionRepository.getLedgerAccountFlowDeltas(ownerUserId, accountId),
      this.externalFlowPort.getExternalAccountFlowDeltas(ownerUserId, accountId),
    ]);

    const merged = new Map<string, number>(ledgerDeltas);
    for (const [id, delta] of externalDeltas.entries()) {
      merged.set(id, (merged.get(id) ?? 0) + delta);
    }
    return merged;
  }
}

export class LedgerStatementReconciler {
  constructor(
    private readonly statementRepository: StatementRepository,
    private readonly clock: Clock,
  ) {}

  public async getStatementTotalsMap(
    ownerUserId: string,
    statementIds?: readonly string[],
  ): Promise<Map<string, StatementTotals>> {
    if (statementIds && statementIds.length === 0) {
      return new Map();
    }

    const todayIsoBrt = this.clock.todayIsoBrt();
    const rawMap = await this.statementRepository.getRawTotalsByIds(ownerUserId, statementIds);
    const result = new Map<string, StatementTotals>();

    for (const [statementId, raw] of rawMap.entries()) {
      result.set(
        statementId,
        computeStatementTotals({
          closingDate: raw.closingDate,
          todayIsoBrt,
          totalExpensesCents: raw.totalExpensesCents,
          refundCreditsCents: raw.refundCreditsCents,
          paidAmountCents: raw.paidAmountCents,
        }),
      );
    }

    return result;
  }

  public async reconcileStatuses(
    statementIds: readonly string[],
    ownerUserId: string,
  ): Promise<Map<string, StatementStatus>> {
    const uniqueIds = Array.from(new Set(statementIds));
    const nextStatusById = new Map<string, StatementStatus>();
    if (uniqueIds.length === 0) return nextStatusById;

    const todayIsoBrt = this.clock.todayIsoBrt();
    const rawMap = await this.statementRepository.getRawTotalsByIds(ownerUserId, uniqueIds);

    const idsToUpdateByStatus: Record<StatementStatus, string[]> = {
      open: [],
      closed: [],
      paid: [],
    };

    for (const [statementId, raw] of rawMap.entries()) {
      const computed = computeStatementTotals({
        closingDate: raw.closingDate,
        todayIsoBrt,
        totalExpensesCents: raw.totalExpensesCents,
        refundCreditsCents: raw.refundCreditsCents,
        paidAmountCents: raw.paidAmountCents,
      });
      nextStatusById.set(statementId, computed.status);
      if (raw.storedStatus !== computed.status) {
        idsToUpdateByStatus[computed.status].push(statementId);
      }
    }

    for (const status of ['open', 'closed', 'paid'] as const) {
      const ids = idsToUpdateByStatus[status];
      if (ids.length > 0) {
        await this.statementRepository.updateStatusBulk(ownerUserId, ids, status);
      }
    }

    return nextStatusById;
  }
}

export class TransactionLinkResolver {
  constructor(
    private readonly accountRepository: FinancialAccountRepository,
    private readonly creditCardRepository: CreditCardRepository,
    private readonly statementRepository: StatementRepository,
    private readonly categoryRepository: CategoryRepository,
  ) {}

  public async assertAccountOwned(
    accountId: string,
    ownerUserId: string,
    message = 'Conta financeira não encontrada.',
  ): Promise<void> {
    const account = await this.accountRepository.findByIdAndOwner(accountId, ownerUserId);
    if (!account) {
      throw new NotFoundError(message, 'FINANCIAL_ACCOUNT_NOT_FOUND');
    }
  }

  public async assertCategoryOwned(categoryId: string, ownerUserId: string): Promise<void> {
    const category = await this.categoryRepository.findByIdAndOwner(categoryId, ownerUserId);
    if (!category) {
      throw new NotFoundError('Categoria não encontrada.', 'CATEGORY_NOT_FOUND');
    }
  }

  public async assertCreditCardOwned(creditCardId: string, ownerUserId: string) {
    const card = await this.creditCardRepository.findByIdAndOwner(creditCardId, ownerUserId);
    if (!card) {
      throw new NotFoundError('Cartão de crédito não encontrado.', 'CREDIT_CARD_NOT_FOUND');
    }
    return card;
  }

  public async assertStatementOwned(statementId: string, ownerUserId: string) {
    const stmt = await this.statementRepository.findByIdAndOwner(statementId, ownerUserId);
    if (!stmt) {
      throw new NotFoundError('Fatura não encontrada.', 'STATEMENT_NOT_FOUND');
    }
    return stmt;
  }

  public async resolveAndValidate(
    ownerUserId: string,
    input: TransactionWriteInput,
  ): Promise<{ fields: ResolvedTransactionFields; creditCardId: string | null }> {
    switch (input.type) {
      case 'income':
        return this.resolveIncome(ownerUserId, input);
      case 'expense':
        return this.resolveExpense(ownerUserId, input);
      case 'transfer':
        return this.resolveTransfer(ownerUserId, input);
      case 'statement_payment':
        return this.resolveStatementPayment(ownerUserId, input);
    }
  }

  private async resolveIncome(ownerUserId: string, input: TransactionWriteInput) {
    if (!input.financialAccountId) {
      throw new ValidationError(
        'Informe a conta financeira para registrar uma receita.',
        'MISSING_FINANCIAL_ACCOUNT',
      );
    }
    if (input.destinationFinancialAccountId || input.creditCardId || input.statementId) {
      throw new ValidationError(
        'Receitas devem ser vinculadas apenas a uma conta financeira.',
        'INVALID_INCOME_LINKS',
      );
    }
    await this.assertAccountOwned(input.financialAccountId, ownerUserId);
    if (input.categoryId) {
      await this.assertCategoryOwned(input.categoryId, ownerUserId);
    }
    return {
      fields: {
        type: 'income' as const,
        description: input.description,
        amountCents: input.amountCents,
        occurredOn: input.occurredOn,
        financialAccountId: input.financialAccountId,
        destinationFinancialAccountId: null,
        statementId: null,
        categoryId: input.categoryId,
      },
      creditCardId: null,
    };
  }

  private async resolveExpense(ownerUserId: string, input: TransactionWriteInput) {
    if (input.destinationFinancialAccountId) {
      throw new ValidationError(
        'Despesas não utilizam conta de destino.',
        'INVALID_EXPENSE_LINKS',
      );
    }

    const usesAccount = input.financialAccountId !== null;
    const usesCardOrStatement = input.creditCardId !== null || input.statementId !== null;

    if (usesAccount && usesCardOrStatement) {
      throw new ValidationError(
        'Escolha uma conta financeira ou um cartão de crédito, nunca ambos.',
        'AMBIGUOUS_EXPENSE_SOURCE',
      );
    }
    if (!usesAccount && !usesCardOrStatement) {
      throw new ValidationError(
        'Informe a conta financeira ou o cartão de crédito da despesa.',
        'MISSING_EXPENSE_SOURCE',
      );
    }

    if (input.categoryId) {
      await this.assertCategoryOwned(input.categoryId, ownerUserId);
    }

    if (usesAccount) {
      await this.assertAccountOwned(input.financialAccountId!, ownerUserId);
      return {
        fields: {
          type: 'expense' as const,
          description: input.description,
          amountCents: input.amountCents,
          occurredOn: input.occurredOn,
          financialAccountId: input.financialAccountId,
          destinationFinancialAccountId: null,
          statementId: null,
          categoryId: input.categoryId,
        },
        creditCardId: null,
      };
    }

    let resolvedStatement: { id: string; creditCardId: string };
    if (input.statementId) {
      resolvedStatement = await this.assertStatementOwned(input.statementId, ownerUserId);
      if (input.creditCardId && input.creditCardId !== resolvedStatement.creditCardId) {
        throw new ValidationError(
          'A fatura selecionada não pertence ao cartão informado.',
          'STATEMENT_CARD_MISMATCH',
        );
      }
    } else {
      const card = await this.assertCreditCardOwned(input.creditCardId!, ownerUserId);
      const cycle = resolveStatementCycleForDate(input.occurredOn, card.closingDay, card.dueDay);
      const [stmt] = await this.statementRepository.ensureForCycles(card.id, ownerUserId, [cycle]);
      resolvedStatement = stmt!;
    }

    return {
      fields: {
        type: 'expense' as const,
        description: input.description,
        amountCents: input.amountCents,
        occurredOn: input.occurredOn,
        financialAccountId: null,
        destinationFinancialAccountId: null,
        statementId: resolvedStatement.id,
        categoryId: input.categoryId,
      },
      creditCardId: resolvedStatement.creditCardId,
    };
  }

  private async resolveTransfer(ownerUserId: string, input: TransactionWriteInput) {
    if (!input.financialAccountId || !input.destinationFinancialAccountId) {
      throw new ValidationError(
        'Informe a conta de origem e a conta de destino da transferência.',
        'MISSING_TRANSFER_ACCOUNTS',
      );
    }
    if (input.financialAccountId === input.destinationFinancialAccountId) {
      throw new ValidationError(
        'A conta de destino deve ser diferente da conta de origem.',
        'SAME_TRANSFER_ACCOUNT',
      );
    }
    if (input.creditCardId || input.statementId) {
      throw new ValidationError(
        'Transferências ocorrem apenas entre contas financeiras.',
        'INVALID_TRANSFER_LINKS',
      );
    }
    if (input.categoryId) {
      throw new ValidationError(
        'Transferências não possuem categoria de receita ou despesa.',
        'TRANSFER_CANNOT_HAVE_CATEGORY',
      );
    }

    await this.assertAccountOwned(
      input.financialAccountId,
      ownerUserId,
      'Conta de origem não encontrada.',
    );
    await this.assertAccountOwned(
      input.destinationFinancialAccountId,
      ownerUserId,
      'Conta de destino não encontrada.',
    );

    return {
      fields: {
        type: 'transfer' as const,
        description: input.description,
        amountCents: input.amountCents,
        occurredOn: input.occurredOn,
        financialAccountId: input.financialAccountId,
        destinationFinancialAccountId: input.destinationFinancialAccountId,
        statementId: null,
        categoryId: null,
      },
      creditCardId: null,
    };
  }

  private async resolveStatementPayment(ownerUserId: string, input: TransactionWriteInput) {
    if (!input.financialAccountId || !input.statementId) {
      throw new ValidationError(
        'Informe a conta pagadora e a fatura para registrar um pagamento de fatura.',
        'MISSING_STATEMENT_PAYMENT_LINKS',
      );
    }
    if (input.destinationFinancialAccountId) {
      throw new ValidationError(
        'Pagamento de fatura não utiliza conta de destino.',
        'INVALID_STATEMENT_PAYMENT_LINKS',
      );
    }
    if (input.categoryId) {
      throw new ValidationError(
        'Pagamento de fatura não possui categoria de receita ou despesa.',
        'STATEMENT_PAYMENT_CANNOT_HAVE_CATEGORY',
      );
    }

    await this.assertAccountOwned(input.financialAccountId, ownerUserId);
    const ownedStmt = await this.assertStatementOwned(input.statementId, ownerUserId);
    if (input.creditCardId && input.creditCardId !== ownedStmt.creditCardId) {
      throw new ValidationError(
        'A fatura selecionada não pertence ao cartão informado.',
        'STATEMENT_CARD_MISMATCH',
      );
    }

    return {
      fields: {
        type: 'statement_payment' as const,
        description: input.description,
        amountCents: input.amountCents,
        occurredOn: input.occurredOn,
        financialAccountId: input.financialAccountId,
        destinationFinancialAccountId: null,
        statementId: ownedStmt.id,
        categoryId: null,
      },
      creditCardId: ownedStmt.creditCardId,
    };
  }
}
