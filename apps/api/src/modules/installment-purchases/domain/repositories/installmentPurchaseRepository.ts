import type { InstallmentPurchase } from '../entities/installmentPurchase.js';

export interface InstallmentPurchaseRepository {
  findByIdAndOwner(id: string, ownerUserId: string): Promise<InstallmentPurchase | null>;
  findByIdAndOwnerForUpdate(id: string, ownerUserId: string): Promise<InstallmentPurchase | null>;
  create(purchase: InstallmentPurchase): Promise<InstallmentPurchase>;
  reassignCategory(
    ownerUserId: string,
    fromCategoryId: string,
    toCategoryId: string | null,
    updatedAt: Date,
  ): Promise<void>;
  deleteByIdAndOwner(id: string, ownerUserId: string): Promise<void>;
  deleteAllByOwner(ownerUserId: string): Promise<void>;
}
