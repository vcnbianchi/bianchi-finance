import type { FinancialAccountDto, StatementDto } from '@bianchi-finance/shared';
import { FluentProvider, webLightTheme } from '@fluentui/react-components';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { createAppQueryClient } from '../../../shared/api/index.js';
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

describe('TransactionFormDialog stability on background refetches (ADR-0013 / ADR-0014)', () => {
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
});
