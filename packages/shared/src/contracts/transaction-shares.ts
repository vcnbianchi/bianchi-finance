import { z } from 'zod';
import {
  SPLIT_RULES,
  createPositiveCentsSchema,
  currencyCodeSchema,
  isoDateSchema,
  isoDateTimeSchema,
  optionalBpsSchema,
  optionalExpectedVersionSchema,
  safeIntCentsSchema,
  splitRuleSchema,
  uuidSchema,
  versionSchema,
} from '../common.js';

export const PARTICIPANT_ROLES = ['owner', 'editor', 'viewer'] as const;
export const participantRoleSchema = z.enum(PARTICIPANT_ROLES);
export type ParticipantRole = z.infer<typeof participantRoleSchema>;

export const INVITABLE_PARTICIPANT_ROLES = ['editor', 'viewer'] as const;
export const invitableParticipantRoleSchema = z.enum(INVITABLE_PARTICIPANT_ROLES, {
  error: 'Papel inválido. Escolha Editor ou Visualizador.',
});
export type InvitableParticipantRole = z.infer<typeof invitableParticipantRoleSchema>;

export const VISIBILITY_SCOPES = ['full', 'restricted'] as const;
export const visibilityScopeSchema = z.enum(VISIBILITY_SCOPES, {
  error: 'Escopo de visibilidade inválido.',
});
export type VisibilityScope = z.infer<typeof visibilityScopeSchema>;

export const INVITATION_STATUSES = ['accepted', 'pending', 'declined', 'pending_reconfirmation'] as const;
export const invitationStatusSchema = z.enum(INVITATION_STATUSES);
export type InvitationStatus = z.infer<typeof invitationStatusSchema>;

export const SHAREABLE_TRANSACTION_TYPES = ['income', 'expense'] as const;
export const shareableTransactionTypeSchema = z.enum(SHAREABLE_TRANSACTION_TYPES);
export type ShareableTransactionType = z.infer<typeof shareableTransactionTypeSchema>;

export const AUDIT_ACTIONS = [
  'transaction_shared',
  'share_accepted',
  'share_declined',
  'shared_updated',
  'share_reconfirmed',
  'participant_removed',
  'shared_cancelled',
  'refund_applied',
  'imported_transaction_created',
  'imported_transaction_updated',
] as const;
export const auditActionSchema = z.enum(AUDIT_ACTIONS);
export type AuditAction = z.infer<typeof auditActionSchema>;

const positiveShareCentsSchema = createPositiveCentsSchema({
  requiredError: 'Informe um valor inteiro positivo em centavos.',
  intMessage: 'O valor da cota deve ser um número inteiro em centavos.',
  positiveMessage: 'Cada cota deve ser maior que zero.',
});

const shareAllocationInputSchema = z.object({
  shareId: z.uuid('Identificador de cota inválido.'),
  shareAmountCents: positiveShareCentsSchema,
  sharePercentageBps: optionalBpsSchema,
});

export const shareTransactionBodySchema = z.object({
  splitRule: z.enum(SPLIT_RULES, {
    error: 'Regra de divisão inválida. Use igualitária, valor fixo ou percentual.',
  }),
  ownerShareAmountCents: positiveShareCentsSchema,
  ownerSharePercentageBps: optionalBpsSchema,
  participants: z
    .array(
      z.object({
        email: z.string().trim().max(254).pipe(z.email('Informe um e-mail válido para o participante.')),
        role: invitableParticipantRoleSchema,
        visibilityScope: visibilityScopeSchema.optional(),
        shareAmountCents: positiveShareCentsSchema,
        sharePercentageBps: optionalBpsSchema,
      }),
    )
    .min(1, 'Adicione pelo menos um participante para compartilhar a transação.')
    .max(20, 'Limite máximo de 20 participantes por transação.'),
});
export type ShareTransactionBodyInput = z.input<typeof shareTransactionBodySchema>;
export type ShareTransactionBodyDto = z.output<typeof shareTransactionBodySchema>;

export const updateSharedFieldsBodySchema = z
  .object({
    description: z
      .string({ error: 'Informe uma descrição válida.' })
      .trim()
      .min(1, 'A descrição é obrigatória.')
      .max(200, 'A descrição pode ter no máximo 200 caracteres.')
      .optional(),
    totalAmountCents: positiveShareCentsSchema.optional(),
    splitRule: splitRuleSchema.optional(),
    shares: z.array(shareAllocationInputSchema).min(1, 'Informe ao menos uma cota na divisão.').optional(),
    expectedVersion: optionalExpectedVersionSchema,
  })
  .refine(({ expectedVersion: _expectedVersion, ...fields }) => Object.keys(fields).length > 0, {
    message: 'Informe ao menos um campo compartilhado para atualizar.',
  });
