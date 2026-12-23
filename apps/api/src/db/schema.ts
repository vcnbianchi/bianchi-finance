import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  char,
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    emailNormalized: text('email_normalized').notNull(),
    passwordHash: text('password_hash').notNull(),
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

export const financialAccounts = pgTable(
  'financial_accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    type: text('type').notNull(),
    bankCode: text('bank_code').notNull().default('other'),
    branchNumber: text('branch_number'),
    accountNumber: text('account_number'),
    accountDigit: text('account_digit'),
    initialBalanceCents: bigint('initial_balance_cents', { mode: 'number' }).notNull().default(0),
    currencyCode: char('currency_code', { length: 3 }).notNull().default('BRL'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('financial_accounts_owner_idx').on(table.ownerUserId),
    check('financial_accounts_name_not_empty', sql`length(btrim(${table.name})) >= 1`),
    check(
      'financial_accounts_type_valid',
      sql`${table.type} IN ('checking', 'savings', 'cash', 'digital_wallet')`,
    ),
    check(
      'financial_accounts_bank_code_valid',
      sql`${table.bankCode} IN ('nubank', 'itau', 'bradesco', 'bb', 'santander', 'caixa', 'inter', 'btg', 'c6', 'cash', 'other')`,
    ),
    check('financial_accounts_currency_brl', sql`${table.currencyCode} = 'BRL'`),
  ],
);

export const creditCards = pgTable(
  'credit_cards',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    brand: text('brand').notNull().default('other'),
    closingDay: integer('closing_day').notNull(),
    dueDay: integer('due_day').notNull(),
    currencyCode: char('currency_code', { length: 3 }).notNull().default('BRL'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('credit_cards_owner_idx').on(table.ownerUserId),
    check('credit_cards_name_not_empty', sql`length(btrim(${table.name})) >= 1`),
    check(
      'credit_cards_brand_valid',
      sql`${table.brand} IN ('mastercard', 'visa', 'elo', 'amex', 'hipercard', 'other')`,
    ),
    check('credit_cards_closing_day_range', sql`${table.closingDay} BETWEEN 1 AND 31`),
    check('credit_cards_due_day_range', sql`${table.dueDay} BETWEEN 1 AND 31`),
    check('credit_cards_currency_brl', sql`${table.currencyCode} = 'BRL'`),
  ],
);

export const statements = pgTable(
  'statements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    creditCardId: uuid('credit_card_id')
      .notNull()
      .references(() => creditCards.id, { onDelete: 'cascade' }),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    referenceYear: integer('reference_year').notNull(),
    referenceMonth: integer('reference_month').notNull(),
    closingDate: date('closing_date', { mode: 'string' }).notNull(),
    dueDate: date('due_date', { mode: 'string' }).notNull(),
    status: text('status').notNull().default('open'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('statements_card_period_uidx').on(
      table.creditCardId,
      table.referenceYear,
      table.referenceMonth,
    ),
    index('statements_owner_idx').on(table.ownerUserId),
    check('statements_reference_year_valid', sql`${table.referenceYear} BETWEEN 2000 AND 2100`),
    check('statements_reference_month_valid', sql`${table.referenceMonth} BETWEEN 1 AND 12`),
    check('statements_status_valid', sql`${table.status} IN ('open', 'closed', 'paid')`),
    check('statements_due_after_closing', sql`${table.dueDate} >= ${table.closingDate}`),
  ],
);

export const categories = pgTable(
  'categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    nameNormalized: text('name_normalized').notNull(),
    isDefault: boolean('is_default').notNull().default(false),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('categories_owner_idx').on(table.ownerUserId),
    uniqueIndex('categories_owner_active_name_uidx')
      .on(table.ownerUserId, table.nameNormalized)
      .where(sql`${table.archivedAt} IS NULL`),
    check('categories_name_not_empty', sql`length(btrim(${table.name})) >= 1`),
    check(
      'categories_name_normalized_valid',
      sql`${table.nameNormalized} = lower(btrim(${table.nameNormalized}))`,
    ),
  ],
);

export type UserRecord = typeof users.$inferSelect;
export type SessionRecord = typeof sessions.$inferSelect;
export type FinancialAccountRecord = typeof financialAccounts.$inferSelect;
export type CreditCardRecord = typeof creditCards.$inferSelect;
export type StatementRecord = typeof statements.$inferSelect;
export type CategoryRecord = typeof categories.$inferSelect;
