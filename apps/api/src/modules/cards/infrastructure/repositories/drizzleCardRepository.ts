import { and, asc, eq } from 'drizzle-orm';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import type { CreditCard } from '../../domain/entities/creditCard.js';
import type { CardRepository } from '../../domain/repositories/cardRepository.js';
import { CardMapper } from '../mappers/cardMapper.js';
import { cards } from '../schema.js';

export class DrizzleCardRepository implements CardRepository {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async findAllByOwner(ownerUserId: string): Promise<CreditCard[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(cards)
      .where(eq(cards.ownerUserId, ownerUserId))
      .orderBy(asc(cards.createdAt));

    return rows.map((row) => CardMapper.toDomain(row));
  }

  public async findByIdAndOwner(id: string, ownerUserId: string): Promise<CreditCard | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(cards)
      .where(and(eq(cards.id, id), eq(cards.ownerUserId, ownerUserId)))
      .limit(1);

    return row ? CardMapper.toDomain(row) : null;
  }

  public async create(card: CreditCard): Promise<CreditCard> {
    const db = this.unitOfWork.getExecutor();
    const [inserted] = await db
      .insert(cards)
      .values({
        ownerUserId: card.ownerUserId,
        name: card.name,
        brand: card.brand,
        closingDay: card.closingDay,
        dueDay: card.dueDay,
        currencyCode: card.currencyCode,
        archivedAt: card.archivedAt,
        createdAt: card.createdAt,
        updatedAt: card.updatedAt,
      })
      .returning();

    return CardMapper.toDomain(inserted!);
  }

  public async save(card: CreditCard): Promise<CreditCard> {
    const db = this.unitOfWork.getExecutor();
    const [updated] = await db
      .update(cards)
      .set({
        name: card.name,
        brand: card.brand,
        closingDay: card.closingDay,
        dueDay: card.dueDay,
        archivedAt: card.archivedAt,
        updatedAt: card.updatedAt,
      })
      .where(and(eq(cards.id, card.id), eq(cards.ownerUserId, card.ownerUserId)))
      .returning();

    return CardMapper.toDomain(updated!);
  }

  public async deleteAllByOwner(ownerUserId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.delete(cards).where(eq(cards.ownerUserId, ownerUserId));
  }
}
