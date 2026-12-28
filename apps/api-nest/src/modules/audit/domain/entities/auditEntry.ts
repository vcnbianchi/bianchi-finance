import type { AuditAction } from '@bianchi-finance/shared';
import { ValidationError } from '../../../../shared/domain/errors/domainError.js';

export type AuditEntityType = 'transaction' | 'import_batch';

export interface StoredAuditShareDiff {
  shareId: string;
  participantUserId: string | null;
  displayName: string;
  invitedEmail?: string;
  role: 'owner' | 'editor' | 'viewer';
  visibilityScope: 'full' | 'restricted';
  shareAmountCentsBefore: number | null;
  shareAmountCentsAfter: number | null;
  sharePercentageBpsBefore?: number | null;
  sharePercentageBpsAfter?: number | null;
  statusBefore?: 'accepted' | 'pending' | 'declined' | 'pending_reconfirmation' | 'removed' | null;
  statusAfter?: 'accepted' | 'pending' | 'declined' | 'pending_reconfirmation' | 'removed' | null;
}

export interface StoredAuditChanges {
  description?: { before: string; after: string };
  occurredOn?: { before: string; after: string };
  totalAmountCents?: { before: number; after: number };
  splitRule?: {
    before: 'equal' | 'fixed_amount' | 'percentage';
    after: 'equal' | 'fixed_amount' | 'percentage';
  };
  shares?: StoredAuditShareDiff[];
  removedParticipant?: {
    shareId: string;
    participantUserId: string | null;
    displayName: string;
    shareAmountCentsBefore: number;
  };
  cancelled?: {
    before: boolean;
    after: boolean;
    reason?: string | null;
  };
  ownerPrivate?: {
    categoryId?: { before: string | null; after: string | null };
    financialAccountId?: { before: string | null; after: string | null };
    statementId?: { before: string | null; after: string | null };
    importedDocumentId?: { before: string | null; after: string | null };
    privateNotesChanged?: boolean;
  };
}

export interface AuditEntryProps {
  id?: string;
  entityType: AuditEntityType;
  entityId: string;
  transactionId: string | null;
  actorUserId: string | null;
  action: AuditAction;
  changes: StoredAuditChanges;
  createdAt?: Date;
}

export class AuditEntry {
  public readonly id?: string;
  public readonly entityType: AuditEntityType;
  public readonly entityId: string;
  public readonly transactionId: string | null;
  public readonly actorUserId: string | null;
  public readonly action: AuditAction;
  public readonly changes: StoredAuditChanges;
  public readonly createdAt?: Date;

  private constructor(props: AuditEntryProps) {
    this.id = props.id;
    this.entityType = props.entityType;
    this.entityId = props.entityId;
    this.transactionId = props.transactionId;
    this.actorUserId = props.actorUserId;
    this.action = props.action;
    this.changes = props.changes;
    this.createdAt = props.createdAt;
  }

  public static create(input: {
    entityType: AuditEntityType;
    entityId: string;
    transactionId?: string | null;
    actorUserId: string;
    action: AuditAction;
    changes: StoredAuditChanges;
  }): AuditEntry {
    if (!input.entityId.trim()) {
      throw new ValidationError('Identificador da entidade auditada é obrigatório.', 'INVALID_AUDIT_ENTRY');
    }
    if (!input.actorUserId.trim()) {
      throw new ValidationError('Identificador do ator da auditoria é obrigatório.', 'INVALID_AUDIT_ENTRY');
    }

    return new AuditEntry({
      entityType: input.entityType,
      entityId: input.entityId,
      transactionId: input.transactionId ?? null,
      actorUserId: input.actorUserId,
      action: input.action,
      changes: input.changes,
    });
  }

  public static reconstitute(props: Required<AuditEntryProps>): AuditEntry {
    return new AuditEntry(props);
  }
}