export type UpdateSharedFieldsBodyInput = z.input<typeof updateSharedFieldsBodySchema>;
export type UpdateSharedFieldsBodyDto = z.output<typeof updateSharedFieldsBodySchema>;

export const removeParticipantBodySchema = z
  .object({
    splitRule: splitRuleSchema.optional(),
    shares: z.array(shareAllocationInputSchema).min(1, 'Informe as cotas dos participantes restantes.').optional(),
    expectedVersion: optionalExpectedVersionSchema,
  })
  .optional();
export type RemoveParticipantBodyInput = z.input<typeof removeParticipantBodySchema>;
export type RemoveParticipantBodyDto = z.output<typeof removeParticipantBodySchema>;

export const cancelSharedBodySchema = z
  .object({
    reason: z
      .string({ error: 'Informe um motivo válido.' })
      .trim()
      .max(500, 'O motivo do cancelamento pode ter no máximo 500 caracteres.')
      .nullable()
      .optional(),
    expectedVersion: optionalExpectedVersionSchema,
  })
  .optional();
export type CancelSharedBodyInput = z.input<typeof cancelSharedBodySchema>;
export type CancelSharedBodyDto = z.output<typeof cancelSharedBodySchema>;

export const reconfirmSharedBodySchema = z
  .object({
    expectedVersion: optionalExpectedVersionSchema,
  })
  .optional();
export type ReconfirmSharedBodyInput = z.input<typeof reconfirmSharedBodySchema>;
export type ReconfirmSharedBodyDto = z.output<typeof reconfirmSharedBodySchema>;

export const updateMyShareBodySchema = z
  .object({
    categoryId: z.uuid('Identificador de categoria inválido.').nullable().optional(),
    privateNotes: z
      .string({ error: 'Informe notas válidas.' })
      .max(1000, 'As notas privadas podem ter no máximo 1.000 caracteres.')
      .nullable()
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Informe categoria ou notas privadas para atualizar.',
  });
export type UpdateMyShareBodyInput = z.input<typeof updateMyShareBodySchema>;
export type UpdateMyShareBodyDto = z.output<typeof updateMyShareBodySchema>;

export interface AuditFieldDiffDto<T = string | number | null> {
  before: T;
  after: T;
}

function createAuditFieldDiffSchema<T extends z.ZodType>(valueSchema: T) {
  return z.object({
    before: valueSchema,
    after: valueSchema,
  });
}

const auditShareStatusSchema = z.union([invitationStatusSchema, z.literal('removed')]);

export const auditShareDiffSchema = z.object({
  shareId: uuidSchema,
  displayName: z.string(),
  role: participantRoleSchema,
  visibilityScope: z.enum(VISIBILITY_SCOPES),
  shareAmountCentsBefore: safeIntCentsSchema.nullable(),
  shareAmountCentsAfter: safeIntCentsSchema.nullable(),
  sharePercentageBpsBefore: z.number().int().nullable().optional(),
  sharePercentageBpsAfter: z.number().int().nullable().optional(),
  statusBefore: auditShareStatusSchema.nullable().optional(),
  statusAfter: auditShareStatusSchema.nullable().optional(),
});
export type AuditShareDiffDto = z.infer<typeof auditShareDiffSchema>;

export const sharedAuditChangesSchema = z.object({
  description: createAuditFieldDiffSchema(z.string()).optional(),
  occurredOn: createAuditFieldDiffSchema(z.string()).optional(),
  totalAmountCents: createAuditFieldDiffSchema(safeIntCentsSchema).optional(),
  splitRule: createAuditFieldDiffSchema(z.enum(SPLIT_RULES)).optional(),
  shares: z.array(auditShareDiffSchema).optional(),
  removedParticipant: z
    .object({
      shareId: uuidSchema,
      displayName: z.string(),
      shareAmountCentsBefore: safeIntCentsSchema,
    })
    .optional(),
  cancelled: z
    .object({
      before: z.boolean(),
      after: z.boolean(),
      reason: z.string().nullable().optional(),
    })
    .optional(),
  ownerPrivate: z
    .object({
      categoryId: createAuditFieldDiffSchema(uuidSchema.nullable()).optional(),
      financialAccountId: createAuditFieldDiffSchema(uuidSchema.nullable()).optional(),
      statementId: createAuditFieldDiffSchema(uuidSchema.nullable()).optional(),
      importedDocumentId: createAuditFieldDiffSchema(uuidSchema.nullable()).optional(),
      privateNotesChanged: z.boolean().optional(),
    })
    .optional(),
});
export type SharedAuditChangesDto = z.infer<typeof sharedAuditChangesSchema>;

