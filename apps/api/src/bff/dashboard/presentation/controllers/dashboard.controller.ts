import { Controller, Get, Inject, Query, Req, UseGuards } from '@nestjs/common';
import type { z } from 'zod';
import { AuthGuard, type AuthenticatedFastifyRequest } from '../../../../modules/auth/index.js';
import { ZodValidationPipe } from '../../../../shared/presentation/pipes/zodValidationPipe.js';
import { GetDashboardUseCase } from '../../application/use-cases/getDashboardUseCase.js';
import { dashboardQuerySchema } from '../schemas/dashboardSchemas.js';

@Controller('dashboard')
export class DashboardController {
  constructor(
    @Inject(GetDashboardUseCase)
    private readonly getDashboardUseCase: GetDashboardUseCase,
  ) {}

  @Get()
  @UseGuards(AuthGuard)
  public async getDashboard(
    @Req() request: AuthenticatedFastifyRequest,
    @Query(new ZodValidationPipe(dashboardQuerySchema))
    query: z.infer<typeof dashboardQuerySchema>,
  ) {
    return this.getDashboardUseCase.execute({
      actorUserId: request.authUser!.id,
      year: query.year,
      month: query.month,
    });
  }
}
