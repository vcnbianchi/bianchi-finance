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
  Res,
  UseGuards,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import {
  PayloadTooLargeError,
  ValidationError,
} from '../../../../shared/domain/errors/domainError.js';
import { ZodValidationPipe } from '../../../../shared/presentation/pipes/zodValidationPipe.js';
import {
  AuthGuard,
  CsrfGuard,
  type AuthenticatedFastifyRequest,
} from '../../../auth/index.js';
import { CreateImportBatchUseCase } from '../../application/use-cases/importBatchUseCases.js';
import {
  DeleteImportedDocumentUseCase,
  DownloadImportedDocumentUseCase,
  ListImportedDocumentsUseCase,
  UploadImportedDocumentUseCase,
} from '../../application/use-cases/importedDocumentUseCases.js';
import {
  createBatchBodySchema,
  type CreateBatchBodyDto,
  documentTypeSchema,
  parseUuidOrBadRequest,
} from '../schemas/documentsSchemas.js';

function getErrorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

function isMalformedMultipartError(error: unknown): boolean {
  const code = getErrorCode(error);
  if (
    code === 'FST_INVALID_MULTIPART_CONTENT_TYPE' ||
    code === 'FST_PARTS_LIMIT' ||
    code === 'FST_FIELDS_LIMIT' ||
    code === 'FST_FIELD_VALUE_TOO_LONG' ||
    code === 'FST_PROTO_VIOLATION'
  ) {
    return true;
  }
  if (error instanceof Error) {
    return /Multipart|Boundary not found|Unexpected end of form|Malformed part header/i.test(
      error.message,
    );
  }
  return false;
}

@Controller('imported-documents')
export class ImportedDocumentsController {
  constructor(
    @Inject(ListImportedDocumentsUseCase)
    private readonly listUseCase: ListImportedDocumentsUseCase,
    @Inject(UploadImportedDocumentUseCase)
    private readonly uploadUseCase: UploadImportedDocumentUseCase,
    @Inject(DownloadImportedDocumentUseCase)
    private readonly downloadUseCase: DownloadImportedDocumentUseCase,
    @Inject(DeleteImportedDocumentUseCase)
    private readonly deleteUseCase: DeleteImportedDocumentUseCase,
    @Inject(CreateImportBatchUseCase)
    private readonly createImportBatchUseCase: CreateImportBatchUseCase,
  ) {}

  @Get()
  @UseGuards(AuthGuard)
  public async list(@Req() request: AuthenticatedFastifyRequest) {
    const documents = await this.listUseCase.execute(request.authUser!.id);
    return { documents };
  }

  @Post()
  @HttpCode(201)
  @UseGuards(AuthGuard, CsrfGuard)
  public async upload(@Req() request: AuthenticatedFastifyRequest) {
    if (!request.isMultipart()) {
      throw new ValidationError(
        'Envie o documento utilizando multipart/form-data.',
        'MULTIPART_REQUIRED',
      );
    }

    let rawDocumentType: string | undefined;
    let uploadedFile:
      | {
          filename: string;
          mimetype: string;
          buffer: Buffer;
        }
      | undefined;

    try {
      for await (const part of request.parts()) {
        if (part.type === 'file') {
          const buffer = await part.toBuffer();
          uploadedFile = {
            filename: part.filename,
            mimetype: part.mimetype,
            buffer,
          };
        } else if (part.fieldname === 'documentType' && typeof part.value === 'string') {
          rawDocumentType = part.value;
        }
      }
    } catch (error) {
      const code = getErrorCode(error);
      if (code === 'FST_REQ_FILE_TOO_LARGE') {
        throw new PayloadTooLargeError(
          'O arquivo excede o limite máximo de 10 MB.',
          'PDF_FILE_TOO_LARGE',
        );
      }
      if (code === 'FST_FILES_LIMIT') {
        throw new ValidationError('Envie apenas um arquivo PDF por vez.', 'TOO_MANY_FILES');
      }
      if (isMalformedMultipartError(error)) {
        throw new ValidationError(
          'Requisição de upload inválida ou incompleta.',
          'MALFORMED_MULTIPART',
        );
      }
      throw error;
    }

    const parsedType = documentTypeSchema.safeParse(rawDocumentType);
    if (!parsedType.success) {
      throw new ValidationError(
        parsedType.error.issues[0]?.message ??
          'Tipo de documento inválido. Selecione fatura, extrato ou cupom fiscal.',
        'INVALID_DOCUMENT_TYPE',
      );
    }

    if (!uploadedFile) {
      throw new ValidationError('Selecione um arquivo PDF para enviar.', 'MISSING_PDF_FILE');
    }

    return this.uploadUseCase.execute({
      ownerUserId: request.authUser!.id,
      documentType: parsedType.data,
      filename: uploadedFile.filename,
      mimeType: uploadedFile.mimetype,
      buffer: uploadedFile.buffer,
    });
  }

  @Get(':id/download')
  @UseGuards(AuthGuard)
  public async download(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
    @Res() reply: FastifyReply,
  ): Promise<FastifyReply> {
    const documentId = parseUuidOrBadRequest(rawId, 'Identificador de documento inválido.');
    const result = await this.downloadUseCase.execute(request.authUser!.id, documentId);

    return reply
      .status(200)
      .header('Content-Type', result.contentType)
      .header('Content-Disposition', result.contentDisposition)
      .header('X-Content-Type-Options', 'nosniff')
      .header('Cache-Control', 'private, no-store')
      .send(result.body);
  }

  @Delete(':id')
  @HttpCode(204)
  @UseGuards(AuthGuard, CsrfGuard)
  public async remove(
    @Req() request: AuthenticatedFastifyRequest,
    @Param('id') rawId: string,
  ): Promise<void> {
    const documentId = parseUuidOrBadRequest(rawId, 'Identificador de documento inválido.');
    await this.deleteUseCase.execute(request.authUser!.id, documentId);
  }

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
