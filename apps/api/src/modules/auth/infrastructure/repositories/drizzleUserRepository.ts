import { eq, inArray } from 'drizzle-orm';
import { getPgErrorCode } from '../../../../db/pgErrors.js';
import { ConflictError } from '../../../../shared/domain/errors/domainError.js';
import type { DrizzleUnitOfWork } from '../../../../shared/infrastructure/database/drizzleUnitOfWork.js';
import type { User } from '../../domain/entities/user.js';
import type { UserRepository } from '../../domain/repositories/userRepository.js';
import { UserMapper } from '../mappers/userMapper.js';
import { users } from '../schema.js';

export class DrizzleUserRepository implements UserRepository {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public async create(user: User): Promise<User> {
    const db = this.unitOfWork.getExecutor();
    try {
      const [inserted] = await db.insert(users).values(UserMapper.toPersistence(user)).returning();

      if (!inserted) {
        throw new Error('Failed to persist user');
      }

      return UserMapper.toDomain(inserted);
    } catch (error) {
      if (getPgErrorCode(error) === '23505') {
        throw new ConflictError('E-mail já cadastrado.', 'EMAIL_ALREADY_EXISTS');
      }
      throw error;
    }
  }

  public async findByEmail(emailNormalized: string): Promise<User | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db.select().from(users).where(eq(users.emailNormalized, emailNormalized)).limit(1);

    return row ? UserMapper.toDomain(row) : null;
  }

  public async findByEmails(emailsNormalized: readonly string[]): Promise<User[]> {
    const unique = Array.from(new Set(emailsNormalized));
    if (unique.length === 0) return [];
    const db = this.unitOfWork.getExecutor();
    const rows = await db.select().from(users).where(inArray(users.emailNormalized, unique));
    return rows.map((row) => UserMapper.toDomain(row));
  }

  public async findById(userId: string): Promise<User | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    return row ? UserMapper.toDomain(row) : null;
  }

  public async findByIds(userIds: readonly string[]): Promise<User[]> {
    const unique = Array.from(new Set(userIds));
    if (unique.length === 0) return [];
    const db = this.unitOfWork.getExecutor();
    const rows = await db.select().from(users).where(inArray(users.id, unique));
    return rows.map((row) => UserMapper.toDomain(row));
  }

  public async findByIdForUpdate(userId: string): Promise<User | null> {
    const db = this.unitOfWork.getExecutor();
    const [row] = await db.select().from(users).where(eq(users.id, userId)).for('update').limit(1);

    return row ? UserMapper.toDomain(row) : null;
  }

  public async markEmailVerified(userId: string, verifiedAt: Date): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.update(users).set({ emailVerifiedAt: verifiedAt, updatedAt: verifiedAt }).where(eq(users.id, userId));
  }

  public async updatePasswordHash(userId: string, passwordHash: string, updatedAt: Date): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.update(users).set({ passwordHash, updatedAt }).where(eq(users.id, userId));
  }

  public async updatePreferences(
    userId: string,
    patch: { timezone?: string; defaultCurrencyCode?: string },
    updatedAt: Date,
  ): Promise<User | null> {
    const db = this.unitOfWork.getExecutor();
    const [updated] = await db
      .update(users)
      .set({
        ...(patch.timezone !== undefined ? { timezone: patch.timezone } : {}),
        ...(patch.defaultCurrencyCode !== undefined ? { defaultCurrencyCode: patch.defaultCurrencyCode } : {}),
        updatedAt,
      })
      .where(eq(users.id, userId))
      .returning();
    return updated ? UserMapper.toDomain(updated) : null;
  }

  public async deleteById(userId: string): Promise<void> {
    const db = this.unitOfWork.getExecutor();
    await db.delete(users).where(eq(users.id, userId));
  }
}
