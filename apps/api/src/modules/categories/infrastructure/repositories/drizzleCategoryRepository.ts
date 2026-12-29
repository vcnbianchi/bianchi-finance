import { and, asc, eq } from 'drizzle-orm';
import { getPgErrorCode } from '../../../../db/pgErrors.js';
import { ConflictError } from '../../../../shared/domain/errors/domainError.js';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import type { Category } from '../../domain/entities/category.js';
import type { CategoryRepository } from '../../domain/repositories/categoryRepository.js';
import { CategoryMapper } from '../mappers/categoryMapper.js';
import { categories } from '../schema.js';

export class DrizzleCategoryRepository implements CategoryRepository {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async findAllByOwner(ownerUserId: string): Promise<Category[]> {
    const db = this.unitOfWork.getExecutor();
    const rows = await db
      .select()
      .from(categories)
      .where(eq(categories.ownerUserId, ownerUserId))
      .orderBy(asc(categories.name));

    return rows.map((row) => CategoryMapper.toDomain(row));
  }

  public async findByIdAndOwner(id: string, ownerUserId: string): Promise<Category | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(categories)
      .where(and(eq(categories.id, id), eq(categories.ownerUserId, ownerUserId)))
      .limit(1);

    return row ? CategoryMapper.toDomain(row) : null;
  }

  public async findByIdAndOwnerForUpdate(
    id: string,
    ownerUserId: string,
  ): Promise<Category | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db
      .select()
      .from(categories)
      .where(and(eq(categories.id, id), eq(categories.ownerUserId, ownerUserId)))
      .for('update')
      .limit(1);

    return row ? CategoryMapper.toDomain(row) : null;
  }

  public async create(category: Category): Promise<Category> {
    const db = this.unitOfWork.getExecutor();
    try {
      const [inserted] = await db
        .insert(categories)
        .values({
          ownerUserId: category.ownerUserId,
          name: category.name,
          nameNormalized: category.nameNormalized,
          isDefault: category.isDefault,
          archivedAt: category.archivedAt,
          createdAt: category.createdAt,
          updatedAt: category.updatedAt,
        })
        .returning();

      return CategoryMapper.toDomain(inserted!);
    } catch (error) {
      if (getPgErrorCode(error) === '23505') {
        throw new ConflictError(
          'Já existe uma categoria ativa com esse nome.',
          'CATEGORY_NAME_CONFLICT',
        );
      }
      throw error;
    }
  }

  public async createMany(items: readonly Category[]): Promise<void> {
    if (items.length === 0) return;
    const db = this.unitOfWork.getExecutor();
    await db.insert(categories).values(
      items.map((category) => ({
        ownerUserId: category.ownerUserId,
        name: category.name,
        nameNormalized: category.nameNormalized,
        isDefault: category.isDefault,
        archivedAt: category.archivedAt,
        createdAt: category.createdAt,
        updatedAt: category.updatedAt,
      })),
    );
  }

  public async save(category: Category): Promise<Category> {
    const db = this.unitOfWork.getExecutor();
    try {
      const [updated] = await db
        .update(categories)
        .set({
          name: category.name,
          nameNormalized: category.nameNormalized,
          archivedAt: category.archivedAt,
          updatedAt: category.updatedAt,
        })
        .where(and(eq(categories.id, category.id), eq(categories.ownerUserId, category.ownerUserId)))
        .returning();

      return CategoryMapper.toDomain(updated!);
    } catch (error) {
      if (getPgErrorCode(error) === '23505') {
        throw new ConflictError(
          category.archivedAt === null
            ? 'Já existe outra categoria ativa com esse mesmo nome.'
            : 'Já existe uma categoria ativa com esse nome.',
          'CATEGORY_NAME_CONFLICT',
        );
      }
      throw error;
    }
  }

  public async deleteByIdAndOwner(id: string, ownerUserId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db
      .delete(categories)
      .where(and(eq(categories.id, id), eq(categories.ownerUserId, ownerUserId)));
  }

  public async deleteAllByOwner(ownerUserId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.delete(categories).where(eq(categories.ownerUserId, ownerUserId));
  }
}
