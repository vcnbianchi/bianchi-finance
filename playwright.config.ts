import { defineConfig, devices } from '@playwright/test';

const testDatabaseUrl =
  process.env.DATABASE_TEST_URL ??
  process.env.TEST_DATABASE_URL ??
  'postgresql://bianchi_app:change_me_local_app_only@localhost:5432/bianchi_finance_test';

const testObjectStorageBucket = process.env.TEST_OBJECT_STORAGE_BUCKET ?? 'bianchi-finance-documents-test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: {
    timeout: 15_000,
  },
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5174',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      name: 'API',
      command: 'pnpm --filter @bianchi-finance/api build && pnpm --filter @bianchi-finance/api start',
      url: 'http://localhost:3334/health',
      timeout: 60_000,
      reuseExistingServer: false,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        API_PORT: '3334',
        API_HOST: '127.0.0.1',
        WEB_ORIGIN: 'http://localhost:5174',
        APP_PUBLIC_URL: 'http://localhost:5174',
        AUTH_REGISTRATION_ENABLED: 'true',
        SMTP_HOST: process.env.SMTP_HOST ?? '127.0.0.1',
        SMTP_PORT: process.env.SMTP_PORT ?? '1025',
        SMTP_SECURE: process.env.SMTP_SECURE ?? 'false',
        MAIL_FROM: process.env.MAIL_FROM ?? 'no-reply@bianchi-finance.local',
        LOG_LEVEL: 'warn',
        DATABASE_URL: testDatabaseUrl,
        ENFORCE_RLS_RUNTIME_ROLE: 'true',
        OBJECT_STORAGE_ENDPOINT: process.env.OBJECT_STORAGE_ENDPOINT ?? 'http://localhost:9000',
        OBJECT_STORAGE_REGION: process.env.OBJECT_STORAGE_REGION ?? 'us-east-1',
        OBJECT_STORAGE_BUCKET: testObjectStorageBucket,
        OBJECT_STORAGE_ACCESS_KEY_ID: process.env.OBJECT_STORAGE_ACCESS_KEY_ID ?? 'bianchi_minio',
        OBJECT_STORAGE_SECRET_ACCESS_KEY: process.env.OBJECT_STORAGE_SECRET_ACCESS_KEY ?? 'change_me_local_minio_only',
      },
    },
    {
      name: 'Web',
      command: 'pnpm --filter @bianchi-finance/web exec vite --port 5174 --strictPort',
      url: 'http://localhost:5174',
      timeout: 60_000,
      reuseExistingServer: false,
      env: {
        ...process.env,
        VITE_PORT: '5174',
        VITE_API_URL: 'http://localhost:3334',
      },
    },
  ],
});
