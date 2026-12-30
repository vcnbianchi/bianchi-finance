import {
  API_ERROR_CODES,
  type CreditCardDto,
  type FinancialAccountDto,
  type StatementDto,
  type TransactionDto,
} from '@bianchi-finance/shared';
import { FluentProvider, webLightTheme } from '@fluentui/react-components';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppQueryClient, setMemoryCsrfToken } from '../../../shared/api/index.js';
import { createJsonResponse } from '../../../test/renderWithProviders.js';
import { TransactionFormDialog } from './TransactionFormDialog.js';

const ACCOUNT_A: FinancialAccountDto = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Conta Principal',
  type: 'checking',
  bankCode: 'nubank',
  branchNumber: null,
  accountNumber: null,
  accountDigit: null,
  initialBalanceCents: 100000,
  currentBalanceCents: 100000,
  currencyCode: 'BRL',
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const CARD_A: CreditCardDto = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Cartão Visa Gold',
  brand: 'visa',
  closingDay: 25,
  dueDay: 5,
  currencyCode: 'BRL',
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const STATEMENT_A: StatementDto = {
  id: '33333333-3333-4333-8333-333333333333',
  creditCardId: CARD_A.id,
  referenceYear: 2026,
  referenceMonth: 4,
  closingDate: '2026-04-25',
  dueDate: '2026-05-05',
  status: 'open',
  currencyCode: 'BRL',
  totalExpensesCents: 0,
  paidAmountCents: 0,
  remainingBalanceCents: 0,
  createdAt: '2026-04-01T00:00:00.000Z',
};

const EXISTING_TX: TransactionDto = {
  id: '44444444-4444-4444-8444-444444444444',
  type: 'expense',
  description: 'Mercado Antigo',
  amountCents: 15000,
  currencyCode: 'BRL',
  occurredOn: '2026-04-10',
  financialAccountId: ACCOUNT_A.id,
  destinationFinancialAccountId: null,
  creditCardId: null,
  statementId: null,
  categoryId: null,
  installmentPurchaseId: null,
  installmentNumber: null,
  totalInstallments: null,
  importedDocumentId: null,
  splitRule: null,
  version: 3,
  createdAt: '2026-04-10T10:00:00.000Z',
  updatedAt: '2026-04-10T10:00:00.000Z',
};

