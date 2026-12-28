import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: '../api/drizzle',
  dbCredentials: {
    url:
      process.env.DATABASE_URL ??
      'postgresql://bianchi:change_me_local_only@localhost:5432/bianchi_finance',
  },
});