export const sharedAuditEntrySchema = z.object({
  id: uuidSchema,
  action: auditActionSchema,
  actorDisplayName: z.string(),
  changes: sharedAuditChangesSchema,
  createdAt: isoDateTimeSchema,
});
export type SharedAuditEntryDto = z.infer<typeof sharedAuditEntrySchema>;

export const sharedAuditEntryListResponseSchema = z.object({
  entries: z.array(sharedAuditEntrySchema),
});
export type SharedAuditEntryListResponse = z.infer<typeof sharedAuditEntryListResponseSchema>;

export const myShareSchema = z.object({
  id: uuidSchema,
  shareAmountCents: safeIntCentsSchema,
  confirmedShareAmountCents: safeIntCentsSchema.nullable(),
  refundedShareAmountCents: safeIntCentsSchema.optional(),
  netShareAmountCents: safeIntCentsSchema.optional(),
  sharePercentageBps: z.number().int().nullable().optional(),
  invitationStatus: invitationStatusSchema,
  needsReconfirmation: z.boolean(),
  categoryId: uuidSchema.nullable(),
  privateNotes: z.string().nullable(),
});
export type MyShareDto = z.infer<typeof myShareSchema>;

export const restrictedMyShareSchema = myShareSchema.omit({ sharePercentageBps: true }).strict();

export const sharedParticipantSummarySchema = z.object({
  shareId: uuidSchema,
  /**
   * Anti-enumeration: for pending/declined invites visible to the Owner, shows invitedEmail;
   * for accepted participants, shows participant name. Never reveals whether an unaccepted e-mail has an account.
   */
  displayName: z.string(),
  invitedEmail: z.string().optional(),
  role: participantRoleSchema,
  visibilityScope: z.enum(VISIBILITY_SCOPES),
  invitationStatus: invitationStatusSchema,
  shareAmountCents: safeIntCentsSchema,
  confirmedShareAmountCents: safeIntCentsSchema.nullable(),
  refundedShareAmountCents: safeIntCentsSchema.optional(),
  sharePercentageBps: z.number().int().nullable(),
});
export type SharedParticipantSummaryDto = z.infer<typeof sharedParticipantSummarySchema>;

export const sharedTransactionOwnerPrivateSchema = z.object({
  financialAccountId: uuidSchema.nullable(),
  creditCardId: uuidSchema.nullable(),
  statementId: uuidSchema.nullable(),
  importedDocumentId: uuidSchema.nullable(),
  categoryId: uuidSchema.nullable(),
  privateNotes: z.string().nullable(),
});
export type SharedTransactionOwnerPrivateDto = z.infer<typeof sharedTransactionOwnerPrivateSchema>;

const sharedBySchema = z.object({
  id: uuidSchema.nullable(),
  name: z.string(),
});

const sharedTransactionBaseSchema = z.object({
  id: uuidSchema,
  type: shareableTransactionTypeSchema,
  description: z.string(),
  occurredOn: isoDateSchema,
  currencyCode: currencyCodeSchema,
  sharedBy: sharedBySchema,
  cancelledAt: isoDateTimeSchema.nullable(),
  cancellationReason: z.string().nullable(),
  version: versionSchema,
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});

export const sharedTransactionOwnerViewSchema = sharedTransactionBaseSchema.extend({
  totalAmountCents: safeIntCentsSchema,
  splitRule: z.enum(SPLIT_RULES),
  viewerRole: z.literal('owner'),
  visibilityScope: z.literal('full'),
  myShare: myShareSchema,
  ownerPrivate: sharedTransactionOwnerPrivateSchema,
  participants: z.array(sharedParticipantSummarySchema),
});
export type SharedTransactionOwnerViewDto = z.infer<typeof sharedTransactionOwnerViewSchema>;

