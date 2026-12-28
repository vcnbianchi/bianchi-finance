import { and, asc, eq } from 'drizzle-orm';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import type { CreditCard } from '../../domain/entities/creditCard.js';
import type { CreditCardRepository } from '../../domain/repositories/creditCardRepository.js';
import { CreditCardMapper } from '../mappers/ledgerMappers.js';
import { creditCards } from '../schema.js';

export class DrizzleCreditCardRepository implements CreditCardRepository {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async findAllByOwner(ownerUserId: string): Promise<CreditCard[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(creditCards)
      .where(eq(creditCards.ownerUserId, ownerUserId))
      .orderBy(asc(creditCards.createdAt));

    return rows.map((row) => CreditCardMapper.toDomain(row));
  }

  public async findByIdAndOwner(id: string, ownerUserId: string): Promise<CreditCard | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(creditCards)
      .where(and(eq(creditCards.id, id), eq(creditCards.ownerUserId, ownerUserId)))
      .limit(1);

    return row ? CreditCardMapper.toDomain(row) : null;
  }

  public async create(card: CreditCard): Promise<CreditCard> {
    const db = this.unitOfWork.getExecutor();
    const [inserted] = await db
      .insert(creditCards)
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

    return CreditCardMapper.toDomain(inserted!);
  }

  public async save(card: CreditCard): Promise<CreditCard> {
    const db = this.unitOfWork.getExecutor();
    const [updated] = await db
      .update(creditCards)
      .set({
        name: card.name,
        brand: card.brand,
        closingDay: card.closingDay,
        dueDay: card.dueDay,
        archivedAt: card.archivedAt,
        updatedAt: card.updatedAt,
      })
      .where(and(eq(creditCards.id, card.id), eq(creditCards.ownerUserId, card.ownerUserId)))
      .returning();

    return CreditCardMapper.toDomain(updated!);
  }

  public async deleteAllByOwner(ownerUserId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.delete(creditCards).where(eq(creditCards.ownerUserId, ownerUserId));
  }
}
