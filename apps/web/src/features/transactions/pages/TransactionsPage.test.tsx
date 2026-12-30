import type { CategoryDto, CreditCardDto, FinancialAccountDto, TransactionListResponse } from '@bianchi-finance/shared';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createJsonResponse, renderWithProviders } from '../../../test/renderWithProviders.js';
import { TransactionsPage } from './TransactionsPage.js';

const ACCOUNT_A: FinancialAccountDto = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Conta Corrente Itaú',
  type: 'checking',
  bankCode: 'itau',
  branchNumber: null,
  accountNumber: null,
  accountDigit: null,
  initialBalanceCents: 100000,
  currentBalanceCents: 88000,
  currencyCode: 'BRL',
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const CARD_A: CreditCardDto = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Cartão Itaú Visa',
  brand: 'visa',
  closingDay: 25,
  dueDay: 5,
  currencyCode: 'BRL',
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const CATEGORY_FOOD: CategoryDto = {
  id: '33333333-3333-4333-8333-333333333333',
  name: 'Alimentação',
  isDefault: true,
  transactionCount: 1,
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const TX_LIST_RESPONSE: TransactionListResponse = {
  transactions: [
    {
      id: '44444444-4444-4444-8444-444444444444',
      type: 'expense',
      description: 'Almoço Corporativo',
      amountCents: 20000,
      refundedAmountCents: 5000,
      reimbursedAmountCents: 3000,
      netAmountCents: 12000,
      currencyCode: 'BRL',
      occurredOn: '2026-04-10',
      financialAccountId: ACCOUNT_A.id,
      destinationFinancialAccountId: null,
      creditCardId: null,
      statementId: null,
      categoryId: CATEGORY_FOOD.id,
      installmentPurchaseId: null,
      installmentNumber: null,
      totalInstallments: null,
      importedDocumentId: null,
      splitRule: null,
      version: 2,
      createdAt: '2026-04-10T12:00:00.000Z',
      updatedAt: '2026-04-10T12:00:00.000Z',
    },
    {
      id: '55555555-5555-4555-8555-555555555555',
      type: 'expense',
      description: 'Monitor Ultrawide',
      amountCents: 10000,
      currencyCode: 'BRL',
      occurredOn: '2026-04-08',
      financialAccountId: null,
      destinationFinancialAccountId: null,
      creditCardId: CARD_A.id,
      statementId: '66666666-6666-4666-8666-666666666666',
      categoryId: null,
      installmentPurchaseId: '77777777-7777-4777-8777-777777777777',
      installmentNumber: 1,
      totalInstallments: 3,
      importedDocumentId: null,
      splitRule: 'equal',
      version: 1,
      createdAt: '2026-04-08T12:00:00.000Z',
      updatedAt: '2026-04-08T12:00:00.000Z',
    },
  ],
  pagination: { page: 1, pageSize: 20, totalItems: 2, totalPages: 1 },
  summary: {
    currencyCode: 'BRL',
    totalIncomeCents: 500000,
    totalExpenseCents: 22000,
    netBalanceCents: 478000,
    totalTransfersCents: 100000,
    totalStatementPaymentsCents: 10000,
  },
};

function stubTransactionsFetch(txList: TransactionListResponse) {
  const fetchMock = vi.fn().mockImplementation((input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.startsWith('/accounts')) return Promise.resolve(createJsonResponse({ accounts: [ACCOUNT_A] }));
    if (url === '/cards') return Promise.resolve(createJsonResponse({ creditCards: [CARD_A] }));
    if (url.startsWith('/cards/') && url.endsWith('/statements')) {
      return Promise.resolve(
        createJsonResponse({
          statements: [
            {
              id: '66666666-6666-4666-8666-666666666666',
              creditCardId: CARD_A.id,
              referenceYear: 2026,
              referenceMonth: 4,
              closingDate: '2026-04-25',
              dueDate: '2026-05-05',
              status: 'open',
              currencyCode: 'BRL',
              totalExpensesCents: 10000,
              paidAmountCents: 0,
              remainingBalanceCents: 10000,
              createdAt: '2026-04-01T00:00:00.000Z',
              updatedAt: '2026-04-01T00:00:00.000Z',
            },
          ],
        }),
      );
    }
    if (url.startsWith('/categories')) return Promise.resolve(createJsonResponse({ categories: [CATEGORY_FOOD] }));
    if (url.startsWith('/transactions')) return Promise.resolve(createJsonResponse(txList));
    return Promise.resolve(createJsonResponse({}, 404));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('TransactionsPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders summary cards, non-double-count note, gross vs. net expense values, and installment/shared badges', async () => {
    stubTransactionsFetch(TX_LIST_RESPONSE);

    renderWithProviders(<TransactionsPage />, { initialEntries: ['/transactions'] });

    const listRegion = screen.getByRole('region', { name: 'Lista de transações' });
    expect(await within(listRegion).findByText('Almoço Corporativo')).toBeInTheDocument();

    const summaryRegion = screen.getByRole('region', { name: 'Resumo das transações filtradas' });
    expect(within(summaryRegion).getByText(/5\.000,00/)).toBeInTheDocument();
    expect(within(summaryRegion).getByText(/220,00/)).toBeInTheDocument();
    expect(within(summaryRegion).getByText(/não alteram receitas\/despesas/i)).toBeInTheDocument();

    expect(within(listRegion).getByText(/200,00/)).toBeInTheDocument();
    expect(within(listRegion).getByText(/Líquido:/)).toBeInTheDocument();
    expect(within(listRegion).getByText(/120,00/)).toBeInTheDocument();

    expect(within(listRegion).getByText('Monitor Ultrawide')).toBeInTheDocument();
    expect(within(listRegion).getByText('Compartilhada')).toBeInTheDocument();
    expect(within(listRegion).getByRole('button', { name: /1\/3/ })).toBeInTheDocument();
  });

  it('renders filtered empty state message when URL filters return no transactions', async () => {
    stubTransactionsFetch({
      transactions: [],
      pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 1 },
      summary: {
        currencyCode: 'BRL',
        totalIncomeCents: 0,
        totalExpenseCents: 0,
        netBalanceCents: 0,
        totalTransfersCents: 0,
        totalStatementPaymentsCents: 0,
      },
    });

    renderWithProviders(<TransactionsPage />, { initialEntries: ['/transactions?search=inexistente'] });

    expect(await screen.findByText('Nenhuma transação encontrada para os filtros selecionados.')).toBeInTheDocument();
  });
});
