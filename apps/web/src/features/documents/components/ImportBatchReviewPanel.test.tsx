import type { FinancialAccountDto, ImportBatchDetailDto } from '@bianchi-finance/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setMemoryCsrfToken } from '../../../shared/api/index.js';
import { createJsonResponse, renderWithProviders } from '../../../test/renderWithProviders.js';
import { ImportBatchReviewPanel } from './ImportBatchReviewPanel.js';

const ACCOUNT_A: FinancialAccountDto = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Conta Itaú',
  type: 'checking',
  bankCode: 'itau',
  branchNumber: null,
  accountNumber: null,
  accountDigit: null,
  initialBalanceCents: 50000,
  currentBalanceCents: 50000,
  currencyCode: 'BRL',
  archivedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const BATCH_DETAIL: ImportBatchDetailDto = {
  batch: {
    id: '22222222-2222-4222-8222-222222222222',
    importedDocumentId: '33333333-3333-4333-8333-333333333333',
    documentFilename: 'extrato-itau-duplicado.pdf',
    documentType: 'bank_extract',
    documentDeletedAt: null,
    status: 'ready_for_review',
    isDuplicateDocument: true,
    duplicateOfDocumentId: '44444444-4444-4444-8444-444444444444',
    defaultFinancialAccountId: ACCOUNT_A.id,
    defaultCreditCardId: null,
    errorMessage: null,
    warnings: [],
    totalItemsCount: 1,
    possibleDuplicatesCount: 1,
    confirmedAt: null,
    cancelledAt: null,
    createdAt: '2026-04-12T10:00:00.000Z',
    updatedAt: '2026-04-12T10:00:00.000Z',
  },
  items: [
    {
      id: '55555555-5555-4555-8555-555555555555',
      importBatchId: '22222222-2222-4222-8222-222222222222',
      lineOrder: 1,
      type: 'expense',
      description: 'Supermercado Central',
      amountCents: 14590,
      currencyCode: 'BRL',
      occurredOn: '2026-04-10',
      financialAccountId: ACCOUNT_A.id,
      creditCardId: null,
      categoryId: null,
      possibleDuplicate: true,
      candidateTransactionId: '66666666-6666-4666-8666-666666666666',
      candidateTransaction: {
        id: '66666666-6666-4666-8666-666666666666',
        type: 'expense',
        description: 'Supermercado Central Existente',
        amountCents: 14590,
        currencyCode: 'BRL',
        occurredOn: '2026-04-10',
        financialAccountId: ACCOUNT_A.id,
        creditCardId: null,
      },
      action: 'import',
      linkedTransactionId: null,
      createdTransactionId: null,
    },
  ],
};

describe('ImportBatchReviewPanel', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('displays SHA-256 duplicate alert, possible_duplicate candidate, patches edited item, and confirms with idempotencyKey', async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    const onDetailUpdated = vi.fn();
    const onBatchFinalized = vi.fn();
    setMemoryCsrfToken('csrf-import-test');

    const fetchMock = vi.fn().mockImplementation((input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? 'GET';

      if (url.startsWith('/categories')) return Promise.resolve(createJsonResponse({ categories: [] }));
      if (url.startsWith('/transactions')) {
        return Promise.resolve(
          createJsonResponse({
            transactions: [],
            pagination: { page: 1, pageSize: 50, totalItems: 0, totalPages: 1 },
            summary: {
              currencyCode: 'BRL',
              totalIncomeCents: 0,
              totalExpenseCents: 0,
              netBalanceCents: 0,
              totalTransfersCents: 0,
              totalStatementPaymentsCents: 0,
            },
          }),
        );
      }

      if (
        url === '/import-batches/22222222-2222-4222-8222-222222222222/items/55555555-5555-4555-8555-555555555555' &&
        method === 'PATCH'
      ) {
        const body = JSON.parse(String(init?.body));
        return Promise.resolve(
          createJsonResponse({
            item: {
              ...BATCH_DETAIL.items[0]!,
              ...body,
            },
          }),
        );
      }

      if (url === '/import-batches/22222222-2222-4222-8222-222222222222/confirm' && method === 'POST') {
        return Promise.resolve(
          createJsonResponse({
            batch: { ...BATCH_DETAIL.batch, status: 'confirmed', confirmedAt: '2026-04-12T10:05:00.000Z' },
            importedCount: 1,
            linkedCount: 0,
            ignoredCount: 0,
            alreadyConfirmed: false,
          }),
        );
      }

      return Promise.resolve(createJsonResponse({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(
      <ImportBatchReviewPanel
        detail={BATCH_DETAIL}
        accounts={[ACCOUNT_A]}
        creditCards={[]}
        onBack={onBack}
        onDetailUpdated={onDetailUpdated}
        onBatchFinalized={onBatchFinalized}
      />,
    );

    expect(
      screen.getByText(/este PDF possui o mesmo hash SHA-256 de um documento enviado anteriormente/i),
    ).toBeInTheDocument();
    expect(screen.getByText('Possível duplicidade')).toBeInTheDocument();
    expect(screen.getByText(/Supermercado Central Existente/)).toBeInTheDocument();

    // Edit item description and blur to trigger PATCH
    const descInput = screen.getByLabelText('Descrição');
    await user.clear(descInput);
    await user.type(descInput, 'Supermercado Central Revisado');
    await user.tab();

    await waitFor(() => {
      expect(onDetailUpdated).toHaveBeenCalledTimes(1);
    });

    // Confirm import batch
    await user.click(screen.getByRole('button', { name: 'Confirmar importação' }));

    await waitFor(() => {
      expect(onBatchFinalized).toHaveBeenCalledWith('Lote confirmado: 1 importado(s), 0 vinculado(s) e 0 ignorado(s).');
    });

    const confirmCall = fetchMock.mock.calls.find(
      ([url]) => url === '/import-batches/22222222-2222-4222-8222-222222222222/confirm',
    );
    expect(confirmCall).toBeDefined();
    const confirmBody = JSON.parse(String(confirmCall?.[1]?.body));
    expect(typeof confirmBody.idempotencyKey).toBe('string');
    expect(confirmBody.idempotencyKey.length).toBeGreaterThanOrEqual(8);
  });

  it('displays background processing state while async pg-boss extraction is running (#21)', () => {
    const fetchMock = vi.fn().mockImplementation((input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url === '/categories') return Promise.resolve(createJsonResponse({ categories: [] }));
      return Promise.resolve(createJsonResponse({}, 404));
    });
    vi.stubGlobal('fetch', fetchMock);

    renderWithProviders(
      <ImportBatchReviewPanel
        detail={{
          batch: {
            ...BATCH_DETAIL.batch,
            status: 'processing',
            totalItemsCount: 0,
            possibleDuplicatesCount: 0,
          },
          items: [],
        }}
        accounts={[ACCOUNT_A]}
        creditCards={[]}
        onBack={vi.fn()}
        onDetailUpdated={vi.fn()}
        onBatchFinalized={vi.fn()}
      />,
    );

    expect(screen.getByText('Processando documento em segundo plano')).toBeInTheDocument();
    expect(screen.getByText(/Extraindo lançamentos do PDF em segundo plano/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancelar lote' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirmar importação' })).not.toBeInTheDocument();
  });
});
