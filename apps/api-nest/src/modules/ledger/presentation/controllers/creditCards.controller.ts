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
import {
  AuthGuard,
  CsrfGuard,
  type AuthenticatedFastifyRequest,
} from '../../../auth/index.js';
import {
  ArchiveCreditCardUseCase,
  CreateCreditCardUseCase,
  ListCardStatementsUseCase,
  ListCreditCardsUseCase,
  UnarchiveCreditCardUseCase,
  UpdateCreditCardUseCase,
} from '../../application/use-cases/creditCardUseCases.js';
import {
  createCardSchema,
  type CreateCardBodyDto,
  parseUuidOrNotFound,
  updateCardSchema,
  type UpdateCardBodyDto,
} from '../schemas/ledgerSchemas.js';

@Controller('credit-cards')
export class CreditCardsController {
  constructor(
    @Inject(ListCreditCardsUseCase) private readonly listUseCase: ListCreditCardsUseCase,
    @Inject(CreateCreditCardUseCase) private readonly createUseCase: CreateCreditCardUseCase,
    @Inject(UpdateCreditCardUseCase) private readonly updateUseCase: UpdateCreditCardUseCase,
    @Inject(ArchiveCreditCardUseCase) private readonly archiveUseCase: ArchiveCreditCardUseCase,
    @Inject(UnarchiveCreditCardUseCase)
    private readonly unarchiveUseCase: UnarchiveCreditCardUseCase,
    @Inject(ListCardStatementsUseCase)
    private readonly listStatementsUseCase: ListCardStatementsUseCase,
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
    const creditCardId = parseUuidOrNotFound(
      rawId,
      'Cartão de crédito não encontrado.',
      'CREDIT_CARD_NOT_FOUND',
    );
    const creditCard = await this.updateUseCase.execute({
      ownerUserId: request.authUser!.id,
      creditCardId,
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
    const creditCardId = parseUuidOrNotFound(
      rawId,
      'Cartão de crédito não encontrado.',
      'CREDIT_CARD_NOT_FOUND',
    );
    const creditCard = await this.archiveUseCase.execute(request.authUser!.id, creditCardId);
    return { creditCard };
  }

  @Post(':id/unarchive')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard)
  public async unarchive(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ) {
    const creditCardId = parseUuidOrNotFound(
      rawId,
      'Cartão de crédito não encontrado.',
      'CREDIT_CARD_NOT_FOUND',
    );
    const creditCard = await this.unarchiveUseCase.execute(request.authUser!.id, creditCardId);
    return { creditCard };
  }

  @Get(':id/statements')
  @UseGuards(AuthGuard)
  public async listStatements(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ) {
    const creditCardId = parseUuidOrNotFound(
      rawId,
      'Cartão de crédito não encontrado.',
      'CREDIT_CARD_NOT_FOUND',
    );
    const statements = await this.listStatementsUseCase.execute(
      request.authUser!.id,
      creditCardId,
    );
    return { statements };
  }
}
