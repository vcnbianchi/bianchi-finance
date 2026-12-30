import { Global, Module, type DynamicModule } from '@nestjs/common';
import type { Pool } from 'pg';
import type { DatabaseClient } from '../../../db/client.js';
import { IdempotencyExecutor } from '../../application/services/idempotencyExecutor.js';
import { SystemClock } from '../clock/systemClock.js';
import { InProcessDomainEventBus } from '../events/inProcessDomainEventBus.js';
import { DrizzleIdempotencyStore } from '../idempotency/drizzleIdempotencyStore.js';
import {
  CLOCK,
  DOMAIN_EVENT_BUS,
  DRIZZLE_DB,
  DRIZZLE_UNIT_OF_WORK,
  IDEMPOTENCY_EXECUTOR,
  IDEMPOTENCY_STORE,
  PG_POOL,
  UNIT_OF_WORK,
} from './databaseTokens.js';
import { DrizzleUnitOfWork } from './drizzleUnitOfWork.js';

export interface DatabaseModuleOptions {
  pool: Pool;
  db?: DatabaseClient['db'];
}

@Global()
@Module({})
export class DatabaseModule {
  public static forRoot(options: DatabaseModuleOptions): DynamicModule {
    // Always construct DrizzleUnitOfWork from the pg Pool so standalone queries inherit RLS transaction scoping.
    const unitOfWork = new DrizzleUnitOfWork(options.pool);
    const db = options.db ?? unitOfWork.getDb();
    const eventBus = new InProcessDomainEventBus();
    const clock = new SystemClock();
    const idempotencyStore = new DrizzleIdempotencyStore(unitOfWork);
    const idempotencyExecutor = new IdempotencyExecutor(idempotencyStore, unitOfWork, clock);

    return {
      module: DatabaseModule,
      providers: [
        { provide: PG_POOL, useValue: options.pool },
        { provide: DRIZZLE_DB, useValue: db },
        { provide: DRIZZLE_UNIT_OF_WORK, useValue: unitOfWork },
        { provide: UNIT_OF_WORK, useValue: unitOfWork },
        { provide: DOMAIN_EVENT_BUS, useValue: eventBus },
        { provide: CLOCK, useValue: clock },
        { provide: IDEMPOTENCY_STORE, useValue: idempotencyStore },
        { provide: IDEMPOTENCY_EXECUTOR, useValue: idempotencyExecutor },
      ],
      exports: [
        PG_POOL,
        DRIZZLE_DB,
        DRIZZLE_UNIT_OF_WORK,
        UNIT_OF_WORK,
        DOMAIN_EVENT_BUS,
        CLOCK,
        IDEMPOTENCY_STORE,
        IDEMPOTENCY_EXECUTOR,
      ],
    };
  }
}
