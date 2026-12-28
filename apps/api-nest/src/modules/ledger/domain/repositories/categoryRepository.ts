import type { Category } from '../entities/category.js';

export interface CategoryRepository {
  findAllByOwner(ownerUserId: string): Promise<Category[]>;
  findByIdAndOwner(id: string, ownerUserId: string): Promise<Category | null>;
  findByIdAndOwnerForUpdate(id: string, ownerUserId: string): Promise<Category | null>;
  create(category: Category): Promise<Category>;
  createMany(categories: readonly Category[]): Promise<void>;
  save(category: Category): Promise<Category>;
  deleteByIdAndOwner(id: string, ownerUserId: string): Promise<void>;
  deleteAllByOwner(ownerUserId: string): Promise<void>;
}
