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
import { parseUuidOrNotFound } from '../../../../shared/presentation/schemas/commonSchemas.js';
import {
  AuthGuard,
  CsrfGuard,
  type AuthenticatedFastifyRequest,
} from '../../../auth/index.js';
import {
  CreateTransactionUseCase,
  DeleteTransactionUseCase,
  GetTransactionUseCase,
  ListTransactionsUseCase,
  UpdateTransactionUseCase,
} from '../../application/use-cases/transactionUseCases.js';
import {
  createTransactionSchema,
  type CreateTransactionBodyDto,
  listTransactionsQuerySchema,
  type ListTransactionsQueryDto,
  updateTransactionSchema,
  type UpdateTransactionBodyDto,
} from '../schemas/transactionSchemas.js';

@Controller('transactions')
export class TransactionsController {
  constructor(
    @Inject(ListTransactionsUseCase) private readonly listUseCase: ListTransactionsUseCase,
    @Inject(GetTransactionUseCase) private readonly getUseCase: GetTransactionUseCase,
    @Inject(CreateTransactionUseCase) private readonly createUseCase: CreateTransactionUseCase,
    @Inject(UpdateTransactionUseCase) private readonly updateUseCase: UpdateTransactionUseCase,
    @Inject(DeleteTransactionUseCase) private readonly deleteUseCase: DeleteTransactionUseCase,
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
}
