import {
  createAccountBodySchema,
  updateAccountBodySchema,
  type AccountListResponse,
  type AccountResponse,
  type CreateAccountBodyDto,
  type UpdateAccountBodyDto,
} from '@bianchi-finance/shared';
import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ZodValidationPipe } from '../../../../shared/presentation/pipes/zodValidationPipe.js';
import { parseUuidOrBadRequest } from '../../../../shared/presentation/schemas/commonSchemas.js';
import { AuthGuard, CsrfGuard, type AuthenticatedFastifyRequest } from '../../../auth/index.js';
import {
  ArchiveAccountUseCase,
  CreateAccountUseCase,
  ListAccountsUseCase,
  UnarchiveAccountUseCase,
  UpdateAccountUseCase,
} from '../../application/use-cases/accountUseCases.js';

@Controller('accounts')
export class AccountsController {
  constructor(
    @Inject(ListAccountsUseCase) private readonly listUseCase: ListAccountsUseCase,
    @Inject(CreateAccountUseCase) private readonly createUseCase: CreateAccountUseCase,
    @Inject(UpdateAccountUseCase) private readonly updateUseCase: UpdateAccountUseCase,
    @Inject(ArchiveAccountUseCase) private readonly archiveUseCase: ArchiveAccountUseCase,
    @Inject(UnarchiveAccountUseCase) private readonly unarchiveUseCase: UnarchiveAccountUseCase,
  ) {}

  @Get()
  @UseGuards(AuthGuard)
  public async list(@Req() request: AuthenticatedFastifyRequest): Promise<AccountListResponse> {
    const accounts = await this.listUseCase.execute(request.authUser!.id);
    return { accounts };
  }

  @Post()
  @HttpCode(201)
  @UseGuards(AuthGuard, CsrfGuard)
  public async create(
    @Req() request: AuthenticatedFastifyRequest,
    @Body(new ZodValidationPipe(createAccountBodySchema)) body: CreateAccountBodyDto,
  ): Promise<AccountResponse> {
    const account = await this.createUseCase.execute({
      ownerUserId: request.authUser!.id,
      ...body,
      currencyCode: body.currencyCode ?? request.authUser!.defaultCurrencyCode,
    });
    return { account };
  }

  @Patch(':id')
  @UseGuards(AuthGuard, CsrfGuard)
  public async update(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
    @Body(new ZodValidationPipe(updateAccountBodySchema)) body: UpdateAccountBodyDto,
  ): Promise<AccountResponse> {
    const accountId = parseUuidOrBadRequest(rawId, 'Identificador de conta financeira inválido.');
    const account = await this.updateUseCase.execute({
      ownerUserId: request.authUser!.id,
      accountId,
      ...body,
    });
    return { account };
  }

  @Post(':id/archive')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard)
  public async archive(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ): Promise<AccountResponse> {
    const accountId = parseUuidOrBadRequest(rawId, 'Identificador de conta financeira inválido.');
    const account = await this.archiveUseCase.execute(request.authUser!.id, accountId);
    return { account };
  }

  @Post(':id/unarchive')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard)
  public async unarchive(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ): Promise<AccountResponse> {
    const accountId = parseUuidOrBadRequest(rawId, 'Identificador de conta financeira inválido.');
    const account = await this.unarchiveUseCase.execute(request.authUser!.id, accountId);
    return { account };
  }
}
