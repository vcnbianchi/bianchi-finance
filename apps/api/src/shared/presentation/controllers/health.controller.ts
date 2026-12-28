import type { HealthResponse } from '@bianchi-finance/shared';
import { Controller, Get, Inject, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import type { Pool } from 'pg';
import { checkDatabaseConnection } from '../../../db/client.js';
import { PG_POOL } from '../../infrastructure/database/databaseTokens.js';

@Controller('health')
export class HealthController {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  @Get()
  public async getHealth(@Res() reply: FastifyReply): Promise<FastifyReply> {
    const dbUp = await checkDatabaseConnection(this.pool);
    const body: HealthResponse = {
      status: dbUp ? 'ok' : 'degraded',
      service: 'bianchi-finance-api',
      timestamp: new Date().toISOString(),
      dependencies: {
        database: dbUp ? 'up' : 'down',
      },
    };

    return reply.status(dbUp ? 200 : 503).send(body);
  }
}
