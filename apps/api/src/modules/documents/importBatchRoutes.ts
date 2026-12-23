import {
  IMPORT_BATCH_ITEM_ACTIONS,
  IMPORT_BATCH_ITEM_TYPES,
  isValidIsoCalendarDate,
} from '@bianchi-finance/shared';
import type { FastifyInstance, FastifyReply, preHandlerHookHandler } from 'fastify';
import { z } from 'zod';
import type { DatabaseClient } from '../../db/client.js';
import type { DocumentExtractorPort } from './documentExtractorPort.js';
import type { FileStoragePort } from './fileStoragePort.js';
import {
  ImportBatchHttpError,
  cancelImportBatch,
  confirmImportBatch,
  createImportBatchForDocument,
  getImportBatchDetail,
  listImportBatches,
  updateImportBatchItem,
} from './importBatchService.js';

const uuidParamsSchema = z.object({
  id: z.string().uuid('Identificador inválido.'),
});

const itemParamsSchema = z.object({
  id: z.string().uuid('Identificador de lote inválido.'),
  itemId: z.string().uuid('Identificador de item inválido.'),
});

const optionalUuidNullable = z.string().uuid('Identificador inválido.').nullable().optional();

const createBatchBodySchema = z
  .object({
    defaultFinancialAccountId: optionalUuidNullable,
    defaultCreditCardId: optionalUuidNullable,
  })
  .optional()
  .default({});

const updateItemBodySchema = z
  .object({
    type: z
      .enum(IMPORT_BATCH_ITEM_TYPES, {
        errorMap: () => ({ message: 'Tipo de lançamento inválido. Escolha receita ou despesa.' }),
      })
      .optional(),
    description: z
      .string({ invalid_type_error: 'Informe uma descrição válida.' })
      .trim()
      .min(1, 'A descrição é obrigatória.')
      .max(200, 'A descrição pode ter no máximo 200 caracteres.')
      .optional(),
    amountCents: z
      .number({ invalid_type_error: 'Informe um valor numérico válido em centavos.' })
      .int('O valor deve ser um número inteiro em centavos.')
      .positive('O valor deve ser maior que zero.')
      .max(100_000_000_00, 'O valor excede o limite suportado.')
      .optional(),
    occurredOn: z
      .string({ invalid_type_error: 'Informe uma data válida no formato AAAA-MM-DD.' })
      .refine(isValidIsoCalendarDate, {
        message: 'Informe uma data válida no formato AAAA-MM-DD.',
      })
      .optional(),
    financialAccountId: optionalUuidNullable,
    creditCardId: optionalUuidNullable,
    categoryId: optionalUuidNullable,
    action: z
      .enum(IMPORT_BATCH_ITEM_ACTIONS, {
        errorMap: () => ({
          message: 'Ação inválida. Escolha Importar, Ignorar ou Vincular.',
        }),
      })
      .optional(),
    linkedTransactionId: optionalUuidNullable,
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Informe ao menos um campo para atualizar.',
  });

const confirmBatchBodySchema = z.object({
  idempotencyKey: z
    .string({ required_error: 'Chave de idempotência obrigatória.' })
    .trim()
    .min(8, 'A chave de idempotência deve ter pelo menos 8 caracteres.')
    .max(128, 'A chave de idempotência pode ter no máximo 128 caracteres.'),
});

export interface ImportBatchRoutesOptions {
  db: DatabaseClient['db'];
  fileStorage: FileStoragePort;
  documentExtractor: DocumentExtractorPort;
  requireAuth: preHandlerHookHandler;
  requireCsrf: preHandlerHookHandler;
}

function handleImportBatchError(reply: FastifyReply, error: unknown) {
  if (error instanceof ImportBatchHttpError) {
    return reply.status(error.statusCode).send({ error: error.message });
  }
  throw error;
}