/** Strict object enforces SEC-04 in DEV/test: rejects accidental leaks such as `ownerPrivate`. */
export const sharedTransactionFullParticipantViewSchema = sharedTransactionBaseSchema
  .extend({
    totalAmountCents: safeIntCentsSchema,
    splitRule: z.enum(SPLIT_RULES),
    viewerRole: z.enum(INVITABLE_PARTICIPANT_ROLES),
    visibilityScope: z.literal('full'),
    myShare: myShareSchema,
    participants: z.array(sharedParticipantSummarySchema),
  })
  .strict();
export type SharedTransactionFullParticipantViewDto = z.infer<typeof sharedTransactionFullParticipantViewSchema>;

/** Strict object enforces SEC-04 in DEV/test: rejects accidental leaks such as `totalAmountCents`, `participants`, or `ownerPrivate`. */
export const sharedTransactionRestrictedViewerSchema = sharedTransactionBaseSchema
  .extend({
    viewerRole: z.literal('viewer'),
    visibilityScope: z.literal('restricted'),
    myShare: restrictedMyShareSchema,
  })
  .strict();
export type SharedTransactionRestrictedViewerDto = z.infer<typeof sharedTransactionRestrictedViewerSchema>;

export const sharedTransactionViewSchema = z.union([
  sharedTransactionOwnerViewSchema,
  sharedTransactionFullParticipantViewSchema,
  sharedTransactionRestrictedViewerSchema,
]);
export type SharedTransactionViewDto = z.infer<typeof sharedTransactionViewSchema>;

export const sharedTransactionResponseSchema = z.object({
  transaction: sharedTransactionViewSchema,
});
export type SharedTransactionResponse = z.infer<typeof sharedTransactionResponseSchema>;

export const sharedTransactionListResponseSchema = z.object({
  transactions: z.array(sharedTransactionViewSchema),
});
export type SharedTransactionListResponse = z.infer<typeof sharedTransactionListResponseSchema>;

const shareInvitationBaseSchema = z.object({
  shareId: uuidSchema,
  transactionId: uuidSchema,
  type: shareableTransactionTypeSchema,
  description: z.string(),
  occurredOn: isoDateSchema,
  currencyCode: currencyCodeSchema,
  sharedBy: sharedBySchema,
  invitationStatus: z.literal('pending'),
  myShareAmountCents: safeIntCentsSchema,
  createdAt: isoDateTimeSchema,
});

export const shareInvitationFullSchema = shareInvitationBaseSchema.extend({
  role: z.enum(INVITABLE_PARTICIPANT_ROLES),
  visibilityScope: z.literal('full'),
  totalAmountCents: safeIntCentsSchema,
  splitRule: z.enum(SPLIT_RULES),
  participants: z.array(sharedParticipantSummarySchema),
});
export type ShareInvitationFullDto = z.infer<typeof shareInvitationFullSchema>;

/** Strict object enforces SEC-04 in DEV/test: rejects accidental leaks such as `totalAmountCents` or `participants`. */
export const shareInvitationRestrictedSchema = shareInvitationBaseSchema
  .extend({
    role: z.literal('viewer'),
    visibilityScope: z.literal('restricted'),
  })
  .strict();
export type ShareInvitationRestrictedDto = z.infer<typeof shareInvitationRestrictedSchema>;

export const shareInvitationSchema = z.discriminatedUnion('visibilityScope', [
  shareInvitationFullSchema,
  shareInvitationRestrictedSchema,
]);
export type ShareInvitationDto = z.infer<typeof shareInvitationSchema>;

export const shareInvitationListResponseSchema = z.object({
  invitations: z.array(shareInvitationSchema),
});
export type ShareInvitationListResponse = z.infer<typeof shareInvitationListResponseSchema>;

export const acceptShareInvitationResponseSchema = z.object({
  status: z.literal('accepted'),
  transaction: sharedTransactionViewSchema,
});
export type AcceptShareInvitationResponse = z.infer<typeof acceptShareInvitationResponseSchema>;

export const declineShareInvitationResponseSchema = z.object({
  status: z.literal('declined'),
  shareId: uuidSchema,
});
export type DeclineShareInvitationResponse = z.infer<typeof declineShareInvitationResponseSchema>;

export const respondShareInvitationResponseSchema = z.discriminatedUnion('status', [
  acceptShareInvitationResponseSchema,
  declineShareInvitationResponseSchema,
]);
export type RespondShareInvitationResponse = z.infer<typeof respondShareInvitationResponseSchema>;
