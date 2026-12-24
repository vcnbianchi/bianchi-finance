import {
  INVITABLE_PARTICIPANT_ROLES,
  SPLIT_RULES,
  VISIBILITY_SCOPES,
} from '@bianchi-finance/shared';
import type { FastifyInstance, FastifyReply, preHandlerHookHandler } from 'fastify';
import { z } from 'zod';
import type { DatabaseClient } from '../../db/client.js';
import { registerSettlementRoutes } from './settlementRoutes.js';
import {
  SharingHttpError,
  cancelSharedTransaction,
  getSharedTransactionById,
  listPendingShareInvitations,
  listSharedTransactionAuditEntries,
  listSharedTransactions,
  reconfirmSharedTransaction,
  removeSharedParticipant,
  respondToShareInvitation,
  shareTransaction,
  updateMyShareMetadata,
  updateSharedTransactionFields,
} from './sharingService.js';

const uuidParamsSchema = z.object({
  id: z.string().uuid('Identificador inválido.'),
});

const shareIdParamsSchema = z.object({
  shareId: z.string().uuid('Identificador de convite inválido.'),
});

const removeParticipantParamsSchema = z.object({
  id: z.string().uuid('Identificador de transação inválido.'),
  shareId: z.string().uuid('Identificador de participante inválido.'),
});

const positiveCentsSchema = z
  .number({ invalid_type_error: 'Informe um valor inteiro positivo em centavos.' })
  .int('O valor da cota deve ser um número inteiro em centavos.')
  .safe('Valor fora do limite suportado.')
  .positive('Cada cota deve ser maior que zero.');

const optionalBpsSchema = z
  .number({ invalid_type_error: 'Informe um percentual válido.' })
  .int('Percentual inválido.')
  .min(1, 'Percentual mínimo é 0,01%.')
  .max(9999, 'Percentual máximo é 99,99%.')
  .nullable()
  .optional();

const shareTransactionBodySchema = z.object({
  splitRule: z.enum(SPLIT_RULES, {
    errorMap: () => ({
      message: 'Regra de divisão inválida. Use igualitária, valor fixo ou percentual.',
    }),
  }),
  ownerShareAmountCents: positiveCentsSchema,
  ownerSharePercentageBps: optionalBpsSchema,
  participants: z
    .array(
      z.object({
        email: z.string().trim().email('Informe um e-mail válido para o participante.').max(254),
        role: z.enum(INVITABLE_PARTICIPANT_ROLES, {
          errorMap: () => ({ message: 'Papel inválido. Escolha Editor ou Visualizador.' }),
        }),
        visibilityScope: z
          .enum(VISIBILITY_SCOPES, {
            errorMap: () => ({ message: 'Escopo de visibilidade inválido.' }),
          })
          .optional(),
        shareAmountCents: positiveCentsSchema,
        sharePercentageBps: optionalBpsSchema,
      }),
    )
    .min(1, 'Adicione pelo menos um participante para compartilhar a transação.')
    .max(20, 'Limite máximo de 20 participantes por transação.'),
});

const updateSharedFieldsBodySchema = z
  .object({
    description: z
      .string({ invalid_type_error: 'Informe uma descrição válida.' })
      .trim()
      .min(1, 'A descrição é obrigatória.')
      .max(200, 'A descrição pode ter no máximo 200 caracteres.')
      .optional(),
    totalAmountCents: positiveCentsSchema.optional(),
    splitRule: z
      .enum(SPLIT_RULES, {
        errorMap: () => ({ message: 'Regra de divisão inválida.' }),
      })
      .optional(),
    shares: z
      .array(
        z.object({
          shareId: z.string().uuid('Identificador de cota inválido.'),
          shareAmountCents: positiveCentsSchema,
          sharePercentageBps: optionalBpsSchema,
        }),
      )
      .min(1, 'Informe ao menos uma cota na divisão.')
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Informe ao menos um campo compartilhado para atualizar.',
  });

const removeParticipantBodySchema = z
  .object({
    splitRule: z
      .enum(SPLIT_RULES, {
        errorMap: () => ({ message: 'Regra de divisão inválida.' }),
      })
      .optional(),
    shares: z
      .array(
        z.object({
          shareId: z.string().uuid('Identificador de cota inválido.'),
          shareAmountCents: positiveCentsSchema,
          sharePercentageBps: optionalBpsSchema,
        }),
      )
      .min(1, 'Informe as cotas dos participantes restantes.')
      .optional(),
  })
  .optional();

