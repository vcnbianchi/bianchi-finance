import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ZodValidationPipe } from '../../../../shared/presentation/pipes/zodValidationPipe.js';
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
  CreateTransactionUseCase,
  DeleteTransactionUseCase,
  GetTransactionUseCase,
  ListTransactionsUseCase,
  UpdateTransactionUseCase,
} from '../../application/use-cases/transactionUseCases.js';
import {
  createAdjustmentBodySchema,
  type CreateAdjustmentBodyDto,
  createTransactionSchema,
  type CreateTransactionBodyDto,
  listTransactionsQuerySchema,
  type ListTransactionsQueryDto,
  parseUuidOrNotFound,
  updateTransactionSchema,
  type UpdateTransactionBodyDto,
} from '../schemas/ledgerSchemas.js';

@Controller('transactions')
export class TransactionsController {
  constructor(
    @Inject(ListTransactionsUseCase) private readonly listUseCase: ListTransactionsUseCase,
    @Inject(GetTransactionUseCase) private readonly getUseCase: GetTransactionUseCase,
    @Inject(CreateTransactionUseCase) private readonly createUseCase: CreateTransactionUseCase,
    @Inject(UpdateTransactionUseCase) private readonly updateUseCase: UpdateTransactionUseCase,
    @Inject(DeleteTransactionUseCase) private readonly deleteUseCase: DeleteTransactionUseCase,
    @Inject(ListExpenseAdjustmentsUseCase)
    private readonly listAdjustmentsUseCase: ListExpenseAdjustmentsUseCase,
    @Inject(CreateExpenseAdjustmentUseCase)
    private readonly createAdjustmentUseCase: CreateExpenseAdjustmentUseCase,
  ) {}

  @Get()
  @UseGuards(AuthGuard)
  public async list(
    @Req() request: AuthenticatedFastifyRequest,
    @Query(new ZodValidationPipe(listTransactionsQuerySchema)) query: ListTransactionsQueryDto,
  ) {
    return this.listUseCase.execute({
      ownerUserId: request.authUser!.id,
      ...query,
    });
  }

  @Get(':id')
  @UseGuards(AuthGuard)
  public async getOne(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ) {
    const transactionId = parseUuidOrNotFound(
      rawId,
      'Transação não encontrada.',
      'TRANSACTION_NOT_FOUND',
    );
    const transaction = await this.getUseCase.execute(request.authUser!.id, transactionId);
    return { transaction };
  }

  @Post()
  @HttpCode(201)
  @UseGuards(AuthGuard, CsrfGuard)
  public async create(
    @Req() request: AuthenticatedFastifyRequest,
    @Body(new ZodValidationPipe(createTransactionSchema)) body: CreateTransactionBodyDto,
  ) {
    const transaction = await this.createUseCase.execute({
      ownerUserId: request.authUser!.id,
      type: body.type,
      description: body.description,
      amountCents: body.amountCents,
      occurredOn: body.occurredOn,
      financialAccountId: body.financialAccountId ?? null,
      destinationFinancialAccountId: body.destinationFinancialAccountId ?? null,
      creditCardId: body.creditCardId ?? null,
      statementId: body.statementId ?? null,
      categoryId: body.categoryId ?? null,
    });
    return { transaction };
  }

  @Patch(':id')
  @UseGuards(AuthGuard, CsrfGuard)
  public async update(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
    @Body(new ZodValidationPipe(updateTransactionSchema)) body: UpdateTransactionBodyDto,
  ) {
    const transactionId = parseUuidOrNotFound(
      rawId,
      'Transação não encontrada.',
      'TRANSACTION_NOT_FOUND',
    );
    const transaction = await this.updateUseCase.execute({
      ownerUserId: request.authUser!.id,
      transactionId,
      ...body,
    });
    return { transaction };
  }

  @Delete(':id')
  @HttpCode(204)
  @UseGuards(AuthGuard, CsrfGuard)
  public async remove(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ): Promise<void> {
    const transactionId = parseUuidOrNotFound(
      rawId,
      'Transação não encontrada.',
      'TRANSACTION_NOT_FOUND',
    );
    await this.deleteUseCase.execute(request.authUser!.id, transactionId);
  }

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
