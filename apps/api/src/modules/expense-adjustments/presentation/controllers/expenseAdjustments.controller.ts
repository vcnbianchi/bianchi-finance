import {
  createExpenseAdjustmentBodySchema,
  type CreateExpenseAdjustmentBodyDto,
  type ExpenseAdjustmentListResponse,
  type ExpenseAdjustmentResponse,
} from '@bianchi-finance/shared';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req, UseGuards } from '@nestjs/common';
import type { IdempotencyExecutor } from '../../../../shared/application/services/idempotencyExecutor.js';
import { IDEMPOTENCY_EXECUTOR } from '../../../../shared/infrastructure/database/databaseTokens.js';
import { extractOptionalIdempotencyKey } from '../../../../shared/presentation/http/idempotencyKey.js';
import { ZodValidationPipe } from '../../../../shared/presentation/pipes/zodValidationPipe.js';
import { parseUuidOrBadRequest } from '../../../../shared/presentation/schemas/commonSchemas.js';
import { AuthGuard, CsrfGuard, type AuthenticatedFastifyRequest } from '../../../auth/index.js';
import {
  CreateExpenseAdjustmentUseCase,
  ListExpenseAdjustmentsUseCase,
} from '../../application/use-cases/expenseAdjustmentUseCases.js';

@Controller('transactions')
export class ExpenseAdjustmentsController {
  constructor(
    @Inject(ListExpenseAdjustmentsUseCase)
    private readonly listAdjustmentsUseCase: ListExpenseAdjustmentsUseCase,
    @Inject(CreateExpenseAdjustmentUseCase)
    private readonly createAdjustmentUseCase: CreateExpenseAdjustmentUseCase,
    @Inject(IDEMPOTENCY_EXECUTOR)
    private readonly idempotencyExecutor: IdempotencyExecutor,
  ) {}

  @Get(':id/adjustments')
  @UseGuards(AuthGuard)
  public async listAdjustments(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ): Promise<ExpenseAdjustmentListResponse> {
    const transactionId = parseUuidOrBadRequest(rawId, 'Identificador de transação inválido.');
    const adjustments = await this.listAdjustmentsUseCase.execute(request.authUser!.id, transactionId);
    return { adjustments };
  }

  @Post(':id/adjustments')
  @HttpCode(201)
  @UseGuards(AuthGuard, CsrfGuard)
  public async createAdjustment(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
    @Body(new ZodValidationPipe(createExpenseAdjustmentBodySchema)) body: CreateExpenseAdjustmentBodyDto,
  ): Promise<ExpenseAdjustmentResponse> {
    const transactionId = parseUuidOrBadRequest(rawId, 'Identificador de transação inválido.');
    const idempotencyKey = extractOptionalIdempotencyKey(request);
    const input = {
      ownerUserId: request.authUser!.id,
      transactionId,
      kind: body.kind,
      description: body.description,
      amountCents: body.amountCents,
      occurredOn: body.occurredOn,
      financialAccountId: body.financialAccountId ?? null,
      creditCardId: body.creditCardId ?? null,
      statementId: body.statementId ?? null,
    };
    return this.idempotencyExecutor.execute({
      ownerUserId: request.authUser!.id,
      scope: 'expense-adjustments:create',
      idempotencyKey,
      requestPayload: input,
      execute: async () => ({
        adjustment: await this.createAdjustmentUseCase.execute(input),
      }),
    });
  }
}
