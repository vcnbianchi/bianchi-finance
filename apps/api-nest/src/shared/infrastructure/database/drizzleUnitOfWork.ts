import { AsyncLocalStorage } from 'node:async_hooks';
import type { DatabaseClient, DbExecutor } from '../../../db/client.js';
import type { UnitOfWork } from '../../application/ports/unitOfWork.js';

export class DrizzleUnitOfWork implements UnitOfWork {
  private readonly storage = new AsyncLocalStorage<DbExecutor>();

  constructor(private readonly db: DatabaseClient['db']) {}

  public getExecutor(): DbExecutor {
    return this.storage.getStore() ?? this.db;
  }

  public isInTransaction(): boolean {
    return this.storage.getStore() !== undefined;
  }

  public async runInTransaction<T>(work: () => Promise<T>): Promise<T> {
    const activeTx = this.storage.getStore();
    if (activeTx) {
      return work();
    }

    return this.db.transaction(async (tx) => {
      return this.storage.run(tx, work);
    });
  }
}
