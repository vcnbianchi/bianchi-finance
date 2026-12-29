import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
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
  CreateInstallmentPurchaseUseCase,
  DeleteInstallmentPurchaseUseCase,
  GetInstallmentPurchaseUseCase,
} from '../../application/use-cases/installmentPurchaseUseCases.js';
import {
  createInstallmentPurchaseSchema,
  type CreateInstallmentPurchaseBodyDto,
} from '../schemas/installmentPurchaseSchemas.js';

@Controller('installment-purchases')
export class InstallmentPurchasesController {
  constructor(
    @Inject(GetInstallmentPurchaseUseCase)
    private readonly getUseCase: GetInstallmentPurchaseUseCase,
    @Inject(CreateInstallmentPurchaseUseCase)
    private readonly createUseCase: CreateInstallmentPurchaseUseCase,
    @Inject(DeleteInstallmentPurchaseUseCase)
    private readonly deleteUseCase: DeleteInstallmentPurchaseUseCase,
  ) {}

  @Get(':id')
  @UseGuards(AuthGuard)
  public async getOne(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ) {
    const purchaseId = parseUuidOrNotFound(
      rawId,
      'Compra parcelada não encontrada.',
      'INSTALLMENT_PURCHASE_NOT_FOUND',
    );
    return this.getUseCase.execute(request.authUser!.id, purchaseId);
  }

  @Post()
  @HttpCode(201)
  @UseGuards(AuthGuard, CsrfGuard)
  public async create(
    @Req() request: AuthenticatedFastifyRequest,
    @Body(new ZodValidationPipe(createInstallmentPurchaseSchema))
    body: CreateInstallmentPurchaseBodyDto,
  ) {
    return this.createUseCase.execute({
      ownerUserId: request.authUser!.id,
      description: body.description,
      totalAmountCents: body.totalAmountCents,
      totalInstallments: body.totalInstallments,
      purchaseDate: body.purchaseDate,
      creditCardId: body.creditCardId,
      categoryId: body.categoryId ?? null,
    });
  }

  @Delete(':id')
  @HttpCode(204)
  @UseGuards(AuthGuard, CsrfGuard)
  public async remove(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ): Promise<void> {
    const purchaseId = parseUuidOrNotFound(
      rawId,
      'Compra parcelada não encontrada.',
      'INSTALLMENT_PURCHASE_NOT_FOUND',
    );
    await this.deleteUseCase.execute(request.authUser!.id, purchaseId);
  }
}
