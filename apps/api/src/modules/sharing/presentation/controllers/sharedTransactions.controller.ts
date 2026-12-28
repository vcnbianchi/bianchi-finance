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
  Req,
  UseGuards,
} from '@nestjs/common';
import type { z } from 'zod';
import { ZodValidationPipe } from '../../../../shared/presentation/pipes/zodValidationPipe.js';
import {
  AuthGuard,
  CsrfGuard,
  type AuthenticatedFastifyRequest,
} from '../../../auth/index.js';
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
import {
  cancelSharedBodySchema,
  removeParticipantBodySchema,
  removeParticipantParamsSchema,
  updateMyShareBodySchema,
  updateSharedFieldsBodySchema,
  uuidParamSchema,
} from '../schemas/sharingSchemas.js';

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
  public async list(@Req() request: AuthenticatedFastifyRequest) {
    const transactions = await this.listSharedTransactionsUseCase.execute(
      request.authUser!.id,
    );
    return { transactions };
  }

  @Get(':id')
  @UseGuards(AuthGuard)
  public async getById(
    @Req() request: AuthenticatedFastifyRequest,
    @Param(new ZodValidationPipe(uuidParamSchema)) params: z.infer<typeof uuidParamSchema>,
  ) {
    const transaction = await this.getSharedTransactionUseCase.execute(
      request.authUser!.id,
      params.id,
    );
    return { transaction };
  }

  @Get(':id/audit')
  @UseGuards(AuthGuard)
  public async listAudit(
    @Req() request: AuthenticatedFastifyRequest,
    @Param(new ZodValidationPipe(uuidParamSchema)) params: z.infer<typeof uuidParamSchema>,
  ) {
    const entries = await this.listSharedTransactionAuditUseCase.execute(
      request.authUser!.id,
      params.id,
    );
    return { entries };
  }

  @Patch(':id')
  @UseGuards(AuthGuard, CsrfGuard)
  public async updateSharedFields(
    @Req() request: AuthenticatedFastifyRequest,
    @Param(new ZodValidationPipe(uuidParamSchema)) params: z.infer<typeof uuidParamSchema>,
    @Body(new ZodValidationPipe(updateSharedFieldsBodySchema))
    body: z.infer<typeof updateSharedFieldsBodySchema>,
  ) {
    const transaction = await this.updateSharedTransactionUseCase.execute({
      actorUserId: request.authUser!.id,
      transactionId: params.id,
      ...body,
    });
    return { transaction };
  }

  @Post(':id/reconfirm')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard)
  public async reconfirm(
    @Req() request: AuthenticatedFastifyRequest,
    @Param(new ZodValidationPipe(uuidParamSchema)) params: z.infer<typeof uuidParamSchema>,
  ) {
    const transaction = await this.reconfirmSharedTransactionUseCase.execute(
      request.authUser!.id,
      params.id,
    );
    return { transaction };
  }

  @Delete(':id/participants/:shareId')
  @UseGuards(AuthGuard, CsrfGuard)
  public async removeParticipant(
    @Req() request: AuthenticatedFastifyRequest,
    @Param(new ZodValidationPipe(removeParticipantParamsSchema))
    params: z.infer<typeof removeParticipantParamsSchema>,
    @Body(new ZodValidationPipe(removeParticipantBodySchema))
    body: z.infer<typeof removeParticipantBodySchema>,
  ) {
    const transaction = await this.removeSharedParticipantUseCase.execute({
      actorUserId: request.authUser!.id,
      transactionId: params.id,
      targetShareId: params.shareId,
      ...(body ?? {}),
    });
    return { transaction };
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard)
  public async cancel(
    @Req() request: AuthenticatedFastifyRequest,
    @Param(new ZodValidationPipe(uuidParamSchema)) params: z.infer<typeof uuidParamSchema>,
    @Body(new ZodValidationPipe(cancelSharedBodySchema))
    body: z.infer<typeof cancelSharedBodySchema>,
  ) {
    const transaction = await this.cancelSharedTransactionUseCase.execute(
      request.authUser!.id,
      params.id,
      body?.reason ?? null,
    );
    return { transaction };
  }

  @Patch(':id/my-share')
  @UseGuards(AuthGuard, CsrfGuard)
  public async updateMyShare(
    @Req() request: AuthenticatedFastifyRequest,
    @Param(new ZodValidationPipe(uuidParamSchema)) params: z.infer<typeof uuidParamSchema>,
    @Body(new ZodValidationPipe(updateMyShareBodySchema))
    body: z.infer<typeof updateMyShareBodySchema>,
  ) {
    const transaction = await this.updateMyShareMetadataUseCase.execute({
      actorUserId: request.authUser!.id,
      transactionId: params.id,
      ...body,
    });
    return { transaction };
  }
}
