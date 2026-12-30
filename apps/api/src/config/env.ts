import { z } from 'zod';
import { WEBHOOK_ALERT_FORMATS } from '../shared/infrastructure/observability/webhookAlertSender.js';
import {
  isAllowedProductionHttpUrl,
  isHttpOrHttpsUrl,
  parseTrustProxyConfig,
  type FastifyTrustProxyValue,
} from './networkUtils.js';

const optionalTrimmedString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().min(1).optional(),
);

const optionalHttpUrlSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z
    .string()
    .url()
    .refine((value) => isHttpOrHttpsUrl(value), {
      message: 'URL must use http:// or https:// protocol.',
    })
    .optional(),
);

const optionalSseSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.enum(['AES256', 'aws:kms']).optional(),
);

const optionalWebhookFormatSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.enum(WEBHOOK_ALERT_FORMATS).default('auto'),
);

const optionalNonNegativeIntSchema = (defaultValue: number, maxValue: number) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.coerce.number().int().min(0).max(maxValue).default(defaultValue),
  );

const optionalBooleanSchema = z.preprocess((value) => {
  if (typeof value === 'boolean') return value;
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim().toLowerCase();
  if (normalized === '') return undefined;
  if (normalized === 'true' || normalized === '1') return true;
  if (normalized === 'false' || normalized === '0') return false;
  return value;
}, z.boolean().optional());

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().positive().default(3333),
    API_HOST: z.string().min(1).default('0.0.0.0'),
    WEB_ORIGIN: z.string().url().default('http://localhost:5173'),
    APP_PUBLIC_URL: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.string().url().optional(),
    ),
    TRUST_PROXY: optionalTrimmedString,
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    AUTH_REGISTRATION_ENABLED: optionalBooleanSchema,
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().max(1000).optional(),
    AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().max(3_600_000).optional(),
    SMTP_HOST: optionalTrimmedString,
    SMTP_PORT: z.coerce.number().int().positive().max(65535).default(1025),
    SMTP_SECURE: optionalBooleanSchema,
    SMTP_USER: optionalTrimmedString,
    SMTP_PASS: optionalTrimmedString,
    MAIL_FROM: z.string().trim().min(3).default('no-reply@bianchi-finance.local'),
    DATABASE_URL: z
      .string()
      .min(1)
      .default('postgresql://bianchi_app:change_me_local_app_only@localhost:5432/bianchi_finance'),
    DATABASE_MIGRATION_URL: optionalTrimmedString,
    DATABASE_APP_USER: optionalTrimmedString,
    DATABASE_APP_PASSWORD: optionalTrimmedString,
    ENFORCE_RLS_RUNTIME_ROLE: optionalBooleanSchema,
    OBJECT_STORAGE_ENDPOINT: z.string().url().default('http://localhost:9000'),
    OBJECT_STORAGE_REGION: z.string().min(1).default('us-east-1'),
    OBJECT_STORAGE_BUCKET: z.string().min(1).default('bianchi-finance-documents'),
    OBJECT_STORAGE_ACCESS_KEY_ID: z.string().min(1).default('bianchi_minio'),
    OBJECT_STORAGE_SECRET_ACCESS_KEY: z.string().min(1).default('change_me_local_minio_only'),
    OBJECT_STORAGE_SERVER_SIDE_ENCRYPTION: optionalSseSchema,
    ALERT_WEBHOOK_URL: optionalHttpUrlSchema,
    ALERT_WEBHOOK_FORMAT: optionalWebhookFormatSchema,
    ALERT_WEBHOOK_TOKEN: optionalTrimmedString,
    ALERT_COOLDOWN_MS: optionalNonNegativeIntSchema(300_000, 86_400_000),
    HEALTH_MONITOR_INTERVAL_MS: optionalNonNegativeIntSchema(60_000, 86_400_000),
    SENTRY_DSN: optionalHttpUrlSchema,
    SENTRY_ENVIRONMENT: optionalTrimmedString,
    SENTRY_RELEASE: optionalTrimmedString,
    PDF_EXTRACTION_WORKER_ENABLED: optionalBooleanSchema,
    PDF_EXTRACTION_POLL_INTERVAL_SECONDS: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.coerce.number().min(0.5).max(60).default(1),
    ),
  })
  .superRefine((env, ctx) => {
    const isProduction = env.NODE_ENV === 'production';

    try {
      parseTrustProxyConfig(env.TRUST_PROXY, isProduction);
    } catch (error) {
      ctx.addIssue({
        code: 'custom',
        path: ['TRUST_PROXY'],
        message: error instanceof Error ? error.message : 'Invalid TRUST_PROXY value.',
      });
    }

    if (!isProduction) {
      return;
    }

    const registrationEnabled = env.AUTH_REGISTRATION_ENABLED ?? false;
    if (registrationEnabled && !env.SMTP_HOST) {
      ctx.addIssue({
        code: 'custom',
        path: ['SMTP_HOST'],
        message: 'SMTP_HOST is required when NODE_ENV=production and AUTH_REGISTRATION_ENABLED=true.',
      });
    }

    if (
      env.DATABASE_URL.includes('change_me_local_only') ||
      env.DATABASE_URL.includes('change_me_local_app_only') ||
      env.DATABASE_URL.includes('@localhost')
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message: 'DATABASE_URL must use production credentials and host when NODE_ENV=production.',
      });
    }

    if (
      env.DATABASE_MIGRATION_URL &&
      (env.DATABASE_MIGRATION_URL.includes('change_me_local_only') ||
        env.DATABASE_MIGRATION_URL.includes('change_me_local_app_only') ||
        env.DATABASE_MIGRATION_URL.includes('@localhost'))
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_MIGRATION_URL'],
        message: 'DATABASE_MIGRATION_URL must use production credentials and host when NODE_ENV=production.',
      });
    }

    if (!isAllowedProductionHttpUrl(env.OBJECT_STORAGE_ENDPOINT)) {
      ctx.addIssue({
        code: 'custom',
        path: ['OBJECT_STORAGE_ENDPOINT'],
        message:
          'OBJECT_STORAGE_ENDPOINT must use HTTPS (TLS) in production unless pointing to a private/internal network endpoint.',
      });
    }

    if (env.OBJECT_STORAGE_ACCESS_KEY_ID === 'bianchi_minio') {
      ctx.addIssue({
        code: 'custom',
        path: ['OBJECT_STORAGE_ACCESS_KEY_ID'],
        message: 'OBJECT_STORAGE_ACCESS_KEY_ID must not use the local development default in production.',
      });
    }

    if (env.OBJECT_STORAGE_SECRET_ACCESS_KEY === 'change_me_local_minio_only') {
      ctx.addIssue({
        code: 'custom',
        path: ['OBJECT_STORAGE_SECRET_ACCESS_KEY'],
        message: 'OBJECT_STORAGE_SECRET_ACCESS_KEY must not use the local development default in production.',
      });
    }

    if (env.ALERT_WEBHOOK_URL && !isAllowedProductionHttpUrl(env.ALERT_WEBHOOK_URL)) {
      ctx.addIssue({
        code: 'custom',
        path: ['ALERT_WEBHOOK_URL'],
        message:
          'ALERT_WEBHOOK_URL must use HTTPS (TLS) in production unless pointing to a private/internal network endpoint.',
      });
    }

    if (env.SENTRY_DSN && !isAllowedProductionHttpUrl(env.SENTRY_DSN)) {
      ctx.addIssue({
        code: 'custom',
        path: ['SENTRY_DSN'],
        message:
          'SENTRY_DSN must use HTTPS (TLS) in production unless pointing to a private/internal network endpoint.',
      });
    }
  });

