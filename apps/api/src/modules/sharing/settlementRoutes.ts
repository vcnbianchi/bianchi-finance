import { SETTLEMENT_DIRECTIONS, isValidIsoCalendarDate } from '@bianchi-finance/shared';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import {
  createSettlement,
  listSharedBalancesAndSettlements,
  updateMySettlementAccount,
} from './settlementService.js';
import type { SharingRoutesOptions } from './sharingRoutes.js';
import { SharingHttpError } from './sharingService.js';

const settlementIdParamsSchema = z.object({
  id: z.string().uuid('Identificador de acerto inválido.'),
});

const createSettlementBodySchema = z.object({
  direction: z.enum(SETTLEMENT_DIRECTIONS, {
    errorMap: () => ({ message: 'Informe se você está pagando ou recebendo o acerto.' }),
  }),
  counterpartyUserId: z.string().uuid('Participante inválido.'),
  amountCents: z
    .number({ invalid_type_error: 'Informe um valor inteiro positivo em centavos.' })
    .int('O valor do acerto deve ser um número inteiro em centavos.')
    .safe('Valor fora do limite suportado.')
    .positive('O valor do acerto deve ser maior que zero.'),
  settledOn: z
    .string({ required_error: 'Informe a data do acerto.' })
    .refine(isValidIsoCalendarDate, {
      message: 'Data do acerto inválida. Use o formato AAAA-MM-DD.',
    }),
  financialAccountId: z.string().uuid('Conta financeira inválida.').nullable().optional(),
  transactionId: z.string().uuid('Transação inválida.').nullable().optional(),
  notes: z
    .string({ invalid_type_error: 'Informe observações válidas.' })
    .max(500, 'As observações podem ter no máximo 500 caracteres.')
    .nullable()
    .optional(),
});

const updateSettlementAccountBodySchema = z.object({
  financialAccountId: z.string().uuid('Conta financeira inválida.').nullable(),
});

function handleSettlementError(reply: FastifyReply, error: unknown) {
  if (error instanceof SharingHttpError) {
    return reply.status(error.statusCode).send({ error: error.message });
  }
  throw error;
}

export async function registerSettlementRoutes(
  app: FastifyInstance,
  options: SharingRoutesOptions,
): Promise<void> {
  const { db, requireAuth, requireCsrf } = options;

  app.get('/shared-balances', { preHandler: [requireAuth] }, async (request, reply) => {
    const data = await listSharedBalancesAndSettlements(db, request.authUser!.id);
    return reply.status(200).send(data);
  });

  app.post(
    '/settlements',
    { preHandler: [requireAuth, requireCsrf] },
    async (request, reply) => {
      const parsedBody = createSettlementBodySchema.safeParse(request.body);
      if (!parsedBody.success) {
        return reply.status(400).send({
          error: parsedBody.error.issues[0]?.message ?? 'Dados de acerto inválidos.',
        });
      }

      try {
        const result = await createSettlement(db, request.authUser!.id, parsedBody.data);
        return reply.status(201).send(result);
      } catch (error) {
        return handleSettlementError(reply, error);
      }
    },
  );

  app.patch(
    '/settlements/:id/my-account',
    { preHandler: [requireAuth, requireCsrf] },
    async (request, reply) => {
      const parsedParams = settlementIdParamsSchema.safeParse(request.params);
      if (!parsedParams.success) {
        return reply.status(400).send({
          error: parsedParams.error.issues[0]?.message ?? 'Identificador de acerto inválido.',
        });
      }

      const parsedBody = updateSettlementAccountBodySchema.safeParse(request.body);
      if (!parsedBody.success) {
        return reply.status(400).send({
          error: parsedBody.error.issues[0]?.message ?? 'Conta financeira inválida.',
        });
      }

      try {
        const settlement = await updateMySettlementAccount(
          db,
          request.authUser!.id,
          parsedParams.data.id,
          parsedBody.data.financialAccountId,
        );
        return reply.status(200).send({ settlement });
      } catch (error) {
        return handleSettlementError(reply, error);
      }
    },
  );
}
