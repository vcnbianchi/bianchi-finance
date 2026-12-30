import type { User } from '../entities/user.js';

export interface UserRepository {
  create(user: User): Promise<User>;
  findByEmail(emailNormalized: string): Promise<User | null>;
  findByEmails(emailsNormalized: readonly string[]): Promise<User[]>;
  findById(userId: string): Promise<User | null>;
  findByIds(userIds: readonly string[]): Promise<User[]>;
  findByIdForUpdate(userId: string): Promise<User | null>;
  markEmailVerified(userId: string, verifiedAt: Date): Promise<void>;
  updatePasswordHash(userId: string, passwordHash: string, updatedAt: Date): Promise<void>;
  updatePreferences(
    userId: string,
    patch: { timezone?: string; defaultCurrencyCode?: string },
    updatedAt: Date,
  ): Promise<User | null>;
  deleteById(userId: string): Promise<void>;
}
