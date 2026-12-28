import { Email } from '../../../../shared/domain/value-objects/email.js';
import { User } from '../../domain/entities/user.js';
import type { UserRecord } from '../schema.js';

export class UserMapper {
  public static toDomain(row: UserRecord): User {
    return User.reconstitute({
      id: row.id,
      name: row.name,
      email: Email.reconstitute(row.emailNormalized),
      passwordHash: row.passwordHash,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    });
  }

  public static toPersistence(user: User) {
    return {
      name: user.name,
      emailNormalized: user.email.toString(),
      passwordHash: user.passwordHash,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}