export async function registerImportBatchRoutes(
  app: FastifyInstance,
  options: ImportBatchRoutesOptions,
): Promise<void> {
  const { db, fileStorage, documentExtractor, requireAuth, requireCsrf } = options;

  app.post(
    '/imported-documents/:id/import-batch',
    { preHandler: [requireAuth, requireCsrf] },
    async (request, reply) => {
      const parsedParams = uuidParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.status(400).send({
          error: parsedParams.error.issues[0]?.message ?? 'Identificador de documento inválido.',
        });
      }

      const parsedBody = createBatchBodySchema.safeParse(request.body ?? {});
      if (!parsedBody.success) {
        return reply.status(400).send({
          error: parsedBody.error.issues[0]?.message ?? 'Dados inválidos para criar o lote.',
        });
      }

      try {
        const detail = await createImportBatchForDocument({
          db,
          fileStorage,
          documentExtractor,
          actorUserId: request.authUser!.id,
          importedDocumentId: parsedParams.data.id,
          defaultFinancialAccountId: parsedBody.data.defaultFinancialAccountId ?? null,
          defaultCreditCardId: parsedBody.data.defaultCreditCardId ?? null,
        });
        return reply.status(201).send(detail);
      } catch (error) {
        return handleImportBatchError(reply, error);
      }
    },
  );

  app.get('/import-batches', { preHandler: [requireAuth] }, async (request, reply) => {
    const batches = await listImportBatches(db, request.authUser!.id);
    return reply.status(200).send({ batches });
  });

  app.get('/import-batches/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    const parsedParams = uuidParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({
        error: parsedParams.error.issues[0]?.message ?? 'Identificador de lote inválido.',
      });
    }

    try {
      const detail = await getImportBatchDetail(db, request.authUser!.id, parsedParams.data.id);
      return reply.status(200).send(detail);
    } catch (error) {
      return handleImportBatchError(reply, error);
    }
  });

  app.patch(
    '/import-batches/:id/items/:itemId',
    { preHandler: [requireAuth, requireCsrf] },
    async (request, reply) => {
      const parsedParams = itemParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.status(400).send({
          error: parsedParams.error.issues[0]?.message ?? 'Identificador inválido.',
        });
      }

      const parsedBody = updateItemBodySchema.safeParse(request.body);
      if (!parsedBody.success) {
        return reply.status(400).send({
          error: parsedBody.error.issues[0]?.message ?? 'Dados inválidos para o item do lote.',
        });
      }

      try {
        const item = await updateImportBatchItem(
          db,
          request.authUser!.id,
          parsedParams.data.id,
          parsedParams.data.itemId,
          parsedBody.data,
        );
        return reply.status(200).send({ item });
      } catch (error) {
        return handleImportBatchError(reply, error);
      }
    },
  );

  app.post(
    '/import-batches/:id/confirm',
    { preHandler: [requireAuth, requireCsrf] },
    async (request, reply) => {
      const parsedParams = uuidParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.status(400).send({
          error: parsedParams.error.issues[0]?.message ?? 'Identificador de lote inválido.',
        });
      }

      const parsedBody = confirmBatchBodySchema.safeParse(request.body);
      if (!parsedBody.success) {
        return reply.status(400).send({
          error: parsedBody.error.issues[0]?.message ?? 'Chave de idempotência inválida.',
        });
      }

      try {
        const result = await confirmImportBatch(
          db,
          request.authUser!.id,
          parsedParams.data.id,
          parsedBody.data.idempotencyKey,
        );
        return reply.status(200).send(result);
      } catch (error) {
        return handleImportBatchError(reply, error);
      }
    },
  );

  app.post(
    '/import-batches/:id/cancel',
    { preHandler: [requireAuth, requireCsrf] },
    async (request, reply) => {
      const parsedParams = uuidParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.status(400).send({
          error: parsedParams.error.issues[0]?.message ?? 'Identificador de lote inválido.',
        });
      }

      try {
        const batch = await cancelImportBatch({
          db,
          fileStorage,
          actorUserId: request.authUser!.id,
          batchId: parsedParams.data.id,
        });
        return reply.status(200).send({ batch });
      } catch (error) {
        return handleImportBatchError(reply, error);
      }
    },
  );
}
