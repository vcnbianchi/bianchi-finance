import {
  IMPORTED_DOCUMENT_TYPES,
  MAX_IMPORTED_DOCUMENT_SIZE_BYTES,
  type ImportedDocumentDto,
  type ImportedDocumentType,
  type UploadImportedDocumentResponse,
} from '@bianchi-finance/shared';
import multipart from '@fastify/multipart';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import { z } from 'zod';
import type { DatabaseClient } from '../../db/client.js';
import {
  importBatches,
  importedDocuments,
  type ImportedDocumentRecord,
} from '../../db/schema.js';
import type { FileStoragePort } from './fileStoragePort.js';
import {
  PdfValidationError,
  buildContentDispositionHeader,
  validateAndSanitizeFilename,
  validatePdfBuffer,
  validatePdfMimeType,
} from './pdfValidation.js';

const documentIdParamsSchema = z.object({
  id: z.string().uuid('Identificador de documento inválido.'),
});

const documentTypeSchema = z.enum(IMPORTED_DOCUMENT_TYPES, {
  errorMap: () => ({
    message: 'Tipo de documento inválido. Selecione fatura, extrato ou cupom fiscal.',
  }),
});

export interface DocumentRoutesOptions {
  db: DatabaseClient['db'];
  fileStorage: FileStoragePort;
  requireAuth: preHandlerHookHandler;
  requireCsrf: preHandlerHookHandler;
}

function toImportedDocumentDto(record: ImportedDocumentRecord): ImportedDocumentDto {
  return {
    id: record.id,
    documentType: record.documentType as ImportedDocumentType,
    originalFilename: record.originalFilename,
    mimeType: record.mimeType,
    sizeBytes: record.sizeBytes,
    sha256Hash: record.sha256Hash,
    createdAt: record.createdAt.toISOString(),
  };
}

async function findActiveOwnedDocument(
  db: DatabaseClient['db'],
  actorUserId: string,
  documentId: string,
): Promise<ImportedDocumentRecord | null> {
  const [record] = await db
    .select()
    .from(importedDocuments)
    .where(
      and(
        eq(importedDocuments.id, documentId),
        eq(importedDocuments.ownerUserId, actorUserId),
        isNull(importedDocuments.deletedAt),
      ),
    )
    .limit(1);

  return record ?? null;
}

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

