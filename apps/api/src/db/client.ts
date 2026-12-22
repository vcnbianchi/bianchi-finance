import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.js';

export interface DatabaseClient {
  pool: Pool;
  db: ReturnType<typeof drizzle<typeof schema>>;
}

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

export async function checkDatabaseConnection(pool: Pool): Promise<boolean> {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}
