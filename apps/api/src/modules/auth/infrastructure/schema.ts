import { sql } from 'drizzle-orm';
import { char, check, index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    emailNormalized: text('email_normalized').notNull(),
    passwordHash: text('password_hash').notNull(),
    emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
    timezone: text('timezone').notNull().default('America/Sao_Paulo'),
    defaultCurrencyCode: char('default_currency_code', { length: 3 }).notNull().default('BRL'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('users_email_normalized_uidx').on(table.emailNormalized),
    check('users_name_not_empty', sql`length(btrim(${table.name})) >= 2`),
    check(
      'users_email_normalized_valid',
      sql`${table.emailNormalized} = lower(btrim(${table.emailNormalized})) AND position('@' in ${table.emailNormalized}) > 1`,
    ),
    check('users_password_hash_argon2id', sql`${table.passwordHash} LIKE '$argon2id$%'`),
    check('users_timezone_valid', sql`length(btrim(${table.timezone})) BETWEEN 1 AND 64`),
    check('users_default_currency_iso4217', sql`${table.defaultCurrencyCode} ~ '^[A-Z]{3}$'`),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    csrfTokenHash: text('csrf_token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('sessions_token_hash_uidx').on(table.tokenHash),
    index('sessions_user_id_idx').on(table.userId),
    index('sessions_expires_at_idx').on(table.expiresAt),
    check('sessions_token_hash_sha256_len', sql`length(${table.tokenHash}) = 64`),
    check('sessions_csrf_hash_sha256_len', sql`length(${table.csrfTokenHash}) = 64`),
    check('sessions_expires_after_created', sql`${table.expiresAt} > ${table.createdAt}`),
  ],
);

export const authActionTokens = pgTable(
  'auth_action_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: text('purpose').notNull(),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('auth_action_tokens_token_hash_uidx').on(table.tokenHash),
    index('auth_action_tokens_user_purpose_idx').on(table.userId, table.purpose),
    index('auth_action_tokens_expires_at_idx').on(table.expiresAt),
    check('auth_action_tokens_purpose_valid', sql`${table.purpose} IN ('email_verification', 'password_reset')`),
    check('auth_action_tokens_token_hash_sha256_len', sql`length(${table.tokenHash}) = 64`),
    check('auth_action_tokens_expires_after_created', sql`${table.expiresAt} > ${table.createdAt}`),
  ],
);

export type UserRecord = typeof users.$inferSelect;
export type SessionRecord = typeof sessions.$inferSelect;
export type AuthActionTokenRecord = typeof authActionTokens.$inferSelect;
