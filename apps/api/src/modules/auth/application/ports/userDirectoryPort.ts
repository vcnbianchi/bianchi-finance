export interface UserDirectoryEntry {
  id: string;
  name: string;
  emailNormalized: string;
  timezone: string;
  defaultCurrencyCode: string;
}

/**
 * Public read-only query port exposed by Auth so other modules (e.g. Sharing)
 * can resolve participant names and bind pending invitations by normalized e-mail
 * without importing Auth internals or the users Drizzle schema (ADR-0005).
 */
export interface UserDirectoryPort {
  findById(userId: string): Promise<UserDirectoryEntry | null>;
  findByIds(userIds: readonly string[]): Promise<Map<string, UserDirectoryEntry>>;
  findByNormalizedEmails(emailsNormalized: readonly string[]): Promise<Map<string, UserDirectoryEntry>>;
}
