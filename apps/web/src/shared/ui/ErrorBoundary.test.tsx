import { FluentProvider, webLightTheme } from '@fluentui/react-components';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary, RouteErrorFallback, isChunkLoadError } from './ErrorBoundary.js';

function BrokenComponent({ error }: { error: Error }): never {
  throw error;
}

describe('ErrorBoundary and RouteErrorFallback', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('detects dynamic import chunk load errors accurately', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: /assets/Tx.js'))).toBe(true);
    expect(isChunkLoadError(new Error('Loading chunk 42 failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('Ordinary runtime bug'))).toBe(false);
  });

  it('renders safe fallback without leaking sensitive error details and recovers on retry', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const user = userEvent.setup();
    let shouldThrow = true;

    function FlakyChild() {
      if (shouldThrow) {
        throw new Error('SECRET_SALARY_99999');
      }
      return <p>Recuperado com sucesso</p>;
    }

    render(
      <FluentProvider theme={webLightTheme}>
        <ErrorBoundary scope="route">
          <FlakyChild />
        </ErrorBoundary>
      </FluentProvider>,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Algo deu errado ao exibir esta tela')).toBeInTheDocument();
    expect(screen.queryByText(/SECRET_SALARY_99999/)).not.toBeInTheDocument();

    shouldThrow = false;
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(screen.getByText('Recuperado com sucesso')).toBeInTheDocument();
  });

  it('shows stale-deployment guidance when a route chunk fails to load', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    render(
      <FluentProvider theme={webLightTheme}>
        <ErrorBoundary scope="route">
          <BrokenComponent error={new TypeError('Failed to fetch dynamically imported module: /assets/chunk.js')} />
        </ErrorBoundary>
      </FluentProvider>,
    );

    expect(screen.getByText('Nova versão disponível')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recarregar página' })).toBeInTheDocument();
  });

  it('renders RouteErrorFallback with retry button for route-level runtime errors and hides sensitive details', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const user = userEvent.setup();
    let shouldThrow = true;

    function FlakyRoute() {
      if (shouldThrow) {
        throw new Error('SENSITIVE_ACCOUNT_NUMBER_12345');
      }
      return <h1>Rota recuperada</h1>;
    }

    const router = createMemoryRouter(
      [
        {
          path: '/flaky',
          element: <FlakyRoute />,
          errorElement: <RouteErrorFallback scope="route" />,
        },
      ],
      { initialEntries: ['/flaky'] },
    );

    render(
      <FluentProvider theme={webLightTheme}>
        <RouterProvider router={router} />
      </FluentProvider>,
    );

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Algo deu errado ao exibir esta tela')).toBeInTheDocument();
    expect(screen.queryByText(/SENSITIVE_ACCOUNT_NUMBER_12345/)).not.toBeInTheDocument();
    const retryBtn = screen.getByRole('button', { name: 'Tentar novamente' });
    expect(retryBtn).toBeInTheDocument();

    shouldThrow = false;
    await user.click(retryBtn);
    expect(await screen.findByRole('heading', { name: 'Rota recuperada' })).toBeInTheDocument();
  });
});
