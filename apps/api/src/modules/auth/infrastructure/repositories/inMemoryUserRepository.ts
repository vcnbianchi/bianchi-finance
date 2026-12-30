import { randomUUID } from 'node:crypto';
import { ConflictError } from '../../../../shared/domain/errors/domainError.js';
import { User } from '../../domain/entities/user.js';
import type { UserRepository } from '../../domain/repositories/userRepository.js';

export class InMemoryUserRepository implements UserRepository {
  private readonly users = new Map<string, User>();

  public async create(user: User): Promise<User> {
    for (const existing of this.users.values()) {
      if (existing.email.equals(user.email)) {
        throw new ConflictError('E-mail já cadastrado.', 'EMAIL_ALREADY_EXISTS');
      }
    }

    const persisted = User.reconstitute({
      id: user.id || randomUUID(),
      name: user.name,
      email: user.email,
      passwordHash: user.passwordHash,
      emailVerifiedAt: user.emailVerifiedAt,
      timezone: user.timezone,
      defaultCurrencyCode: user.defaultCurrencyCode,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    });
    this.users.set(persisted.id, persisted);
    return persisted;
  }

  public async findByEmail(emailNormalized: string): Promise<User | null> {
    for (const user of this.users.values()) {
      if (user.email.toString() === emailNormalized) {
        return user;
      }
    }
    return null;
  }

  public async findByEmails(emailsNormalized: readonly string[]): Promise<User[]> {
    const wanted = new Set(emailsNormalized);
    const matches: User[] = [];
    for (const user of this.users.values()) {
      if (wanted.has(user.email.toString())) {
        matches.push(user);
      }
    }
    return matches;
  }

  public async findById(userId: string): Promise<User | null> {
    return this.users.get(userId) ?? null;
  }

  public async findByIds(userIds: readonly string[]): Promise<User[]> {
    const matches: User[] = [];
    for (const id of new Set(userIds)) {
      const user = this.users.get(id);
      if (user) matches.push(user);
    }
    return matches;
  }

  public async findByIdForUpdate(userId: string): Promise<User | null> {
    return this.findById(userId);
  }

  public async markEmailVerified(userId: string, verifiedAt: Date): Promise<void> {
    const existing = this.users.get(userId);
    if (!existing) return;
    this.users.set(
      userId,
      User.reconstitute({
        id: existing.id,
        name: existing.name,
        email: existing.email,
        passwordHash: existing.passwordHash,
        emailVerifiedAt: verifiedAt,
        timezone: existing.timezone,
        defaultCurrencyCode: existing.defaultCurrencyCode,
        createdAt: existing.createdAt,
        updatedAt: verifiedAt,
      }),
    );
  }

  public async updatePasswordHash(userId: string, passwordHash: string, updatedAt: Date): Promise<void> {
    const existing = this.users.get(userId);
    if (!existing) return;
    this.users.set(
      userId,
      User.reconstitute({
        id: existing.id,
        name: existing.name,
        email: existing.email,
        passwordHash,
        emailVerifiedAt: existing.emailVerifiedAt,
        timezone: existing.timezone,
        defaultCurrencyCode: existing.defaultCurrencyCode,
        createdAt: existing.createdAt,
        updatedAt,
      }),
    );
  }

  public async updatePreferences(
    userId: string,
    patch: { timezone?: string; defaultCurrencyCode?: string },
    updatedAt: Date,
  ): Promise<User | null> {
    const existing = this.users.get(userId);
    if (!existing) return null;
    const next = User.reconstitute({
      id: existing.id,
      name: existing.name,
      email: existing.email,
      passwordHash: existing.passwordHash,
      emailVerifiedAt: existing.emailVerifiedAt,
      timezone: patch.timezone ?? existing.timezone,
      defaultCurrencyCode: patch.defaultCurrencyCode ?? existing.defaultCurrencyCode,
      createdAt: existing.createdAt,
      updatedAt,
    });
    this.users.set(userId, next);
    return next;
  }

  public async deleteById(userId: string): Promise<void> {
    this.users.delete(userId);
  }

  public count(): number {
    return this.users.size;
  }
}
