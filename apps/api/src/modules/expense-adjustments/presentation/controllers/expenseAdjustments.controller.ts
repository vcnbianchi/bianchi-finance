import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ZodValidationPipe } from '../../../../shared/presentation/pipes/zodValidationPipe.js';
import { parseUuidOrNotFound } from '../../../../shared/presentation/schemas/commonSchemas.js';
import {
  AuthGuard,
  CsrfGuard,
  type AuthenticatedFastifyRequest,
} from '../../../auth/index.js';
import {
  CreateExpenseAdjustmentUseCase,
  ListExpenseAdjustmentsUseCase,
} from '../../application/use-cases/expenseAdjustmentUseCases.js';
import {
  createAdjustmentBodySchema,
  type CreateAdjustmentBodyDto,
} from '../schemas/expenseAdjustmentSchemas.js';

@Controller('transactions')
export class ExpenseAdjustmentsController {
  constructor(
    @Inject(ListExpenseAdjustmentsUseCase)
    private readonly listAdjustmentsUseCase: ListExpenseAdjustmentsUseCase,
    @Inject(CreateExpenseAdjustmentUseCase)
    private readonly createAdjustmentUseCase: CreateExpenseAdjustmentUseCase,
  ) {}

  @Get(':id/adjustments')
  @UseGuards(AuthGuard)
  public async listAdjustments(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ) {
    const transactionId = parseUuidOrNotFound(
      rawId,
      'Transação não encontrada.',
      'TRANSACTION_NOT_FOUND',
    );
    const adjustments = await this.listAdjustmentsUseCase.execute(
      request.authUser!.id,
      transactionId,
    );
    return { adjustments };
  }

  @Post(':id/adjustments')
  @HttpCode(201)
  @UseGuards(AuthGuard, CsrfGuard)
  public async createAdjustment(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
    @Body(new ZodValidationPipe(createAdjustmentBodySchema)) body: CreateAdjustmentBodyDto,
  ) {
    const transactionId = parseUuidOrNotFound(
      rawId,
      'Transação não encontrada.',
      'TRANSACTION_NOT_FOUND',
    );
    const adjustment = await this.createAdjustmentUseCase.execute({
      ownerUserId: request.authUser!.id,
      transactionId,
      kind: body.kind,
      description: body.description,
      amountCents: body.amountCents,
      occurredOn: body.occurredOn,
      financialAccountId: body.financialAccountId ?? null,
      creditCardId: body.creditCardId ?? null,
      statementId: body.statementId ?? null,
    });
    return { adjustment };
  }
}
