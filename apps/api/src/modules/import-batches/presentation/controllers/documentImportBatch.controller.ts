import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Param,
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
import { CreateImportBatchUseCase } from '../../application/use-cases/importBatchUseCases.js';
import {
  createBatchBodySchema,
  type CreateBatchBodyDto,
} from '../schemas/importBatchesSchemas.js';

@Controller('imported-documents')
export class DocumentImportBatchController {
  constructor(
    @Inject(CreateImportBatchUseCase)
    private readonly createImportBatchUseCase: CreateImportBatchUseCase,
  ) {}

  @Post(':id/import-batch')
  @HttpCode(201)
  @UseGuards(AuthGuard, CsrfGuard)
  public async createImportBatch(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
    @Body(new ZodValidationPipe(createBatchBodySchema)) body: CreateBatchBodyDto,
  ) {
    const documentId = parseUuidOrBadRequest(rawId, 'Identificador de documento inválido.');
    return this.createImportBatchUseCase.execute({
      ownerUserId: request.authUser!.id,
      importedDocumentId: documentId,
      defaultFinancialAccountId: body.defaultFinancialAccountId ?? null,
      defaultCreditCardId: body.defaultCreditCardId ?? null,
    });
  }
}
