import type { TransactionType } from '@bianchi-finance/shared';
import { ValidationError } from '../../../../shared/domain/errors/domainError.js';
import { assertDomainSameCurrency } from '../../../../shared/domain/value-objects/moneyCents.js';
import type { AccountPort } from '../../../accounts/index.js';
import type { CardPort } from '../../../cards/index.js';
import type { CategoryPort } from '../../../categories/index.js';
import type { StatementPort } from '../../../statements/index.js';
import type { TransactionLinks } from '../../domain/services/transactionLinkPolicy.js';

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
  currencyCode: string;
  occurredOn: string;
  financialAccountId: string | null;
  destinationFinancialAccountId: string | null;
  statementId: string | null;
  categoryId: string | null;
}

export class TransactionLinkResolver {
  constructor(
    private readonly accountPort: AccountPort,
    private readonly cardPort: CardPort,
    private readonly statementPort: StatementPort,
    private readonly categoryPort: CategoryPort,
  ) {}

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
      throw new ValidationError('Informe a conta financeira para registrar uma receita.', 'MISSING_FINANCIAL_ACCOUNT');
    }
    if (input.destinationFinancialAccountId || input.creditCardId || input.statementId) {
      throw new ValidationError('Receitas devem ser vinculadas apenas a uma conta financeira.', 'INVALID_INCOME_LINKS');
    }
    const account = await this.accountPort.assertOwned(input.financialAccountId, ownerUserId);
    if (input.categoryId) {
      await this.categoryPort.assertOwned(input.categoryId, ownerUserId);
    }
    return {
      fields: {
        type: 'income' as const,
        description: input.description,
        amountCents: input.amountCents,
        currencyCode: account.currencyCode,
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
      throw new ValidationError('Despesas não utilizam conta de destino.', 'INVALID_EXPENSE_LINKS');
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
      await this.categoryPort.assertOwned(input.categoryId, ownerUserId);
    }

    if (usesAccount) {
      const account = await this.accountPort.assertOwned(input.financialAccountId!, ownerUserId);
      return {
        fields: {
          type: 'expense' as const,
          description: input.description,
          amountCents: input.amountCents,
          currencyCode: account.currencyCode,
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
    let currencyCode: string;
    if (input.statementId) {
      resolvedStatement = await this.statementPort.assertOwned(input.statementId, ownerUserId);
      if (input.creditCardId && input.creditCardId !== resolvedStatement.creditCardId) {
        throw new ValidationError('A fatura selecionada não pertence ao cartão informado.', 'STATEMENT_CARD_MISMATCH');
      }
      const card = await this.cardPort.assertOwned(resolvedStatement.creditCardId, ownerUserId);
      currencyCode = card.currencyCode;
    } else {
      const card = await this.cardPort.assertOwned(input.creditCardId!, ownerUserId);
      const cycle = card.billingCycle.resolveCycleForDate(input.occurredOn);
      const [stmt] = await this.statementPort.ensureForCycles(card.id, ownerUserId, [cycle]);
      resolvedStatement = stmt!;
      currencyCode = card.currencyCode;
    }

    return {
      fields: {
        type: 'expense' as const,
        description: input.description,
        amountCents: input.amountCents,
        currencyCode,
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
      throw new ValidationError('A conta de destino deve ser diferente da conta de origem.', 'SAME_TRANSFER_ACCOUNT');
    }
    if (input.creditCardId || input.statementId) {
      throw new ValidationError('Transferências ocorrem apenas entre contas financeiras.', 'INVALID_TRANSFER_LINKS');
    }
    if (input.categoryId) {
      throw new ValidationError(
        'Transferências não possuem categoria de receita ou despesa.',
        'TRANSFER_CANNOT_HAVE_CATEGORY',
      );
    }

    const sourceAccount = await this.accountPort.assertOwned(
      input.financialAccountId,
      ownerUserId,
      'Conta de origem não encontrada.',
    );
    const destAccount = await this.accountPort.assertOwned(
      input.destinationFinancialAccountId,
      ownerUserId,
      'Conta de destino não encontrada.',
    );
    const currencyCode = assertDomainSameCurrency(
      sourceAccount.currencyCode,
      destAccount.currencyCode,
      'Transferências só podem ocorrer entre contas financeiras da mesma moeda.',
    );

    return {
      fields: {
        type: 'transfer' as const,
        description: input.description,
        amountCents: input.amountCents,
        currencyCode,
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
      throw new ValidationError('Pagamento de fatura não utiliza conta de destino.', 'INVALID_STATEMENT_PAYMENT_LINKS');
    }
    if (input.categoryId) {
      throw new ValidationError(
        'Pagamento de fatura não possui categoria de receita ou despesa.',
        'STATEMENT_PAYMENT_CANNOT_HAVE_CATEGORY',
      );
    }

    const account = await this.accountPort.assertOwned(input.financialAccountId, ownerUserId);
    const ownedStmt = await this.statementPort.assertOwned(input.statementId, ownerUserId);
    if (input.creditCardId && input.creditCardId !== ownedStmt.creditCardId) {
      throw new ValidationError('A fatura selecionada não pertence ao cartão informado.', 'STATEMENT_CARD_MISMATCH');
    }
    const card = await this.cardPort.assertOwned(ownedStmt.creditCardId, ownerUserId);
    const currencyCode = assertDomainSameCurrency(
      account.currencyCode,
      card.currencyCode,
      'A conta pagadora e o cartão da fatura devem possuir a mesma moeda.',
    );

    return {
      fields: {
        type: 'statement_payment' as const,
        description: input.description,
        amountCents: input.amountCents,
        currencyCode,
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