describe('TransactionFormDialog (ADR-0013 / ADR-0014)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('preserves unsaved user input when parent re-renders with fresh accounts/statements references', async () => {
    const user = userEvent.setup();
    const queryClient = createAppQueryClient();
    const onClose = vi.fn();

    const { rerender } = render(
      <FluentProvider theme={webLightTheme}>
        <QueryClientProvider client={queryClient}>
          <TransactionFormDialog
            open
            editingTx={null}
            accounts={[ACCOUNT_A]}
            creditCards={[]}
            categories={[]}
            statementsByCard={{}}
            statementById={new Map<string, StatementDto>()}
            onClose={onClose}
          />
        </QueryClientProvider>
      </FluentProvider>,
    );

    const descriptionInput = screen.getByLabelText(/Descrição/i);
    await user.type(descriptionInput, 'Compra digitada pelo usuário');
    expect(descriptionInput).toHaveValue('Compra digitada pelo usuário');

    // Simulate a background refetch passing fresh array/object references while dialog stays open
    rerender(
      <FluentProvider theme={webLightTheme}>
        <QueryClientProvider client={queryClient}>
          <TransactionFormDialog
            open
            editingTx={null}
            accounts={[{ ...ACCOUNT_A }]}
            creditCards={[]}
            categories={[]}
            statementsByCard={{}}
            statementById={new Map<string, StatementDto>()}
            onClose={onClose}
          />
        </QueryClientProvider>
      </FluentProvider>,
    );

    expect(screen.getByLabelText(/Descrição/i)).toHaveValue('Compra digitada pelo usuário');
  });

  it('previews installment breakdown and submits to /installment-purchases with Idempotency-Key', async () => {
    const user = userEvent.setup();
    const queryClient = createAppQueryClient();
    const onClose = vi.fn();
    const onSaved = vi.fn();
    setMemoryCsrfToken('csrf-tx-test');

    const fetchMock = vi.fn().mockImplementation((input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === '/installment-purchases' && init?.method === 'POST') {
        return Promise.resolve(
          createJsonResponse(
            {
              installmentPurchase: {
                id: '55555555-5555-4555-8555-555555555555',
                creditCardId: CARD_A.id,
                categoryId: null,
                description: 'Monitor Novo',
                totalAmountCents: 30000,
                totalInstallments: 3,
                purchaseDate: '2026-04-12',
                currencyCode: 'BRL',
                createdAt: '2026-04-12T00:00:00.000Z',
                updatedAt: '2026-04-12T00:00:00.000Z',
              },
              installments: [],
            },
            201,
          ),
        );
      }
      return Promise.resolve(createJsonResponse({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <FluentProvider theme={webLightTheme}>
        <QueryClientProvider client={queryClient}>
          <TransactionFormDialog
            open
            editingTx={null}
            accounts={[ACCOUNT_A]}
            creditCards={[CARD_A]}
            categories={[]}
            statementsByCard={{ [CARD_A.id]: [STATEMENT_A] }}
            statementById={new Map([[STATEMENT_A.id, STATEMENT_A]])}
            onClose={onClose}
            onSaved={onSaved}
          />
        </QueryClientProvider>
      </FluentProvider>,
    );

    await user.type(screen.getByLabelText(/Descrição/i), 'Monitor Novo');
    await user.type(screen.getByLabelText(/Valor \(BRL\)/i), '30000');
    await user.click(screen.getByRole('radio', { name: 'Cartão de crédito' }));
    await user.click(screen.getByRole('radio', { name: 'Parcelado' }));

    const installmentsInput = screen.getByLabelText(/Número de parcelas/i);
    await user.clear(installmentsInput);
    await user.type(installmentsInput, '3');

    expect(await screen.findByText(/3x de R\$\s*100,00/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Salvar compra parcelada' }));

    await waitFor(() => {
      expect(onSaved).toHaveBeenCalledTimes(1);
    });
    expect(onClose).toHaveBeenCalledTimes(1);

    const postCall = fetchMock.mock.calls.find(([url]) => url === '/installment-purchases');
    expect(postCall).toBeDefined();
    const headers = postCall?.[1]?.headers as Record<string, string>;
    expect(headers['Idempotency-Key']).toBeTruthy();
  });

  it('keeps form open and displays conflict banner on 409 VERSION_CONFLICT when editing', async () => {
    const user = userEvent.setup();
    const queryClient = createAppQueryClient();
    const onClose = vi.fn();
    setMemoryCsrfToken('csrf-tx-edit');

    const fetchMock = vi.fn().mockResolvedValue(
      createJsonResponse(
        {
          error: 'Esta transação foi alterada em outra aba. Recarregue os dados antes de salvar.',
          code: API_ERROR_CODES.VERSION_CONFLICT,
          requestId: 'r-409',
        },
        409,
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <FluentProvider theme={webLightTheme}>
        <QueryClientProvider client={queryClient}>
          <TransactionFormDialog
            open
            editingTx={EXISTING_TX}
            accounts={[ACCOUNT_A]}
            creditCards={[]}
            categories={[]}
            statementsByCard={{}}
            statementById={new Map<string, StatementDto>()}
            onClose={onClose}
          />
        </QueryClientProvider>
      </FluentProvider>,
    );

    const descInput = screen.getByLabelText(/Descrição/i);
    await user.clear(descInput);
    await user.type(descInput, 'Mercado Atualizado');
    await user.click(screen.getByRole('button', { name: 'Salvar transação' }));

    expect(await screen.findByText(/Esta transação foi alterada por outra ação ou participante/i)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/Descrição/i)).toHaveValue('Mercado Atualizado');
  });
});
