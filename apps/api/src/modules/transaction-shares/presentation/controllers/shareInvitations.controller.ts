import {
  shareTransactionBodySchema,
  type AcceptShareInvitationResponse,
  type DeclineShareInvitationResponse,
  type ShareInvitationListResponse,
  type ShareTransactionBodyDto,
  type SharedTransactionResponse,
} from '@bianchi-finance/shared';
import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ZodValidationPipe } from '../../../../shared/presentation/pipes/zodValidationPipe.js';
import { parseUuidOrBadRequest } from '../../../../shared/presentation/schemas/commonSchemas.js';
import { AuthGuard, CsrfGuard, type AuthenticatedFastifyRequest } from '../../../auth/index.js';
import {
  ListPendingShareInvitationsUseCase,
  RespondToShareInvitationUseCase,
  ShareTransactionUseCase,
} from '../../application/use-cases/shareInvitationUseCases.js';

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
    @Param('id') rawId: string,
    @Body(new ZodValidationPipe(shareTransactionBodySchema))
    body: ShareTransactionBodyDto,
  ): Promise<SharedTransactionResponse> {
    const transactionId = parseUuidOrBadRequest(rawId, 'Identificador de transação inválido.');
    const transaction = await this.shareTransactionUseCase.execute({
      actorUserId: request.authUser!.id,
      transactionId,
      ...body,
    });
    return { transaction };
  }

  @Get('share-invitations')
  @UseGuards(AuthGuard)
  public async listPending(@Req() request: AuthenticatedFastifyRequest): Promise<ShareInvitationListResponse> {
    const invitations = await this.listPendingShareInvitationsUseCase.execute(request.authUser!.id);
    return { invitations };
  }

  @Post('share-invitations/:shareId/accept')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard)
  public async accept(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('shareId') rawShareId: string,
  ): Promise<AcceptShareInvitationResponse> {
    const shareId = parseUuidOrBadRequest(rawShareId, 'Identificador de convite inválido.');
    return this.respondToShareInvitationUseCase.execute(request.authUser!.id, shareId, 'accept');
  }

  @Post('share-invitations/:shareId/decline')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard)
  public async decline(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('shareId') rawShareId: string,
  ): Promise<DeclineShareInvitationResponse> {
    const shareId = parseUuidOrBadRequest(rawShareId, 'Identificador de convite inválido.');
    return this.respondToShareInvitationUseCase.execute(request.authUser!.id, shareId, 'decline');
  }
}
