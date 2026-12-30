import {
  createSettlementBodySchema,
  updateSettlementAccountBodySchema,
  type CreateSettlementBodyDto,
  type CreateSettlementResponse,
  type SettlementResponse,
  type SharedBalancesResponse,
  type UpdateSettlementAccountBodyDto,
} from '@bianchi-finance/shared';
import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { IdempotencyExecutor } from '../../../../shared/application/services/idempotencyExecutor.js';
import { IDEMPOTENCY_EXECUTOR } from '../../../../shared/infrastructure/database/databaseTokens.js';
import { extractOptionalIdempotencyKey } from '../../../../shared/presentation/http/idempotencyKey.js';
import { ZodValidationPipe } from '../../../../shared/presentation/pipes/zodValidationPipe.js';
import { parseUuidOrBadRequest } from '../../../../shared/presentation/schemas/commonSchemas.js';
import { AuthGuard, CsrfGuard, type AuthenticatedFastifyRequest } from '../../../auth/index.js';
import {
  CreateSettlementUseCase,
  ListSharedBalancesAndSettlementsUseCase,
  UpdateMySettlementAccountUseCase,
} from '../../application/use-cases/settlementUseCases.js';

@Controller()
export class SettlementsController {
  constructor(
    @Inject(ListSharedBalancesAndSettlementsUseCase)
    private readonly listBalancesAndSettlementsUseCase: ListSharedBalancesAndSettlementsUseCase,
    @Inject(CreateSettlementUseCase)
    private readonly createSettlementUseCase: CreateSettlementUseCase,
    @Inject(UpdateMySettlementAccountUseCase)
    private readonly updateMySettlementAccountUseCase: UpdateMySettlementAccountUseCase,
    @Inject(IDEMPOTENCY_EXECUTOR)
    private readonly idempotencyExecutor: IdempotencyExecutor,
  ) {}

  @Get('shared-balances')
  @UseGuards(AuthGuard)
  public async listBalances(@Req() request: AuthenticatedFastifyRequest): Promise<SharedBalancesResponse> {
    return this.listBalancesAndSettlementsUseCase.execute(request.authUser!.id, request.authUser!.defaultCurrencyCode);
  }

  @Post('settlements')
  @HttpCode(201)
  @UseGuards(AuthGuard, CsrfGuard)
  public async create(
    @Req() request: AuthenticatedFastifyRequest,
    @Body(new ZodValidationPipe(createSettlementBodySchema))
    body: CreateSettlementBodyDto,
  ): Promise<CreateSettlementResponse> {
    const idempotencyKey = extractOptionalIdempotencyKey(request);
    const input = {
      actorUserId: request.authUser!.id,
      defaultCurrencyCode: request.authUser!.defaultCurrencyCode,
      ...body,
    };
    return this.idempotencyExecutor.execute({
      ownerUserId: request.authUser!.id,
      scope: 'settlements:create',
      idempotencyKey,
      requestPayload: input,
      execute: () => this.createSettlementUseCase.execute(input),
    });
  }

  @Patch('settlements/:id/my-account')
  @UseGuards(AuthGuard, CsrfGuard)
  public async updateMyAccount(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
    @Body(new ZodValidationPipe(updateSettlementAccountBodySchema))
    body: UpdateSettlementAccountBodyDto,
  ): Promise<SettlementResponse> {
    const settlementId = parseUuidOrBadRequest(rawId, 'Identificador de acerto inválido.');
    const settlement = await this.updateMySettlementAccountUseCase.execute(
      request.authUser!.id,
      settlementId,
      body.financialAccountId,
    );
    return { settlement };
  }
}