export async function registerDocumentRoutes(
  app: FastifyInstance,
  options: DocumentRoutesOptions,
): Promise<void> {
  const { db, fileStorage, requireAuth, requireCsrf } = options;

  await app.register(async (documentScope) => {
    await documentScope.register(multipart, {
      throwFileSizeLimit: true,
      // Preserve raw multipart filenames so validateAndSanitizeFilename explicitly rejects path traversal (SEC-05).
      preservePath: true,
      limits: {
        fileSize: MAX_IMPORTED_DOCUMENT_SIZE_BYTES,
        files: 1,
        fields: 5,
        fieldSize: 1024,
      },
    });

    documentScope.get(
      '/imported-documents',
      { preHandler: [requireAuth] },
      async (request, reply) => {
        const actorUserId = request.authUser!.id;
        const rows = await db
          .select()
          .from(importedDocuments)
          .where(
            and(
              eq(importedDocuments.ownerUserId, actorUserId),
              isNull(importedDocuments.deletedAt),
            ),
          )
          .orderBy(desc(importedDocuments.createdAt));

        return reply.status(200).send({
          documents: rows.map(toImportedDocumentDto),
        });
      },
    );

    documentScope.post(
      '/imported-documents',
      { preHandler: [requireAuth, requireCsrf] },
      async (request, reply) => {
        const actorUserId = request.authUser!.id;

        if (!request.isMultipart()) {
          return reply.status(400).send({
            error: 'Envie o documento utilizando multipart/form-data.',
          });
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
            return reply.status(413).send({
              error: 'O arquivo excede o limite máximo de 10 MB.',
            });
          }
          if (code === 'FST_FILES_LIMIT') {
            return reply.status(400).send({
              error: 'Envie apenas um arquivo PDF por vez.',
            });
          }
          if (isMalformedMultipartError(error)) {
            return reply.status(400).send({
              error: 'Requisição de upload inválida ou incompleta.',
            });
          }
          throw error;
        }

        const parsedType = documentTypeSchema.safeParse(rawDocumentType);
        if (!parsedType.success) {
          return reply.status(400).send({
            error:
              parsedType.error.issues[0]?.message ??
              'Tipo de documento inválido. Selecione fatura, extrato ou cupom fiscal.',
          });
        }

        if (!uploadedFile) {
          return reply.status(400).send({
            error: 'Selecione um arquivo PDF para enviar.',
          });
        }

        let sanitizedFilename: string;
        let validatedPdf: { sizeBytes: number; sha256Hash: string };
        try {
          validatePdfMimeType(uploadedFile.mimetype);
          sanitizedFilename = validateAndSanitizeFilename(uploadedFile.filename);
          validatedPdf = validatePdfBuffer(uploadedFile.buffer);
        } catch (error) {
          if (error instanceof PdfValidationError) {
            return reply.status(error.statusCode).send({ error: error.message });
          }
          throw error;
        }

        // Include previously deleted documents so re-uploading a PDF deleted for privacy (SEC-06) still warns about duplicates.
        const [existingDuplicate] = await db
          .select({ id: importedDocuments.id })
          .from(importedDocuments)
          .where(
            and(
              eq(importedDocuments.ownerUserId, actorUserId),
              eq(importedDocuments.sha256Hash, validatedPdf.sha256Hash),
            ),
          )
          .orderBy(desc(importedDocuments.createdAt))
          .limit(1);

        const storageKey = randomUUID();

        await fileStorage.putObject({
          key: storageKey,
          body: uploadedFile.buffer,
          contentType: 'application/pdf',
        });

        let created: ImportedDocumentRecord;
        try {
          const [inserted] = await db
            .insert(importedDocuments)
            .values({
              ownerUserId: actorUserId,
              documentType: parsedType.data,
              originalFilename: sanitizedFilename,
              mimeType: 'application/pdf',
              sizeBytes: validatedPdf.sizeBytes,
              storageKey,
              sha256Hash: validatedPdf.sha256Hash,
            })
            .returning();

          if (!inserted) {
            throw new Error('Failed to persist imported document metadata');
          }
          created = inserted;
        } catch (dbError) {
          await fileStorage.deleteObject(storageKey).catch(() => undefined);
          throw dbError;
        }

        const responseBody: UploadImportedDocumentResponse = {
          document: toImportedDocumentDto(created),
          isDuplicateUpload: Boolean(existingDuplicate),
          duplicateOfDocumentId: existingDuplicate?.id ?? null,
        };

        return reply.status(201).send(responseBody);
      },
    );

    documentScope.get(
      '/imported-documents/:id/download',
      { preHandler: [requireAuth] },
      async (request, reply) => {
        const parsedParams = documentIdParamsSchema.safeParse(request.params);
        if (!parsedParams.success) {
          return reply.status(400).send({
            error: parsedParams.error.issues[0]?.message ?? 'Identificador de documento inválido.',
          });
        }

        const record = await findActiveOwnedDocument(
          db,
          request.authUser!.id,
          parsedParams.data.id,
        );
        if (!record) {
          return reply.status(404).send({
            error: 'Documento não encontrado.',
          });
        }

        const stored = await fileStorage.getObject(record.storageKey);
        if (!stored) {
          return reply.status(404).send({
            error: 'Documento não encontrado.',
          });
        }

        return reply
          .status(200)
          .header('Content-Type', 'application/pdf')
          .header('Content-Disposition', buildContentDispositionHeader(record.originalFilename))
          .header('X-Content-Type-Options', 'nosniff')
          .header('Cache-Control', 'private, no-store')
          .send(stored.body);
      },
    );

    documentScope.delete(
      '/imported-documents/:id',
      { preHandler: [requireAuth, requireCsrf] },
      async (request, reply) => {
        const parsedParams = documentIdParamsSchema.safeParse(request.params);
        if (!parsedParams.success) {
          return reply.status(400).send({
            error: parsedParams.error.issues[0]?.message ?? 'Identificador de documento inválido.',
          });
        }

        const actorUserId = request.authUser!.id;
        const record = await findActiveOwnedDocument(db, actorUserId, parsedParams.data.id);
        if (!record) {
          return reply.status(404).send({
            error: 'Documento não encontrado.',
          });
        }

        // Remove the physical binary from private S3/MinIO first (SEC-06).
        await fileStorage.deleteObject(record.storageKey);

        const now = new Date();
        await db.transaction(async (tx) => {
          await tx
            .update(importedDocuments)
            .set({ deletedAt: now })
            .where(
              and(
                eq(importedDocuments.id, record.id),
                eq(importedDocuments.ownerUserId, actorUserId),
                isNull(importedDocuments.deletedAt),
              ),
            );

          // Cancel any open unconfirmed Import Batch tied to this deleted PDF.
          await tx
            .update(importBatches)
            .set({
              status: 'cancelled',
              cancelledAt: now,
              updatedAt: now,
            })
            .where(
              and(
                eq(importBatches.importedDocumentId, record.id),
                eq(importBatches.ownerUserId, actorUserId),
                inArray(importBatches.status, ['processing', 'ready_for_review', 'failed']),
              ),
            );
        });

        return reply.status(204).send();
      },
    );
  });
}
