import type { UserRepository } from '../../domain/repositories/userRepository.js';
import type { UserDirectoryEntry, UserDirectoryPort } from '../ports/userDirectoryPort.js';

export class UserDirectoryService implements UserDirectoryPort {
  constructor(private readonly userRepository: UserRepository) {}

  public async findById(userId: string): Promise<UserDirectoryEntry | null> {
    const user = await this.userRepository.findById(userId);
    if (!user) return null;
    return {
      id: user.id,
      name: user.name,
      emailNormalized: user.email.toString(),
      timezone: user.timezone,
      defaultCurrencyCode: user.defaultCurrencyCode,
    };
  }

  public async findByIds(userIds: readonly string[]): Promise<Map<string, UserDirectoryEntry>> {
    const users = await this.userRepository.findByIds(userIds);
    const map = new Map<string, UserDirectoryEntry>();
    for (const user of users) {
      map.set(user.id, {
        id: user.id,
        name: user.name,
        emailNormalized: user.email.toString(),
        timezone: user.timezone,
        defaultCurrencyCode: user.defaultCurrencyCode,
      });
    }
    return map;
  }

  public async findByNormalizedEmails(emailsNormalized: readonly string[]): Promise<Map<string, UserDirectoryEntry>> {
    const users = await this.userRepository.findByEmails(emailsNormalized);
    const map = new Map<string, UserDirectoryEntry>();
    for (const user of users) {
      // Only verified accounts can be linked to Share Invitations by e-mail (ADR-0010).
      if (!user.isEmailVerified()) {
        continue;
      }
      const emailNormalized = user.email.toString();
      map.set(emailNormalized, {
        id: user.id,
        name: user.name,
        emailNormalized,
        timezone: user.timezone,
        defaultCurrencyCode: user.defaultCurrencyCode,
      });
    }
    return map;
  }
}
