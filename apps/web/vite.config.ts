import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const apiTarget = process.env.VITE_API_URL ?? 'http://localhost:3333';
const devPort = Number(process.env.VITE_PORT ?? 5173);

export default defineConfig({
  plugins: [react()],
  server: {
    port: devPort,
    proxy: {
      '/health': {
        target: apiTarget,
        changeOrigin: true,
      },
      '/auth': {
        target: apiTarget,
        changeOrigin: true,
      },
      '/financial-accounts': {
        target: apiTarget,
        changeOrigin: true,
      },
      '/credit-cards': {
        target: apiTarget,
        changeOrigin: true,
      },
      '/categories': {
        target: apiTarget,
        changeOrigin: true,
      },
      '/transactions': {
        target: apiTarget,
        changeOrigin: true,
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
