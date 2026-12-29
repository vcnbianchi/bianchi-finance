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
import type { z } from 'zod';
import { ZodValidationPipe } from '../../../../shared/presentation/pipes/zodValidationPipe.js';
import {
  AuthGuard,
  CsrfGuard,
  type AuthenticatedFastifyRequest,
} from '../../../auth/index.js';
import {
  ListPendingShareInvitationsUseCase,
  RespondToShareInvitationUseCase,
  ShareTransactionUseCase,
} from '../../application/use-cases/shareInvitationUseCases.js';
import {
  shareIdParamSchema,
  shareTransactionBodySchema,
  uuidParamSchema,
} from '../schemas/transactionSharesSchemas.js';

@Controller()
export class ShareInvitationsController {
  constructor(
    @Inject(ShareTransactionUseCase)
    private readonly shareTransactionUseCase: ShareTransactionUseCase,
    @Inject(ListPendingShareInvitationsUseCase)
    private readonly listPendingShareInvitationsUseCase: ListPendingShareInvitationsUseCase,
    @Inject(RespondToShareInvitationUseCase)
    private readonly respondToShareInvitationUseCase: RespondToShareInvitationUseCase,
  ) {}

  @Post('transactions/:id/share')
  @HttpCode(201)
  @UseGuards(AuthGuard, CsrfGuard)
  public async shareTransaction(
    @Req() request: AuthenticatedFastifyRequest,
    @Param(new ZodValidationPipe(uuidParamSchema)) params: z.infer<typeof uuidParamSchema>,
    @Body(new ZodValidationPipe(shareTransactionBodySchema))
    body: z.infer<typeof shareTransactionBodySchema>,
  ) {
    const transaction = await this.shareTransactionUseCase.execute({
      actorUserId: request.authUser!.id,
      transactionId: params.id,
      ...body,
    });
    return { transaction };
  }

  @Get('share-invitations')
  @UseGuards(AuthGuard)
  public async listPending(@Req() request: AuthenticatedFastifyRequest) {
    const invitations = await this.listPendingShareInvitationsUseCase.execute(
      request.authUser!.id,
    );
    return { invitations };
  }

  @Post('share-invitations/:shareId/accept')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard)
  public async accept(
    @Req() request: AuthenticatedFastifyRequest,
    @Param(new ZodValidationPipe(shareIdParamSchema)) params: z.infer<typeof shareIdParamSchema>,
  ) {
    return this.respondToShareInvitationUseCase.execute(
      request.authUser!.id,
      params.shareId,
      'accept',
    );
  }

  @Post('share-invitations/:shareId/decline')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard)
  public async decline(
    @Req() request: AuthenticatedFastifyRequest,
    @Param(new ZodValidationPipe(shareIdParamSchema)) params: z.infer<typeof shareIdParamSchema>,
  ) {
    return this.respondToShareInvitationUseCase.execute(
      request.authUser!.id,
      params.shareId,
      'decline',
    );
  }
}
