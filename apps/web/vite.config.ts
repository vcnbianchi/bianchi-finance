import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const apiTarget = process.env.VITE_API_URL ?? 'http://localhost:3333';
const devPort = Number(process.env.VITE_PORT ?? 5173);

function bypassHtmlNavigation(req: { headers?: { accept?: string } }): string | undefined {
  if (req.headers?.accept?.includes('text/html')) {
    return '/index.html';
  }
  return undefined;
}

export default defineConfig({
  plugins: [react()],
  server: {
    port: devPort,
    proxy: {
      '/health': {
        target: apiTarget,
        changeOrigin: true,
        bypass: bypassHtmlNavigation,
      },
      '/auth': {
        target: apiTarget,
        changeOrigin: true,
      },
      '/accounts': {
        target: apiTarget,
        changeOrigin: true,
        bypass: bypassHtmlNavigation,
      },
      '/cards': {
        target: apiTarget,
        changeOrigin: true,
        bypass: bypassHtmlNavigation,
      },
      '/categories': {
        target: apiTarget,
        changeOrigin: true,
        bypass: bypassHtmlNavigation,
      },
      '/transactions': {
        target: apiTarget,
        changeOrigin: true,
        bypass: bypassHtmlNavigation,
      },
      '/installment-purchases': {
        target: apiTarget,
        changeOrigin: true,
      },
      '/dashboard': {
        target: apiTarget,
        changeOrigin: true,
      },
      '/imported-documents': {
        target: apiTarget,
        changeOrigin: true,
      },
      '/import-batches': {
        target: apiTarget,
        changeOrigin: true,
      },
      '/share-invitations': {
        target: apiTarget,
        changeOrigin: true,
      },
      '/shared-transactions': {
        target: apiTarget,
        changeOrigin: true,
      },
      '/shared-balances': {
        target: apiTarget,
        changeOrigin: true,
      },
      '/settlements': {
        target: apiTarget,
        changeOrigin: true,
      },
    },
  },
});
