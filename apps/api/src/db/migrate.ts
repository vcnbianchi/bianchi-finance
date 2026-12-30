import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { PgBoss } from 'pg-boss';
import { loadEnv } from '../config/env.js';
import { createDatabaseClient } from './client.js';
import { ensureRuntimeRlsRole, extractRuntimeRoleFromUrls } from './rlsRole.js';

function resolveMigrationsFolder(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  // Works both from src/db/migrate.ts and compiled dist/db/migrate.js -> ../../drizzle
  return path.resolve(currentDir, '../../drizzle');
}

async function ensurePgBossSchema(migrationDatabaseUrl: string): Promise<void> {
  // Initialize/migrate pg-boss tables under the privileged migration role so the non-privileged
  // runtime role (bianchi_app) never requires CREATE privileges on the database (ADR-0017).
  const boss = new PgBoss({
    connectionString: migrationDatabaseUrl,
    schema: 'pgboss',
    supervise: false,
    schedule: false,
  });
  await boss.start();
  await boss.stop({ graceful: false });
}

async function main(): Promise<void> {
  const env = loadEnv();
  const migrationDatabaseUrl = env.migrationDatabaseUrl;
  const { db, pool } = createDatabaseClient(migrationDatabaseUrl);
  const migrationsFolder = resolveMigrationsFolder();

  try {
    await migrate(db, { migrationsFolder });
    await ensurePgBossSchema(migrationDatabaseUrl);

    const runtimeRoleConfig = extractRuntimeRoleFromUrls({
      migrationUrl: migrationDatabaseUrl,
      runtimeUrl: env.DATABASE_URL,
      explicitRoleName: env.DATABASE_APP_USER,
      explicitPassword: env.DATABASE_APP_PASSWORD,
    });

    if (runtimeRoleConfig) {
      await ensureRuntimeRlsRole(pool, runtimeRoleConfig);
    }

    console.log(
      JSON.stringify({
        status: 'ok',
        action: 'db:migrate',
        migrationsFolder,
        runtimeRoleProvisioned: runtimeRoleConfig?.roleName ?? null,
      }),
    );
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error('Database migration failed:', error instanceof Error ? error.message : String(error));
  process.exit(1);
});
