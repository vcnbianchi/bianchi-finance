import { describe, expect, it } from 'vitest';
import { createExpenseAdjustmentBodySchema, expenseAdjustmentListResponseSchema } from './expense-adjustments.js';
import {
  createInstallmentPurchaseBodySchema,
  installmentPurchaseDetailResponseSchema,
} from './installment-purchases.js';
import {
  createTransactionBodySchema,
  listTransactionsQuerySchema,
  transactionListResponseSchema,
  updateTransactionBodySchema,
} from './transactions.js';

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const UUID_3 = '33333333-3333-4333-8333-333333333333';
const NOW_ISO = '2026-04-01T12:00:00.000Z';

describe('Transactions, installment purchases, and expense adjustments contracts', () => {
  it('validates transaction input, query coercion, and paginated list response', () => {
    const validCreate = createTransactionBodySchema.parse({
      type: 'expense',
      description: '  Mercado  ',
      amountCents: 15990,
      occurredOn: '2026-04-01',
      financialAccountId: UUID_1,
    });
    expect(validCreate.description).toBe('Mercado');

    expect(
      createTransactionBodySchema.safeParse({
        type: 'expense',
        description: 'Zero',
        amountCents: 0,
        occurredOn: '2026-04-01',
      }).success,
    ).toBe(false);

    expect(updateTransactionBodySchema.safeParse({}).success).toBe(false);
    expect(updateTransactionBodySchema.safeParse({ expectedVersion: 1 }).success).toBe(false);
    expect(updateTransactionBodySchema.safeParse({ description: 'Novo', expectedVersion: 2 }).success).toBe(true);

    const parsedQuery = listTransactionsQuerySchema.parse({
      categoryId: 'uncategorized',
      page: '2',
      pageSize: '50',
    });
    expect(parsedQuery).toEqual({
      categoryId: 'uncategorized',
      page: 2,
      pageSize: 50,
    });

    const parsedList = transactionListResponseSchema.parse({
      transactions: [
        {
          id: UUID_1,
          type: 'expense',
          description: 'Mercado',
          amountCents: 15990,
          refundedAmountCents: 1000,
          reimbursedAmountCents: 0,
          netAmountCents: 14990,
          currencyCode: 'BRL',
          occurredOn: '2026-04-01',
          financialAccountId: UUID_2,
          destinationFinancialAccountId: null,
          creditCardId: null,
          statementId: null,
          categoryId: UUID_3,
          installmentPurchaseId: null,
          installmentNumber: null,
          totalInstallments: null,
          importedDocumentId: null,
          splitRule: null,
          version: 1,
          createdAt: NOW_ISO,
          updatedAt: NOW_ISO,
        },
      ],
      pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
      summary: {
        currencyCode: 'BRL',
        totalIncomeCents: 0,
        totalExpenseCents: 14990,
        netBalanceCents: -14990,
        totalTransfersCents: 0,
        totalStatementPaymentsCents: 0,
      },
    });
    expect(parsedList.transactions).toHaveLength(1);
  });

  it('validates installment purchase creation and detail response', () => {
    expect(
      createInstallmentPurchaseBodySchema.safeParse({
        description: 'Notebook',
        totalAmountCents: 300000,
        totalInstallments: 1,
        purchaseDate: '2026-04-01',
        creditCardId: UUID_1,
      }).success,
    ).toBe(false);

    const detail = installmentPurchaseDetailResponseSchema.parse({
      installmentPurchase: {
        id: UUID_1,
        creditCardId: UUID_2,
        categoryId: null,
        description: 'Notebook',
        totalAmountCents: 300000,
        totalInstallments: 3,
        currencyCode: 'BRL',
        purchaseDate: '2026-04-01',
        createdAt: NOW_ISO,
        updatedAt: NOW_ISO,
      },
      installments: [
        {
          transactionId: UUID_3,
          installmentNumber: 1,
          totalInstallments: 3,
          amountCents: 100000,
          occurredOn: '2026-04-01',
          statementId: UUID_2,
          referenceYear: 2026,
          referenceMonth: 4,
          closingDate: '2026-04-10',
          dueDate: '2026-04-17',
          statementStatus: 'open',
        },
      ],
    });
    expect(detail.installments[0]?.statementStatus).toBe('open');
  });

  it('validates expense adjustment creation and list response', () => {
    expect(
      createExpenseAdjustmentBodySchema.safeParse({
        kind: 'refund',
        description: 'Estorno parcial',
        amountCents: 2500,
        occurredOn: '2026-04-02',
      }).success,
    ).toBe(true);

    expect(
      createExpenseAdjustmentBodySchema.safeParse({
        kind: 'invalid',
        description: 'Estorno parcial',
        amountCents: 2500,
        occurredOn: '2026-04-02',
      }).success,
    ).toBe(false);

    expect(
      expenseAdjustmentListResponseSchema.parse({
        adjustments: [
          {
            id: UUID_1,
            originalTransactionId: UUID_2,
            kind: 'reimbursement',
            description: 'Reembolso empresa',
            amountCents: 2500,
            currencyCode: 'BRL',
            occurredOn: '2026-04-02',
            financialAccountId: UUID_3,
            creditCardId: null,
            statementId: null,
            createdAt: NOW_ISO,
          },
        ],
      }).adjustments,
    ).toHaveLength(1);
  });
});
