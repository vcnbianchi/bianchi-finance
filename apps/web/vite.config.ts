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
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('@fluentui/') || id.includes('@griffel/') || id.includes('tabster')) return 'fluentui-vendor';
          if (id.includes('react-router')) return 'router-vendor';
          if (id.includes('@tanstack/react-query') || id.includes('react-hook-form') || id.includes('zod')) {
            return 'data-vendor';
          }
          if (
            id.includes('react-dom') ||
            id.includes('/react/') ||
            id.includes('\\react\\') ||
            id.includes('scheduler')
          ) {
            return 'react-vendor';
          }
          return undefined;
        },
      },
    },
  },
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
