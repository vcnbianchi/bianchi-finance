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
  ArchiveFinancialAccountUseCase,
  CreateFinancialAccountUseCase,
  ListFinancialAccountsUseCase,
  UnarchiveFinancialAccountUseCase,
  UpdateFinancialAccountUseCase,
} from '../../application/use-cases/financialAccountUseCases.js';
import {
  createAccountSchema,
  type CreateAccountBodyDto,
  parseUuidOrNotFound,
  updateAccountSchema,
  type UpdateAccountBodyDto,
} from '../schemas/ledgerSchemas.js';

@Controller('financial-accounts')
export class FinancialAccountsController {
  constructor(
    @Inject(ListFinancialAccountsUseCase) private readonly listUseCase: ListFinancialAccountsUseCase,
    @Inject(CreateFinancialAccountUseCase)
    private readonly createUseCase: CreateFinancialAccountUseCase,
    @Inject(UpdateFinancialAccountUseCase)
    private readonly updateUseCase: UpdateFinancialAccountUseCase,
    @Inject(ArchiveFinancialAccountUseCase)
    private readonly archiveUseCase: ArchiveFinancialAccountUseCase,
    @Inject(UnarchiveFinancialAccountUseCase)
    private readonly unarchiveUseCase: UnarchiveFinancialAccountUseCase,
  ) {}

  @Get()
  @UseGuards(AuthGuard)
  public async list(@Req() request: AuthenticatedFastifyRequest) {
    const accounts = await this.listUseCase.execute(request.authUser!.id);
    return { accounts };
  }

  @Post()
  @HttpCode(201)
  @UseGuards(AuthGuard, CsrfGuard)
  public async create(
    @Req() request: AuthenticatedFastifyRequest,
    @Body(new ZodValidationPipe(createAccountSchema)) body: CreateAccountBodyDto,
  ) {
    const account = await this.createUseCase.execute({
      ownerUserId: request.authUser!.id,
      ...body,
    });
    return { account };
  }

  @Patch(':id')
  @UseGuards(AuthGuard, CsrfGuard)
  public async update(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
    @Body(new ZodValidationPipe(updateAccountSchema)) body: UpdateAccountBodyDto,
  ) {
    const accountId = parseUuidOrNotFound(
      rawId,
      'Conta financeira não encontrada.',
      'FINANCIAL_ACCOUNT_NOT_FOUND',
    );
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
  ) {
    const accountId = parseUuidOrNotFound(
      rawId,
      'Conta financeira não encontrada.',
      'FINANCIAL_ACCOUNT_NOT_FOUND',
    );
    const account = await this.archiveUseCase.execute(request.authUser!.id, accountId);
    return { account };
  }

  @Post(':id/unarchive')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard)
  public async unarchive(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ) {
    const accountId = parseUuidOrNotFound(
      rawId,
      'Conta financeira não encontrada.',
      'FINANCIAL_ACCOUNT_NOT_FOUND',
    );
    const account = await this.unarchiveUseCase.execute(request.authUser!.id, accountId);
    return { account };
  }
}
