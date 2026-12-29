import { Category } from '../../domain/entities/category.js';
import type { CategoryRecord } from '../schema.js';

export class CategoryMapper {
  public static toDomain(row: CategoryRecord): Category {
    return Category.reconstitute({
      id: row.id,
      ownerUserId: row.ownerUserId,
      name: row.name,
      nameNormalized: row.nameNormalized,
      isDefault: row.isDefault,
      archivedAt: row.archivedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }
}
