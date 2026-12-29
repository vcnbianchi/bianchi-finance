import {
  cancelSharedBodySchema,
  reconfirmSharedBodySchema,
  removeParticipantBodySchema,
  updateMyShareBodySchema,
  updateSharedFieldsBodySchema,
  type CancelSharedBodyDto,
  type ReconfirmSharedBodyDto,
  type RemoveParticipantBodyDto,
  type SharedAuditEntryListResponse,
  type SharedTransactionListResponse,
  type SharedTransactionResponse,
  type UpdateMyShareBodyDto,
  type UpdateSharedFieldsBodyDto,
} from '@bianchi-finance/shared';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ZodValidationPipe } from '../../../../shared/presentation/pipes/zodValidationPipe.js';
import { parseUuidOrBadRequest } from '../../../../shared/presentation/schemas/commonSchemas.js';
import { AuthGuard, CsrfGuard, type AuthenticatedFastifyRequest } from '../../../auth/index.js';
import {
  CancelSharedTransactionUseCase,
  GetSharedTransactionUseCase,
  ListSharedTransactionAuditUseCase,
  ListSharedTransactionsUseCase,
  ReconfirmSharedTransactionUseCase,
  RemoveSharedParticipantUseCase,
  UpdateMyShareMetadataUseCase,
  UpdateSharedTransactionUseCase,
} from '../../application/use-cases/manageSharedTransactionUseCases.js';

@Controller('shared-transactions')
export class SharedTransactionsController {
  constructor(
    @Inject(ListSharedTransactionsUseCase)
    private readonly listSharedTransactionsUseCase: ListSharedTransactionsUseCase,
    @Inject(GetSharedTransactionUseCase)
    private readonly getSharedTransactionUseCase: GetSharedTransactionUseCase,
    @Inject(ListSharedTransactionAuditUseCase)
    private readonly listSharedTransactionAuditUseCase: ListSharedTransactionAuditUseCase,
    @Inject(UpdateSharedTransactionUseCase)
    private readonly updateSharedTransactionUseCase: UpdateSharedTransactionUseCase,
    @Inject(ReconfirmSharedTransactionUseCase)
    private readonly reconfirmSharedTransactionUseCase: ReconfirmSharedTransactionUseCase,
    @Inject(RemoveSharedParticipantUseCase)
    private readonly removeSharedParticipantUseCase: RemoveSharedParticipantUseCase,
    @Inject(CancelSharedTransactionUseCase)
    private readonly cancelSharedTransactionUseCase: CancelSharedTransactionUseCase,
    @Inject(UpdateMyShareMetadataUseCase)
    private readonly updateMyShareMetadataUseCase: UpdateMyShareMetadataUseCase,
  ) {}

  @Get()
  @UseGuards(AuthGuard)
  public async list(@Req() request: AuthenticatedFastifyRequest): Promise<SharedTransactionListResponse> {
    const transactions = await this.listSharedTransactionsUseCase.execute(request.authUser!.id);
    return { transactions };
  }

  @Get(':id')
  @UseGuards(AuthGuard)
  public async getById(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ): Promise<SharedTransactionResponse> {
    const transactionId = parseUuidOrBadRequest(rawId, 'Identificador de transação inválido.');
    const transaction = await this.getSharedTransactionUseCase.execute(request.authUser!.id, transactionId);
    return { transaction };
  }

  @Get(':id/audit')
  @UseGuards(AuthGuard)
  public async listAudit(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ): Promise<SharedAuditEntryListResponse> {
    const transactionId = parseUuidOrBadRequest(rawId, 'Identificador de transação inválido.');
    const entries = await this.listSharedTransactionAuditUseCase.execute(request.authUser!.id, transactionId);
    return { entries };
  }

  @Patch(':id')
  @UseGuards(AuthGuard, CsrfGuard)
  public async updateSharedFields(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
    @Body(new ZodValidationPipe(updateSharedFieldsBodySchema))
    body: UpdateSharedFieldsBodyDto,
  ): Promise<SharedTransactionResponse> {
    const transactionId = parseUuidOrBadRequest(rawId, 'Identificador de transação inválido.');
    const transaction = await this.updateSharedTransactionUseCase.execute({
      actorUserId: request.authUser!.id,
      transactionId,
      ...body,
    });
    return { transaction };
  }

  @Post(':id/reconfirm')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard)
  public async reconfirm(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
    @Body(new ZodValidationPipe(reconfirmSharedBodySchema))
    body: ReconfirmSharedBodyDto,
  ): Promise<SharedTransactionResponse> {
    const transactionId = parseUuidOrBadRequest(rawId, 'Identificador de transação inválido.');
    const transaction = await this.reconfirmSharedTransactionUseCase.execute(
      request.authUser!.id,
      transactionId,
      body?.expectedVersion,
    );
    return { transaction };
  }

  @Delete(':id/participants/:shareId')
  @UseGuards(AuthGuard, CsrfGuard)
  public async removeParticipant(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
    @Param('shareId') rawShareId: string,
    @Body(new ZodValidationPipe(removeParticipantBodySchema))
    body: RemoveParticipantBodyDto,
  ): Promise<SharedTransactionResponse> {
    const transactionId = parseUuidOrBadRequest(rawId, 'Identificador de transação inválido.');
    const targetShareId = parseUuidOrBadRequest(rawShareId, 'Identificador de participação inválido.');
    const transaction = await this.removeSharedParticipantUseCase.execute({
      actorUserId: request.authUser!.id,
      transactionId,
      targetShareId,
      ...(body ?? {}),
    });
    return { transaction };
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard)
  public async cancel(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
    @Body(new ZodValidationPipe(cancelSharedBodySchema))
    body: CancelSharedBodyDto,
  ): Promise<SharedTransactionResponse> {
    const transactionId = parseUuidOrBadRequest(rawId, 'Identificador de transação inválido.');
    const transaction = await this.cancelSharedTransactionUseCase.execute(
      request.authUser!.id,
      transactionId,
      body?.reason ?? null,
      body?.expectedVersion,
    );
    return { transaction };
  }

  @Patch(':id/my-share')
  @UseGuards(AuthGuard, CsrfGuard)
  public async updateMyShare(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
    @Body(new ZodValidationPipe(updateMyShareBodySchema))
    body: UpdateMyShareBodyDto,
  ): Promise<SharedTransactionResponse> {
    const transactionId = parseUuidOrBadRequest(rawId, 'Identificador de transação inválido.');
    const transaction = await this.updateMyShareMetadataUseCase.execute({
      actorUserId: request.authUser!.id,
      transactionId,
      ...body,
    });
    return { transaction };
  }
}
