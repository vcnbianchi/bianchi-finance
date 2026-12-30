import { FluentProvider, webLightTheme } from '@fluentui/react-components';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary, isChunkLoadError } from './ErrorBoundary.js';

function BrokenComponent({ error }: { error: Error }): never {
  throw error;
}

describe('ErrorBoundary', () => {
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
});
