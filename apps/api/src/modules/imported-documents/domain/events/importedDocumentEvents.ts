import type { DomainEvent } from '../../../../shared/domain/events/domainEvent.js';

export const IMPORTED_DOCUMENT_DELETED_EVENT = 'imported-documents.deleted' as const;

export interface ImportedDocumentDeletedPayload {
  documentId: string;
  ownerUserId: string;
  deletedAt: Date;
}

export type ImportedDocumentDeletedEvent = DomainEvent<
  typeof IMPORTED_DOCUMENT_DELETED_EVENT,
  ImportedDocumentDeletedPayload
>;