export type RawAppEnv = z.infer<typeof envSchema>;

export interface AppEnv extends RawAppEnv {
  registrationEnabled: boolean;
  appPublicUrl: string;
  trustProxy: FastifyTrustProxyValue;
  smtpSecure: boolean;
  pdfExtractionWorkerEnabled: boolean;
  migrationDatabaseUrl: string;
  enforceRlsRuntimeRole: boolean;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = envSchema.parse(source);
  const isProduction = parsed.NODE_ENV === 'production';

  return {
    ...parsed,
    registrationEnabled: parsed.AUTH_REGISTRATION_ENABLED ?? !isProduction,
    appPublicUrl: parsed.APP_PUBLIC_URL ?? parsed.WEB_ORIGIN,
    trustProxy: parseTrustProxyConfig(parsed.TRUST_PROXY, isProduction),
    smtpSecure: parsed.SMTP_SECURE ?? parsed.SMTP_PORT === 465,
    pdfExtractionWorkerEnabled: parsed.PDF_EXTRACTION_WORKER_ENABLED ?? true,
    migrationDatabaseUrl: parsed.DATABASE_MIGRATION_URL ?? parsed.DATABASE_URL,
    enforceRlsRuntimeRole: parsed.ENFORCE_RLS_RUNTIME_ROLE ?? isProduction,
  };
}
