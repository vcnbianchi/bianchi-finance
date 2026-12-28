import type { TransactionType } from '@bianchi-finance/shared';

export interface TransactionLinks {
  financialAccountId: string | null;
  destinationFinancialAccountId: string | null;
  creditCardId: string | null;
  statementId: string | null;
  categoryId: string | null;
}

export function mergePatchTransactionLinks(
  existing: TransactionLinks & { type: TransactionType; occurredOn: string },
  patch: Partial<TransactionLinks> & { type?: TransactionType; occurredOn?: string },
): TransactionLinks {
  const nextType = patch.type ?? existing.type;
  const typeChanged = patch.type !== undefined && patch.type !== existing.type;

  if (typeChanged) {
    return {
      financialAccountId: patch.financialAccountId ?? null,
      destinationFinancialAccountId: patch.destinationFinancialAccountId ?? null,
      creditCardId: patch.creditCardId ?? null,
      statementId: patch.statementId ?? null,
      categoryId: patch.categoryId ?? null,
    };
  }

  if (nextType === 'expense') {
    const sentAccount = patch.financialAccountId !== undefined && patch.financialAccountId !== null;
    const sentCard = patch.creditCardId !== undefined && patch.creditCardId !== null;
    const sentStatement = patch.statementId !== undefined && patch.statementId !== null;
    const occurredOnChanged =
      patch.occurredOn !== undefined && patch.occurredOn !== existing.occurredOn;

    const categoryId = patch.categoryId !== undefined ? patch.categoryId : existing.categoryId;
    const destinationFinancialAccountId = patch.destinationFinancialAccountId ?? null;

    if (sentAccount && !sentCard && !sentStatement) {
      return {
        financialAccountId: patch.financialAccountId!,
        destinationFinancialAccountId,
        creditCardId: null,
        statementId: null,
        categoryId,
      };
    }

    if ((sentCard || sentStatement) && !sentAccount) {
      return {
        financialAccountId: null,
        destinationFinancialAccountId,
        creditCardId:
          patch.creditCardId !== undefined
            ? patch.creditCardId
            : sentStatement
              ? null
              : existing.creditCardId,
        statementId: sentStatement ? patch.statementId! : null,
        categoryId,
      };
    }

    const nextCreditCardId =
      patch.creditCardId !== undefined ? patch.creditCardId : existing.creditCardId;
    const nextStatementId =
      patch.statementId !== undefined
        ? patch.statementId
        : occurredOnChanged && nextCreditCardId
          ? null
          : existing.statementId;

    return {
      financialAccountId:
        patch.financialAccountId !== undefined
          ? patch.financialAccountId
          : existing.financialAccountId,
      destinationFinancialAccountId,
      creditCardId: nextCreditCardId,
      statementId: nextStatementId,
      categoryId,
    };
  }

  const nextStatementId =
    patch.statementId !== undefined ? patch.statementId : existing.statementId;
  const nextCreditCardId =
    patch.creditCardId !== undefined
      ? patch.creditCardId
      : nextType === 'statement_payment' && patch.statementId !== undefined
        ? null
        : existing.creditCardId;

  return {
    financialAccountId:
      patch.financialAccountId !== undefined
        ? patch.financialAccountId
        : existing.financialAccountId,
    destinationFinancialAccountId:
      patch.destinationFinancialAccountId !== undefined
        ? patch.destinationFinancialAccountId
        : existing.destinationFinancialAccountId,
    creditCardId: nextCreditCardId,
    statementId: nextStatementId,
    categoryId: patch.categoryId !== undefined ? patch.categoryId : existing.categoryId,
  };
}
