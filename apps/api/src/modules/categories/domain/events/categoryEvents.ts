import type { DomainEvent } from '../../../../shared/domain/events/domainEvent.js';

export const CATEGORY_DELETED_EVENT = 'categories.category_deleted' as const;

export interface CategoryDeletedPayload {
  ownerUserId: string;
  deletedCategoryId: string;
  replacementCategoryId: string | null;
}

export type CategoryDeletedEvent = DomainEvent<
  typeof CATEGORY_DELETED_EVENT,
  CategoryDeletedPayload
>;
