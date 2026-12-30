import { AsyncLocalStorage } from 'node:async_hooks';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool, PoolClient } from 'pg';
import type { DatabaseClient, DbExecutor } from '../../../db/client.js';
import * as schema from '../../../db/schema.js';
import type { UnitOfWork } from '../../application/ports/unitOfWork.js';

export type RlsContext = { mode: 'user'; userId: string } | { mode: 'system' };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertValidUserId(userId: string): string {
  if (!UUID_PATTERN.test(userId)) {
    throw new Error('Invalid RLS userId: expected a UUID.');
  }
  return userId;
}

function toSettingValues(context: RlsContext | undefined): { userId: string; bypass: string } {
  if (!context) {
    return { userId: '', bypass: '' };
  }
  if (context.mode === 'system') {
    return { userId: '', bypass: 'on' };
  }
  return { userId: assertValidUserId(context.userId), bypass: '' };
}

async function applyRlsSettingsOnClient(client: PoolClient, context: RlsContext | undefined): Promise<void> {
  const { userId, bypass } = toSettingValues(context);
  await client.query(`SELECT set_config('app.current_user_id', $1, true), set_config('app.rls_bypass', $2, true)`, [
    userId,
    bypass,
  ]);
}

async function applyRlsSettingsOnExecutor(executor: DbExecutor, context: RlsContext | undefined): Promise<void> {
  const { userId, bypass } = toSettingValues(context);
  await executor.execute(
    sql`SELECT set_config('app.current_user_id', ${userId}, true), set_config('app.rls_bypass', ${bypass}, true)`,
  );
}

/**
 * Wraps a pg Pool so standalone queries (outside an explicit UnitOfWork transaction) automatically run inside a short
 * transaction with transaction-scoped `set_config(..., true)` whenever an RLS context is active in AsyncLocalStorage.
 * Connections are always returned to the pool clean because `SET LOCAL` / `set_config(..., true)` resets on COMMIT/ROLLBACK.
 */
export function createRlsScopedPool(pool: Pool, getContext: () => RlsContext | undefined): Pool {
  return new Proxy(pool, {
    get(target, prop, receiver) {
      if (prop === 'query') {
        return (...args: unknown[]) => {
          const context = getContext();
          const hasCallback = typeof args[args.length - 1] === 'function';
          if (!context || hasCallback) {
            return (target.query as (...a: unknown[]) => unknown)(...args);
          }

          return (async () => {
            const client = await target.connect();
            try {
              await client.query('BEGIN');
              await applyRlsSettingsOnClient(client, context);
              const result = await (client.query as (...a: unknown[]) => Promise<unknown>)(...args);
              await client.query('COMMIT');
              return result;
            } catch (error) {
              await client.query('ROLLBACK').catch(() => undefined);
              throw error;
            } finally {
              client.release();
            }
          })();
        };
      }

      const value = Reflect.get(target, prop, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

export class DrizzleUnitOfWork implements UnitOfWork {
  private readonly txStorage = new AsyncLocalStorage<DbExecutor>();
  private readonly rlsStorage = new AsyncLocalStorage<RlsContext | undefined>();
  private readonly db: DatabaseClient['db'];

  constructor(poolOrDb: Pool | DatabaseClient['db']) {
    if (typeof (poolOrDb as Pool).connect === 'function' && typeof (poolOrDb as Pool).query === 'function') {
      const scopedPool = createRlsScopedPool(poolOrDb as Pool, () => this.rlsStorage.getStore());
      this.db = drizzle(scopedPool, { schema });
    } else {
      this.db = poolOrDb as DatabaseClient['db'];
    }
  }

  public getDb(): DatabaseClient['db'] {
    return this.db;
  }

  public getExecutor(): DbExecutor {
    return this.txStorage.getStore() ?? this.db;
  }

  public isInTransaction(): boolean {
    return this.txStorage.getStore() !== undefined;
  }

  public getCurrentRlsContext(): RlsContext | undefined {
    return this.rlsStorage.getStore();
  }

  /**
   * Synchronously enters an RLS user scope for RxJS Observable subscriptions in NestJS HTTP interceptors.
   */
  public runInUserScopeSync<T>(userId: string, fn: () => T): T {
    const validatedUserId = assertValidUserId(userId);
    return this.rlsStorage.run({ mode: 'user', userId: validatedUserId }, fn);
  }

  public async runAsUser<T>(userId: string, work: () => Promise<T>): Promise<T> {
    const validatedUserId = assertValidUserId(userId);
    return this.runWithRlsContext({ mode: 'user', userId: validatedUserId }, work);
  }

  public async runAsSystem<T>(work: () => Promise<T>): Promise<T> {
    return this.runWithRlsContext({ mode: 'system' }, work);
  }

  public async runInTransaction<T>(work: () => Promise<T>): Promise<T> {
    const activeTx = this.txStorage.getStore();
    if (activeTx) {
      return work();
    }

    const rlsContext = this.rlsStorage.getStore();
    return this.db.transaction(async (tx) => {
      if (rlsContext) {
        await applyRlsSettingsOnExecutor(tx, rlsContext);
      }
      return this.txStorage.run(tx, work);
    });
  }

  private async runWithRlsContext<T>(nextContext: RlsContext, work: () => Promise<T>): Promise<T> {
    const activeTx = this.txStorage.getStore();
    const previousContext = this.rlsStorage.getStore();

    if (!activeTx) {
      return this.rlsStorage.run(nextContext, work);
    }

    // Inside an already-open transaction, apply the new transaction-local settings immediately and restore
    // the previous context on exit so nested scopes never leak into subsequent statements of the same transaction.
    await applyRlsSettingsOnExecutor(activeTx, nextContext);
    try {
      return await this.rlsStorage.run(nextContext, work);
    } finally {
      await applyRlsSettingsOnExecutor(activeTx, previousContext).catch(() => undefined);
    }
  }
}