const cancelSharedBodySchema = z
  .object({
    reason: z
      .string({ invalid_type_error: 'Informe um motivo válido.' })
      .trim()
      .max(500, 'O motivo do cancelamento pode ter no máximo 500 caracteres.')
      .nullable()
      .optional(),
  })
  .optional();

const updateMyShareBodySchema = z
  .object({
    categoryId: z.string().uuid('Identificador de categoria inválido.').nullable().optional(),
    privateNotes: z
      .string({ invalid_type_error: 'Informe notas válidas.' })
      .max(1000, 'As notas privadas podem ter no máximo 1.000 caracteres.')
      .nullable()
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Informe categoria ou notas privadas para atualizar.',
  });

export interface SharingRoutesOptions {
  db: DatabaseClient['db'];
  requireAuth: preHandlerHookHandler;
  requireCsrf: preHandlerHookHandler;
}

function handleSharingError(reply: FastifyReply, error: unknown) {
  if (error instanceof SharingHttpError) {
    return reply.status(error.statusCode).send({ error: error.message });
  }
  throw error;
}

export async function registerSharingRoutes(
  app: FastifyInstance,
  options: SharingRoutesOptions,
): Promise<void> {
  const { db, requireAuth, requireCsrf } = options;

  app.post(
    '/transactions/:id/share',
    { preHandler: [requireAuth, requireCsrf] },
    async (request, reply) => {
      const parsedParams = uuidParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.status(400).send({
          error: parsedParams.error.issues[0]?.message ?? 'Identificador de transação inválido.',
        });
      }

      const parsedBody = shareTransactionBodySchema.safeParse(request.body);
      if (!parsedBody.success) {
        return reply.status(400).send({
          error: parsedBody.error.issues[0]?.message ?? 'Dados de compartilhamento inválidos.',
        });
      }

      try {
        const transaction = await shareTransaction(
          db,
          request.authUser!.id,
          parsedParams.data.id,
          parsedBody.data,
        );
        return reply.status(201).send({ transaction });
      } catch (error) {
        return handleSharingError(reply, error);
      }
    },
  );

  app.get('/share-invitations', { preHandler: [requireAuth] }, async (request, reply) => {
    const invitations = await listPendingShareInvitations(db, request.authUser!.id);
    return reply.status(200).send({ invitations });
  });

  app.post(
    '/share-invitations/:shareId/accept',
    { preHandler: [requireAuth, requireCsrf] },
    async (request, reply) => {
      const parsedParams = shareIdParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.status(400).send({
          error: parsedParams.error.issues[0]?.message ?? 'Identificador de convite inválido.',
        });
      }

      try {
        const result = await respondToShareInvitation(
          db,
          request.authUser!.id,
          parsedParams.data.shareId,
          'accept',
        );
        return reply.status(200).send(result);
      } catch (error) {
        return handleSharingError(reply, error);
      }
    },
  );

  app.post(
    '/share-invitations/:shareId/decline',
    { preHandler: [requireAuth, requireCsrf] },
    async (request, reply) => {
      const parsedParams = shareIdParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.status(400).send({
          error: parsedParams.error.issues[0]?.message ?? 'Identificador de convite inválido.',
        });
      }

      try {
        const result = await respondToShareInvitation(
          db,
          request.authUser!.id,
          parsedParams.data.shareId,
          'decline',
        );
        return reply.status(200).send(result);
      } catch (error) {
        return handleSharingError(reply, error);
      }
    },
  );

  app.get('/shared-transactions', { preHandler: [requireAuth] }, async (request, reply) => {
    const transactions = await listSharedTransactions(db, request.authUser!.id);
    return reply.status(200).send({ transactions });
  });

  app.get('/shared-transactions/:id', { preHandler: [requireAuth] }, async (request, reply) => {
    const parsedParams = uuidParamsSchema.safeParse(request.params);
    if (!parsedParams.success) {
      return reply.status(400).send({
        error: parsedParams.error.issues[0]?.message ?? 'Identificador de transação inválido.',
      });
    }

    try {
      const transaction = await getSharedTransactionById(
        db,
        request.authUser!.id,
        parsedParams.data.id,
      );
      return reply.status(200).send({ transaction });
    } catch (error) {
      return handleSharingError(reply, error);
    }
  });

  app.get(
    '/shared-transactions/:id/audit',
    { preHandler: [requireAuth] },
    async (request, reply) => {
      const parsedParams = uuidParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.status(400).send({
          error: parsedParams.error.issues[0]?.message ?? 'Identificador de transação inválido.',
        });
      }

      try {
        const entries = await listSharedTransactionAuditEntries(
          db,
          request.authUser!.id,
          parsedParams.data.id,
        );
        return reply.status(200).send({ entries });
      } catch (error) {
        return handleSharingError(reply, error);
      }
    },
  );

  app.patch(
    '/shared-transactions/:id',
    { preHandler: [requireAuth, requireCsrf] },
    async (request, reply) => {
      const parsedParams = uuidParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.status(400).send({
          error: parsedParams.error.issues[0]?.message ?? 'Identificador de transação inválido.',
        });
      }

      const parsedBody = updateSharedFieldsBodySchema.safeParse(request.body);
      if (!parsedBody.success) {
        return reply.status(400).send({
          error:
            parsedBody.error.issues[0]?.message ??
            'Dados inválidos para atualizar transação compartilhada.',
        });
      }

      try {
        const transaction = await updateSharedTransactionFields(
          db,
          request.authUser!.id,
          parsedParams.data.id,
          parsedBody.data,
        );
        return reply.status(200).send({ transaction });
      } catch (error) {
        return handleSharingError(reply, error);
      }
    },
  );

  app.post(
    '/shared-transactions/:id/reconfirm',
    { preHandler: [requireAuth, requireCsrf] },
    async (request, reply) => {
      const parsedParams = uuidParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.status(400).send({
          error: parsedParams.error.issues[0]?.message ?? 'Identificador de transação inválido.',
        });
      }

      try {
        const transaction = await reconfirmSharedTransaction(
          db,
          request.authUser!.id,
          parsedParams.data.id,
        );
        return reply.status(200).send({ transaction });
      } catch (error) {
        return handleSharingError(reply, error);
      }
    },
  );

  app.delete(
    '/shared-transactions/:id/participants/:shareId',
    { preHandler: [requireAuth, requireCsrf] },
    async (request, reply) => {
      const parsedParams = removeParticipantParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.status(400).send({
          error: parsedParams.error.issues[0]?.message ?? 'Identificadores inválidos.',
        });
      }

      const parsedBody = removeParticipantBodySchema.safeParse(request.body);
      if (!parsedBody.success) {
        return reply.status(400).send({
          error:
            parsedBody.error.issues[0]?.message ??
            'Dados inválidos para recalcular divisão após remoção.',
        });
      }

      try {
        const transaction = await removeSharedParticipant(
          db,
          request.authUser!.id,
          parsedParams.data.id,
          parsedParams.data.shareId,
          parsedBody.data,
        );
        return reply.status(200).send({ transaction });
      } catch (error) {
        return handleSharingError(reply, error);
      }
    },
  );

  app.post(
    '/shared-transactions/:id/cancel',
    { preHandler: [requireAuth, requireCsrf] },
    async (request, reply) => {
      const parsedParams = uuidParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.status(400).send({
          error: parsedParams.error.issues[0]?.message ?? 'Identificador de transação inválido.',
        });
      }

      const parsedBody = cancelSharedBodySchema.safeParse(request.body);
      if (!parsedBody.success) {
        return reply.status(400).send({
          error:
            parsedBody.error.issues[0]?.message ??
            'Dados inválidos para cancelamento da transação compartilhada.',
        });
      }

      try {
        const transaction = await cancelSharedTransaction(
          db,
          request.authUser!.id,
          parsedParams.data.id,
          parsedBody.data?.reason ?? null,
        );
        return reply.status(200).send({ transaction });
      } catch (error) {
        return handleSharingError(reply, error);
      }
    },
  );

  app.patch(
    '/shared-transactions/:id/my-share',
    { preHandler: [requireAuth, requireCsrf] },
    async (request, reply) => {
      const parsedParams = uuidParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.status(400).send({
          error: parsedParams.error.issues[0]?.message ?? 'Identificador de transação inválido.',
        });
      }

      const parsedBody = updateMyShareBodySchema.safeParse(request.body);
      if (!parsedBody.success) {
        return reply.status(400).send({
          error: parsedBody.error.issues[0]?.message ?? 'Dados inválidos para sua participação.',
        });
      }

      try {
        const transaction = await updateMyShareMetadata(
          db,
          request.authUser!.id,
          parsedParams.data.id,
          parsedBody.data,
        );
        return reply.status(200).send({ transaction });
      } catch (error) {
        return handleSharingError(reply, error);
      }
    },
  );

  await registerSettlementRoutes(app, options);
}
