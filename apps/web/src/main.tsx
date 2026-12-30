import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.js';
import { AuthSessionProvider } from './features/auth/index.js';
import { createAppQueryClient } from './shared/api/index.js';
import { ThemeProvider, ToastProvider } from './shared/providers/index.js';
import { ErrorBoundary } from './shared/ui/index.js';
import './styles/global.css';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root not found');
}

const queryClient = createAppQueryClient();

createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider>
      <ErrorBoundary scope="root">
        <QueryClientProvider client={queryClient}>
          <ToastProvider>
            <AuthSessionProvider>
              <App />
            </AuthSessionProvider>
          </ToastProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </ThemeProvider>
  </StrictMode>,
);
