import {
  createInstallmentPurchaseBodySchema,
  type CreateInstallmentPurchaseBodyDto,
  type InstallmentPurchaseDetailResponse,
} from '@bianchi-finance/shared';
import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ZodValidationPipe } from '../../../../shared/presentation/pipes/zodValidationPipe.js';
import { parseUuidOrBadRequest } from '../../../../shared/presentation/schemas/commonSchemas.js';
import { AuthGuard, CsrfGuard, type AuthenticatedFastifyRequest } from '../../../auth/index.js';
import {
  CreateInstallmentPurchaseUseCase,
  DeleteInstallmentPurchaseUseCase,
  GetInstallmentPurchaseUseCase,
} from '../../application/use-cases/installmentPurchaseUseCases.js';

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
  ): Promise<InstallmentPurchaseDetailResponse> {
    const purchaseId = parseUuidOrBadRequest(rawId, 'Identificador de compra parcelada inválido.');
    return this.getUseCase.execute(request.authUser!.id, purchaseId);
  }

  @Post()
  @HttpCode(201)
  @UseGuards(AuthGuard, CsrfGuard)
  public async create(
    @Req() request: AuthenticatedFastifyRequest,
    @Body(new ZodValidationPipe(createInstallmentPurchaseBodySchema))
    body: CreateInstallmentPurchaseBodyDto,
  ): Promise<InstallmentPurchaseDetailResponse> {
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
  public async remove(@Req() request: AuthenticatedFastifyRequest, @Param('id') rawId: string): Promise<void> {
    const purchaseId = parseUuidOrBadRequest(rawId, 'Identificador de compra parcelada inválido.');
    await this.deleteUseCase.execute(request.authUser!.id, purchaseId);
  }
}
