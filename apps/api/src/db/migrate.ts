import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { loadEnv } from '../config/env.js';
import { createDatabaseClient } from './client.js';

function resolveMigrationsFolder(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  // Works both from src/db/migrate.ts and compiled dist/db/migrate.js -> ../../drizzle
  return path.resolve(currentDir, '../../drizzle');
}

async function main(): Promise<void> {
  const env = loadEnv();
  const { db, pool } = createDatabaseClient(env.DATABASE_URL);
  const migrationsFolder = resolveMigrationsFolder();

  try {
    await migrate(db, { migrationsFolder });
    console.log(JSON.stringify({ status: 'ok', action: 'db:migrate', migrationsFolder }));
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error('Database migration failed:', error instanceof Error ? error.message : String(error));
  process.exit(1);
});
