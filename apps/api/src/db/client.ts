import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.js';

export interface DatabaseClient {
  pool: Pool;
  db: ReturnType<typeof drizzle<typeof schema>>;
}

export type DbExecutor = DatabaseClient['db'] | Parameters<Parameters<DatabaseClient['db']['transaction']>[0]>[0];

export function createDatabaseClient(connectionString: string): DatabaseClient {
  const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: 3000,
  });

  return {
    pool,
    db: drizzle(pool, { schema }),
  };
}

const DB_HEALTHCHECK_TIMEOUT_MS = 3_000;

export async function checkDatabaseConnection(
  pool: Pool,
  timeoutMs: number = DB_HEALTHCHECK_TIMEOUT_MS,
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const queryPromise = pool.query('SELECT 1').then(
      () => true,
      () => false,
    );
    const timeoutPromise = new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
      timer.unref?.();
    });
    return await Promise.race([queryPromise, timeoutPromise]);
  } catch {
    return false;
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}
