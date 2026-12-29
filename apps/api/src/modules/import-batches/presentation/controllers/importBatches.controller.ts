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
import { parseUuidOrBadRequest } from '../../../../shared/presentation/schemas/commonSchemas.js';
import {
  AuthGuard,
  CsrfGuard,
  type AuthenticatedFastifyRequest,
} from '../../../auth/index.js';
import {
  CancelImportBatchUseCase,
  ConfirmImportBatchUseCase,
  GetImportBatchDetailUseCase,
  ListImportBatchesUseCase,
  UpdateImportBatchItemUseCase,
} from '../../application/use-cases/importBatchUseCases.js';
import {
  confirmBatchBodySchema,
  type ConfirmBatchBodyDto,
  updateItemBodySchema,
  type UpdateItemBodyDto,
} from '../schemas/importBatchesSchemas.js';

@Controller('import-batches')
export class ImportBatchesController {
  constructor(
    @Inject(ListImportBatchesUseCase)
    private readonly listUseCase: ListImportBatchesUseCase,
    @Inject(GetImportBatchDetailUseCase)
    private readonly getDetailUseCase: GetImportBatchDetailUseCase,
    @Inject(UpdateImportBatchItemUseCase)
    private readonly updateItemUseCase: UpdateImportBatchItemUseCase,
    @Inject(ConfirmImportBatchUseCase)
    private readonly confirmUseCase: ConfirmImportBatchUseCase,
    @Inject(CancelImportBatchUseCase)
    private readonly cancelUseCase: CancelImportBatchUseCase,
  ) {}

  @Get()
  @UseGuards(AuthGuard)
  public async list(@Req() request: AuthenticatedFastifyRequest) {
    const batches = await this.listUseCase.execute(request.authUser!.id);
    return { batches };
  }

  @Get(':id')
  @UseGuards(AuthGuard)
  public async getDetail(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ) {
    const batchId = parseUuidOrBadRequest(rawId, 'Identificador de lote inválido.');
    return this.getDetailUseCase.execute(request.authUser!.id, batchId);
  }

  @Patch(':id/items/:itemId')
  @UseGuards(AuthGuard, CsrfGuard)
  public async updateItem(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawBatchId: string,
    @Param('itemId') rawItemId: string,
    @Body(new ZodValidationPipe(updateItemBodySchema)) body: UpdateItemBodyDto,
  ) {
    const batchId = parseUuidOrBadRequest(rawBatchId, 'Identificador de lote inválido.');
    const itemId = parseUuidOrBadRequest(rawItemId, 'Identificador de item inválido.');
    const item = await this.updateItemUseCase.execute({
      ownerUserId: request.authUser!.id,
      batchId,
      itemId,
      ...body,
    });
    return { item };
  }

  @Post(':id/confirm')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard)
  public async confirm(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
    @Body(new ZodValidationPipe(confirmBatchBodySchema)) body: ConfirmBatchBodyDto,
  ) {
    const batchId = parseUuidOrBadRequest(rawId, 'Identificador de lote inválido.');
    return this.confirmUseCase.execute(request.authUser!.id, batchId, body.idempotencyKey);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @UseGuards(AuthGuard, CsrfGuard)
  public async cancel(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ) {
    const batchId = parseUuidOrBadRequest(rawId, 'Identificador de lote inválido.');
    const batch = await this.cancelUseCase.execute(request.authUser!.id, batchId);
    return { batch };
  }
}
