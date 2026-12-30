import type { DashboardResponse } from '@bianchi-finance/shared';
import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createJsonResponse, renderWithProviders } from '../../../test/renderWithProviders.js';
import { AuthSessionProvider } from '../../auth/index.js';
import { DashboardPage } from './DashboardPage.js';

const USER = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Victor Bianchi',
  email: 'victor@exemplo.com',
  timezone: 'America/Sao_Paulo',
  defaultCurrencyCode: 'BRL',
};

const DASHBOARD_APRIL: DashboardResponse = {
  referenceYear: 2026,
  referenceMonth: 4,
  currencyCode: 'BRL',
  consolidatedBalanceCents: 565000,
  accounts: [
    {
      id: '22222222-2222-4222-8222-222222222222',
      name: 'Conta Principal',
      type: 'checking',
      bankCode: 'itau',
      initialBalanceCents: 100000,
      currentBalanceCents: 565000,
      currencyCode: 'BRL',
    },
  ],
  monthlySummary: {
    totalIncomeCents: 500000,
    totalExpenseCents: 35000,
    netBalanceCents: 465000,
  },
  expensesByCategory: [
    {
      categoryId: '33333333-3333-4333-8333-333333333333',
      categoryName: 'Alimentação',
      totalExpenseCents: 35000,
      transactionCount: 2,
    },
  ],
  statements: [
    {
      statementId: '44444444-4444-4444-8444-444444444444',
      creditCardId: '55555555-5555-4555-8555-555555555555',
      creditCardName: 'Itaú Black',
      creditCardBrand: 'visa',
      referenceYear: 2026,
      referenceMonth: 4,
      closingDate: '2026-04-25',
      dueDate: '2026-05-05',
      status: 'open',
      currencyCode: 'BRL',
      totalExpensesCents: 10000,
      paidAmountCents: 0,
      remainingBalanceCents: 10000,
    },
  ],
  totalStatementsExpensesCents: 10000,
  totalStatementsRemainingCents: 10000,
  participantBalances: [
    {
      counterpartyUserId: '66666666-6666-4666-8666-666666666666',
      counterpartyName: 'Mariana',
      netBalanceCents: 12000,
      currencyCode: 'BRL',
    },
  ],
  totalReceivableCents: 12000,
  totalPayableCents: 0,
};

const DASHBOARD_MARCH: DashboardResponse = {
  ...DASHBOARD_APRIL,
  referenceYear: 2026,
  referenceMonth: 3,
  monthlySummary: {
    totalIncomeCents: 400000,
    totalExpenseCents: 150000,
    netBalanceCents: 250000,
  },
  expensesByCategory: [],
  participantBalances: [],
  totalReceivableCents: 0,
};

describe('DashboardPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders consolidated balances, accounts, statements, shared balances, categories, and switches months', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockImplementation((input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === '/auth/me') return Promise.resolve(createJsonResponse({ user: USER }));
      if (url === '/auth/config') {
        return Promise.resolve(createJsonResponse({ registrationEnabled: false, emailDeliveryConfigured: true }));
      }
      if (url === '/dashboard?year=2026&month=4') {
        return Promise.resolve(createJsonResponse(DASHBOARD_APRIL));
      }
      if (url === '/dashboard?year=2026&month=3') {
        return Promise.resolve(createJsonResponse(DASHBOARD_MARCH));
      }
      return Promise.resolve(createJsonResponse({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(
      <AuthSessionProvider>
        <DashboardPage />
      </AuthSessionProvider>,
      { initialEntries: ['/?year=2026&month=4'] },
    );

    expect(await screen.findByRole('heading', { name: 'Olá, Victor Bianchi' })).toBeInTheDocument();

    const summary = await screen.findByRole('region', { name: 'Resumo financeiro do mês' });
    expect(within(summary).getByText(/5\.650,00/)).toBeInTheDocument();
    expect(within(summary).getByText(/5\.000,00/)).toBeInTheDocument();
    expect(within(summary).getByText(/350,00/)).toBeInTheDocument();
    expect(within(summary).getByText(/4\.650,00/)).toBeInTheDocument();

    expect(
      within(screen.getByRole('region', { name: 'Saldos por conta financeira' })).getByText('Conta Principal'),
    ).toBeInTheDocument();
    expect(screen.getByText('Itaú Black')).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Saldos entre participantes' })).getByText('Mariana'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Despesas por categoria no mês' })).getByText('Alimentação'),
    ).toBeInTheDocument();

    // Navigate to previous month (March 2026)
    await user.click(screen.getByRole('button', { name: 'Mês anterior' }));

    await waitFor(() => {
      expect(
        within(screen.getByRole('region', { name: 'Resumo financeiro do mês' })).getByText(/4\.000,00/),
      ).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledWith('/dashboard?year=2026&month=3', expect.anything());
  });

  it('shows an error message with retry button when /dashboard fails', async () => {
    const user = userEvent.setup();
    let shouldFail = true;
    const fetchMock = vi.fn().mockImplementation((input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === '/auth/me') return Promise.resolve(createJsonResponse({ user: USER }));
      if (url === '/auth/config') {
        return Promise.resolve(createJsonResponse({ registrationEnabled: false, emailDeliveryConfigured: true }));
      }
      if (url.startsWith('/dashboard')) {
        if (shouldFail) {
          return Promise.resolve(
            createJsonResponse(
              { error: 'Falha temporária no painel.', code: 'INTERNAL_ERROR', requestId: 'r-500' },
              500,
            ),
          );
        }
        return Promise.resolve(createJsonResponse(DASHBOARD_APRIL));
      }
      return Promise.resolve(createJsonResponse({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    renderWithProviders(
      <AuthSessionProvider>
        <DashboardPage />
      </AuthSessionProvider>,
      { initialEntries: ['/?year=2026&month=4'], queryClient },
    );

    expect(await screen.findByText(/Erro interno inesperado.*r-500/i)).toBeInTheDocument();
    shouldFail = false;
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));

    expect(await screen.findByRole('region', { name: 'Resumo financeiro do mês' })).toBeInTheDocument();
  });
});
