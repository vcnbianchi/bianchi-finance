import {
  createTransactionBodySchema,
  listTransactionsQuerySchema,
  updateTransactionBodySchema,
  type CreateTransactionBodyDto,
  type ListTransactionsQueryDto,
  type TransactionListResponse,
  type TransactionResponse,
  type UpdateTransactionBodyDto,
} from '@bianchi-finance/shared';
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
import type { IdempotencyExecutor } from '../../../../shared/application/services/idempotencyExecutor.js';
import { IDEMPOTENCY_EXECUTOR } from '../../../../shared/infrastructure/database/databaseTokens.js';
import { extractOptionalIdempotencyKey } from '../../../../shared/presentation/http/idempotencyKey.js';
import { ZodValidationPipe } from '../../../../shared/presentation/pipes/zodValidationPipe.js';
import { parseUuidOrBadRequest } from '../../../../shared/presentation/schemas/commonSchemas.js';
import { AuthGuard, CsrfGuard, type AuthenticatedFastifyRequest } from '../../../auth/index.js';
import {
  CreateTransactionUseCase,
  DeleteTransactionUseCase,
  GetTransactionUseCase,
  ListTransactionsUseCase,
  UpdateTransactionUseCase,
} from '../../application/use-cases/transactionUseCases.js';

@Controller('transactions')
export class TransactionsController {
  constructor(
    @Inject(ListTransactionsUseCase) private readonly listUseCase: ListTransactionsUseCase,
    @Inject(GetTransactionUseCase) private readonly getUseCase: GetTransactionUseCase,
    @Inject(CreateTransactionUseCase) private readonly createUseCase: CreateTransactionUseCase,
    @Inject(UpdateTransactionUseCase) private readonly updateUseCase: UpdateTransactionUseCase,
    @Inject(DeleteTransactionUseCase) private readonly deleteUseCase: DeleteTransactionUseCase,
    @Inject(IDEMPOTENCY_EXECUTOR) private readonly idempotencyExecutor: IdempotencyExecutor,
  ) {}

  @Get()
  @UseGuards(AuthGuard)
  public async list(
    @Req() request: AuthenticatedFastifyRequest,
    @Query(new ZodValidationPipe(listTransactionsQuerySchema)) query: ListTransactionsQueryDto,
  ): Promise<TransactionListResponse> {
    return this.listUseCase.execute({
      ownerUserId: request.authUser!.id,
      defaultCurrencyCode: request.authUser!.defaultCurrencyCode,
      ...query,
    });
  }

  @Get(':id')
  @UseGuards(AuthGuard)
  public async getOne(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ): Promise<TransactionResponse> {
    const transactionId = parseUuidOrBadRequest(rawId, 'Identificador de transação inválido.');
    const transaction = await this.getUseCase.execute(request.authUser!.id, transactionId);
    return { transaction };
  }

  @Post()
  @HttpCode(201)
  @UseGuards(AuthGuard, CsrfGuard)
  public async create(
    @Req() request: AuthenticatedFastifyRequest,
    @Body(new ZodValidationPipe(createTransactionBodySchema)) body: CreateTransactionBodyDto,
  ): Promise<TransactionResponse> {
    const idempotencyKey = extractOptionalIdempotencyKey(request);
    const input = {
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
    };
    return this.idempotencyExecutor.execute({
      ownerUserId: request.authUser!.id,
      scope: 'transactions:create',
      idempotencyKey,
      requestPayload: input,
      execute: async () => ({
        transaction: await this.createUseCase.execute(input),
      }),
    });
  }

  @Patch(':id')
  @UseGuards(AuthGuard, CsrfGuard)
  public async update(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
    @Body(new ZodValidationPipe(updateTransactionBodySchema)) body: UpdateTransactionBodyDto,
  ): Promise<TransactionResponse> {
    const transactionId = parseUuidOrBadRequest(rawId, 'Identificador de transação inválido.');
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
  public async remove(@Req() request: AuthenticatedFastifyRequest, @Param('id') rawId: string): Promise<void> {
    const transactionId = parseUuidOrBadRequest(rawId, 'Identificador de transação inválido.');
    await this.deleteUseCase.execute(request.authUser!.id, transactionId);
  }
}
