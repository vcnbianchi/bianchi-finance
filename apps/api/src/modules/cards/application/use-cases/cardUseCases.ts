import { DEFAULT_TIMEZONE, type CardBrand, type CreditCardDto } from '@bianchi-finance/shared';
import type { Clock } from '../../../../shared/application/ports/clock.js';
import type { UnitOfWork } from '../../../../shared/application/ports/unitOfWork.js';
import { NotFoundError } from '../../../../shared/domain/errors/domainError.js';
import type { DomainEventBus } from '../../../../shared/domain/events/domainEvent.js';
import { CreditCard } from '../../domain/entities/creditCard.js';
import { CARD_CREATED_EVENT, type CardCreatedEvent } from '../../domain/events/cardEvents.js';
import type { CardRepository } from '../../domain/repositories/cardRepository.js';
import type { CardPort, CardSummary } from '../ports/cardPort.js';

function toCardDto(card: CreditCard): CreditCardDto {
  return {
    id: card.id,
    name: card.name,
    brand: card.brand,
    closingDay: card.closingDay,
    dueDay: card.dueDay,
    currencyCode: card.currencyCode,
    archivedAt: card.archivedAt ? card.archivedAt.toISOString() : null,
    createdAt: card.createdAt.toISOString(),
    updatedAt: card.updatedAt.toISOString(),
  };
}

function toCardSummary(card: CreditCard): CardSummary {
  return {
    id: card.id,
    ownerUserId: card.ownerUserId,
    name: card.name,
    brand: card.brand,
    closingDay: card.closingDay,
    dueDay: card.dueDay,
    billingCycle: card.billingCycle,
    currencyCode: card.currencyCode,
    archivedAt: card.archivedAt,
  };
}

export class CardQueryService implements CardPort {
  constructor(private readonly cardRepository: CardRepository) {}

  public async assertOwned(cardId: string, ownerUserId: string): Promise<CardSummary> {
    const card = await this.cardRepository.findByIdAndOwner(cardId, ownerUserId);
    if (!card) {
      throw new NotFoundError('Cartão de crédito não encontrado.', 'CREDIT_CARD_NOT_FOUND');
    }
    return toCardSummary(card);
  }

  public async findAllByOwner(ownerUserId: string): Promise<CardSummary[]> {
    const cards = await this.cardRepository.findAllByOwner(ownerUserId);
    return cards.map(toCardSummary);
  }
}

export class ListCardsUseCase {
  constructor(private readonly cardRepository: CardRepository) {}

  public async execute(ownerUserId: string): Promise<CreditCardDto[]> {
    const cards = await this.cardRepository.findAllByOwner(ownerUserId);
    return cards.map(toCardDto);
  }
}

export interface CreateCardInput {
  ownerUserId: string;
  name: string;
  brand: CardBrand;
  closingDay: number;
  dueDay: number;
  currencyCode?: string;
  referenceTimeZone?: string;
}

export class CreateCardUseCase {
  constructor(
    private readonly cardRepository: CardRepository,
    private readonly unitOfWork: UnitOfWork,
    private readonly eventBus: DomainEventBus,
    private readonly clock: Clock,
  ) {}

  public async execute(input: CreateCardInput): Promise<CreditCardDto> {
    const now = this.clock.now();
    const todayIso = this.clock.todayIsoDate(input.referenceTimeZone ?? DEFAULT_TIMEZONE);
    const card = CreditCard.create({
      ownerUserId: input.ownerUserId,
      name: input.name,
      brand: input.brand,
      closingDay: input.closingDay,
      dueDay: input.dueDay,
      currencyCode: input.currencyCode,
      now,
    });

    const initialCycle = card.billingCycle.resolveCycleForDate(todayIso);

    const created = await this.unitOfWork.runInTransaction(async () => {
      const persisted = await this.cardRepository.create(card);
      const event: CardCreatedEvent = {
        name: CARD_CREATED_EVENT,
        occurredAt: now,
        payload: {
          cardId: persisted.id,
          ownerUserId: input.ownerUserId,
          initialCycle,
        },
      };
      await this.eventBus.publish(event);
      return persisted;
    });

    return toCardDto(created);
  }
}

export interface UpdateCardInput {
  ownerUserId: string;
  cardId: string;
  name?: string;
  brand?: CardBrand;
  closingDay?: number;
  dueDay?: number;
}

export class UpdateCardUseCase {
  constructor(
    private readonly cardRepository: CardRepository,
    private readonly clock: Clock,
  ) {}

  public async execute(input: UpdateCardInput): Promise<CreditCardDto> {
    const existing = await this.cardRepository.findByIdAndOwner(input.cardId, input.ownerUserId);
    if (!existing) {
      throw new NotFoundError('Cartão de crédito não encontrado.', 'CREDIT_CARD_NOT_FOUND');
    }

    const saved = await this.cardRepository.save(existing.update(input, this.clock.now()));
    return toCardDto(saved);
  }
}

export class ArchiveCardUseCase {
  constructor(
    private readonly cardRepository: CardRepository,
    private readonly clock: Clock,
  ) {}

  public async execute(ownerUserId: string, cardId: string): Promise<CreditCardDto> {
    const existing = await this.cardRepository.findByIdAndOwner(cardId, ownerUserId);
    if (!existing) {
      throw new NotFoundError('Cartão de crédito não encontrado.', 'CREDIT_CARD_NOT_FOUND');
    }

    const saved = await this.cardRepository.save(existing.archive(this.clock.now()));
    return toCardDto(saved);
  }
}

export class UnarchiveCardUseCase {
  constructor(
    private readonly cardRepository: CardRepository,
    private readonly clock: Clock,
  ) {}

  public async execute(ownerUserId: string, cardId: string): Promise<CreditCardDto> {
    const existing = await this.cardRepository.findByIdAndOwner(cardId, ownerUserId);
    if (!existing) {
      throw new NotFoundError('Cartão de crédito não encontrado.', 'CREDIT_CARD_NOT_FOUND');
    }

    const saved = await this.cardRepository.save(existing.unarchive(this.clock.now()));
    return toCardDto(saved);
  }
}

export class CleanupUserCardsUseCase {
  constructor(private readonly cardRepository: CardRepository) {}

  public async execute(ownerUserId: string): Promise<void> {
    await this.cardRepository.deleteAllByOwner(ownerUserId);
  }
}
