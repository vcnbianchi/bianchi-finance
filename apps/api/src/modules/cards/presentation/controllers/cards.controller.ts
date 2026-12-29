import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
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
  ArchiveCardUseCase,
  CreateCardUseCase,
  ListCardsUseCase,
  UnarchiveCardUseCase,
  UpdateCardUseCase,
} from '../../application/use-cases/cardUseCases.js';
import {
  createCardSchema,
  type CreateCardBodyDto,
  updateCardSchema,
  type UpdateCardBodyDto,
} from '../schemas/cardSchemas.js';

@Controller('cards')
export class CardsController {
  constructor(
    @Inject(ListCardsUseCase) private readonly listUseCase: ListCardsUseCase,
    @Inject(CreateCardUseCase) private readonly createUseCase: CreateCardUseCase,
    @Inject(UpdateCardUseCase) private readonly updateUseCase: UpdateCardUseCase,
    @Inject(ArchiveCardUseCase) private readonly archiveUseCase: ArchiveCardUseCase,
    @Inject(UnarchiveCardUseCase) private readonly unarchiveUseCase: UnarchiveCardUseCase,
  ) {}

  @Get()
  @UseGuards(AuthGuard)
  public async list(@Req() request: AuthenticatedFastifyRequest) {
    const creditCards = await this.listUseCase.execute(request.authUser!.id);
    return { creditCards };
  }

  @Post()
  @HttpCode(201)
  @UseGuards(AuthGuard, CsrfGuard)
  public async create(
    @Req() request: AuthenticatedFastifyRequest,
    @Body(new ZodValidationPipe(createCardSchema)) body: CreateCardBodyDto,
  ) {
    const creditCard = await this.createUseCase.execute({
      ownerUserId: request.authUser!.id,
      ...body,
    });
    return { creditCard };
  }

  @Patch(':id')
  @UseGuards(AuthGuard, CsrfGuard)
  public async update(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
    @Body(new ZodValidationPipe(updateCardSchema)) body: UpdateCardBodyDto,
  ) {
    const cardId = parseUuidOrNotFound(
      rawId,
      'Cartão de crédito não encontrado.',
      'CREDIT_CARD_NOT_FOUND',
    );
    const creditCard = await this.updateUseCase.execute({
      ownerUserId: request.authUser!.id,
      cardId,
      ...body,
    });
    return { creditCard };
  }

  @Post(':id/archive')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard)
  public async archive(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ) {
    const cardId = parseUuidOrNotFound(
      rawId,
      'Cartão de crédito não encontrado.',
      'CREDIT_CARD_NOT_FOUND',
    );
    const creditCard = await this.archiveUseCase.execute(request.authUser!.id, cardId);
    return { creditCard };
  }

  @Post(':id/unarchive')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard)
  public async unarchive(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ) {
    const cardId = parseUuidOrNotFound(
      rawId,
      'Cartão de crédito não encontrado.',
      'CREDIT_CARD_NOT_FOUND',
    );
    const creditCard = await this.unarchiveUseCase.execute(request.authUser!.id, cardId);
    return { creditCard };
  }
}
