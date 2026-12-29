import type { HealthResponse } from '@bianchi-finance/shared';
import { Controller, Get, Inject, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import { FILE_STORAGE_PORT, type FileStoragePort } from '../../../modules/imported-documents/index.js';
import { PG_POOL } from '../../infrastructure/database/databaseTokens.js';
import { checkSystemDependencies } from '../../infrastructure/observability/dependencyHealthMonitor.js';

@Controller()
export class HealthController {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(FILE_STORAGE_PORT) private readonly fileStorage: FileStoragePort,
  ) {}

  @Get(['health', 'healthz'])
  public async getHealth(@Res() reply: FastifyReply): Promise<FastifyReply> {
    const { database: dbUp, storage: storageUp } = await checkSystemDependencies(this.pool, this.fileStorage);
    const allHealthy = dbUp && storageUp;

    const body: HealthResponse = {
      status: allHealthy ? 'ok' : 'degraded',
      service: 'bianchi-finance-api',
      timestamp: new Date().toISOString(),
      dependencies: {
        database: dbUp ? 'up' : 'down',
        storage: storageUp ? 'up' : 'down',
      },
    };

    return reply.status(allHealthy ? 200 : 503).send(body);
  }
}
