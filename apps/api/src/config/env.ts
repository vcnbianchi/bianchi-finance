import { z } from 'zod';

const optionalSseSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.enum(['AES256', 'aws:kms']).optional(),
);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().positive().default(3333),
    API_HOST: z.string().min(1).default('0.0.0.0'),
    WEB_ORIGIN: z.string().url().default('http://localhost:5173'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    DATABASE_URL: z
      .string()
      .min(1)
      .default('postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance'),
    S3_ENDPOINT: z.string().url().default('http://localhost:9000'),
    S3_REGION: z.string().min(1).default('us-east-1'),
    S3_BUCKET: z.string().min(1).default('bianchi-finance-documents'),
    S3_ACCESS_KEY_ID: z.string().min(1).default('bianchi_minio'),
    S3_SECRET_ACCESS_KEY: z.string().min(1).default('change_me_local_minio_only'),
    S3_SERVER_SIDE_ENCRYPTION: optionalSseSchema,
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') {
      return;
    }

    if (
      env.DATABASE_URL.includes('change_me_local_only') ||
      env.DATABASE_URL.includes('@localhost')
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DATABASE_URL'],
        message: 'DATABASE_URL must use production credentials and host when NODE_ENV=production.',
      });
    }

    if (!env.S3_ENDPOINT.startsWith('https://')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['S3_ENDPOINT'],
        message: 'S3_ENDPOINT must use HTTPS (TLS) when NODE_ENV=production.',
      });
    }

    if (env.S3_ACCESS_KEY_ID === 'bianchi_minio') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['S3_ACCESS_KEY_ID'],
        message: 'S3_ACCESS_KEY_ID must not use the local development default in production.',
      });
    }

    if (env.S3_SECRET_ACCESS_KEY === 'change_me_local_minio_only') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['S3_SECRET_ACCESS_KEY'],
        message: 'S3_SECRET_ACCESS_KEY must not use the local development default in production.',
      });
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  return envSchema.parse(source);
}
