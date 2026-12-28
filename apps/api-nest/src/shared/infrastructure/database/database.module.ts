import { Global, Module, type DynamicModule } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import type { Pool } from 'pg';
import type { DatabaseClient } from '../../../db/client.js';
import * as schema from '../../../db/schema.js';
import { SystemClock } from '../clock/systemClock.js';
import { InProcessDomainEventBus } from '../events/inProcessDomainEventBus.js';
import {
  CLOCK,
  DOMAIN_EVENT_BUS,
  DRIZZLE_DB,
  DRIZZLE_UNIT_OF_WORK,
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
    const db = options.db ?? drizzle(options.pool, { schema });
    const unitOfWork = new DrizzleUnitOfWork(db);
    const eventBus = new InProcessDomainEventBus();
    const clock = new SystemClock();

    return {
      module: DatabaseModule,
      providers: [
        { provide: PG_POOL, useValue: options.pool },
        { provide: DRIZZLE_DB, useValue: db },
        { provide: DRIZZLE_UNIT_OF_WORK, useValue: unitOfWork },
        { provide: UNIT_OF_WORK, useValue: unitOfWork },
        { provide: DOMAIN_EVENT_BUS, useValue: eventBus },
        { provide: CLOCK, useValue: clock },
      ],
      exports: [PG_POOL, DRIZZLE_DB, DRIZZLE_UNIT_OF_WORK, UNIT_OF_WORK, DOMAIN_EVENT_BUS, CLOCK],
    };
  }
}
