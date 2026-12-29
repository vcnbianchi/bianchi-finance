import { and, eq } from 'drizzle-orm';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import type { InstallmentPurchase } from '../../domain/entities/installmentPurchase.js';
import type { InstallmentPurchaseRepository } from '../../domain/repositories/installmentPurchaseRepository.js';
import { InstallmentPurchaseMapper } from '../mappers/installmentPurchaseMapper.js';
import { installmentPurchases } from '../schema.js';

export class DrizzleInstallmentPurchaseRepository implements InstallmentPurchaseRepository {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async findByIdAndOwner(
    id: string,
    ownerUserId: string,
  ): Promise<InstallmentPurchase | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(installmentPurchases)
      .where(and(eq(installmentPurchases.id, id), eq(installmentPurchases.ownerUserId, ownerUserId)))
      .limit(1);

    return row ? InstallmentPurchaseMapper.toDomain(row) : null;
  }

  public async findByIdAndOwnerForUpdate(
    id: string,
    ownerUserId: string,
  ): Promise<InstallmentPurchase | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(installmentPurchases)
      .where(and(eq(installmentPurchases.id, id), eq(installmentPurchases.ownerUserId, ownerUserId)))
      .for('update')
      .limit(1);

    return row ? InstallmentPurchaseMapper.toDomain(row) : null;
  }

  public async create(purchase: InstallmentPurchase): Promise<InstallmentPurchase> {
    const db = this.unitOfWork.getExecutor();
    const [inserted] = await db
      .insert(installmentPurchases)
      .values({
        ownerUserId: purchase.ownerUserId,
        creditCardId: purchase.creditCardId,
        categoryId: purchase.categoryId,
        description: purchase.description,
        totalAmountCents: purchase.totalAmountCents,
        totalInstallments: purchase.totalInstallments,
        currencyCode: purchase.currencyCode,
        purchaseDate: purchase.purchaseDate,
        createdAt: purchase.createdAt,
        updatedAt: purchase.updatedAt,
      })
      .returning();

    return InstallmentPurchaseMapper.toDomain(inserted!);
  }

  public async reassignCategory(
    ownerUserId: string,
    fromCategoryId: string,
    toCategoryId: string | null,
    updatedAt: Date,
  ): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .update(installmentPurchases)
      .set({ categoryId: toCategoryId, updatedAt })
      .where(
        and(
          eq(installmentPurchases.ownerUserId, ownerUserId),
          eq(installmentPurchases.categoryId, fromCategoryId),
        ),
      );
  }

  public async deleteByIdAndOwner(id: string, ownerUserId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .delete(installmentPurchases)
      .where(
        and(eq(installmentPurchases.id, id), eq(installmentPurchases.ownerUserId, ownerUserId)),
      );
  }

  public async deleteAllByOwner(ownerUserId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.delete(installmentPurchases).where(eq(installmentPurchases.ownerUserId, ownerUserId));
  }
}
