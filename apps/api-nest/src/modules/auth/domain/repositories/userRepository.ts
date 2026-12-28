import type { User } from '../entities/user.js';

export interface UserRepository {
  create(user: User): Promise<User>;
  findByEmail(emailNormalized: string): Promise<User | null>;
  findById(userId: string): Promise<User | null>;
  findByIdForUpdate(userId: string): Promise<User | null>;
  deleteById(userId: string): Promise<void>;
}
