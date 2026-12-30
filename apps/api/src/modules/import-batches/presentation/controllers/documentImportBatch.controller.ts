import {
  createImportBatchBodySchema,
  type CreateImportBatchBodyDto,
  type ImportBatchDetailDto,
} from '@bianchi-finance/shared';
import { Body, Controller, HttpCode, Inject, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ZodValidationPipe } from '../../../../shared/presentation/pipes/zodValidationPipe.js';
import { parseUuidOrBadRequest } from '../../../../shared/presentation/schemas/commonSchemas.js';
import { AuthGuard, CsrfGuard, type AuthenticatedFastifyRequest } from '../../../auth/index.js';
import { CreateImportBatchUseCase } from '../../application/use-cases/importBatchUseCases.js';

@Controller('imported-documents')
export class DocumentImportBatchController {
  constructor(
    @Inject(CreateImportBatchUseCase)
    private readonly createImportBatchUseCase: CreateImportBatchUseCase,
  ) {}

  @Post(':id/import-batch')
  @HttpCode(202)
  @UseGuards(AuthGuard, CsrfGuard)
  public async createImportBatch(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
    @Body(new ZodValidationPipe(createImportBatchBodySchema)) body: CreateImportBatchBodyDto,
  ): Promise<ImportBatchDetailDto> {
    const documentId = parseUuidOrBadRequest(rawId, 'Identificador de documento inválido.');
    return this.createImportBatchUseCase.execute({
      ownerUserId: request.authUser!.id,
      importedDocumentId: documentId,
      defaultFinancialAccountId: body.defaultFinancialAccountId ?? null,
      defaultCreditCardId: body.defaultCreditCardId ?? null,
      referenceTimeZone: request.authUser!.timezone,
      defaultCurrencyCode: request.authUser!.defaultCurrencyCode,
    });
  }
}
