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

  public async findById(userId: string): Promise<User | null> {
    return this.users.get(userId) ?? null;
  }

  public async findByIdForUpdate(userId: string): Promise<User | null> {
    return this.findById(userId);
  }

  public async deleteById(userId: string): Promise<void> {
    this.users.delete(userId);
  }

  public count(): number {
    return this.users.size;
  }
}
