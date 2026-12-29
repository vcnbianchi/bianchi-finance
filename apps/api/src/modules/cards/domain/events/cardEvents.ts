import type { DomainEvent } from '../../../../shared/domain/events/domainEvent.js';
import type { StatementCycleInfo } from '../value-objects/billingCycle.js';

export const CARD_CREATED_EVENT = 'cards.card_created' as const;

export interface CardCreatedPayload {
  cardId: string;
  ownerUserId: string;
  initialCycle: StatementCycleInfo;
}

export type CardCreatedEvent = DomainEvent<typeof CARD_CREATED_EVENT, CardCreatedPayload>;
