import { sql } from 'drizzle-orm';
import { char, check, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { safeBigintCents } from '../../../shared/infrastructure/database/moneyColumn.js';

export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id').notNull(),
    name: text('name').notNull(),
    type: text('type').notNull(),
    bankCode: text('bank_code').notNull().default('other'),
    branchNumber: text('branch_number'),
    accountNumber: text('account_number'),
    accountDigit: text('account_digit'),
    initialBalanceCents: safeBigintCents('initial_balance_cents').notNull().default(0),
    currencyCode: char('currency_code', { length: 3 }).notNull().default('BRL'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('financial_accounts_owner_idx').on(table.ownerUserId),
    check('financial_accounts_name_not_empty', sql`length(btrim(${table.name})) >= 1`),
    check('financial_accounts_type_valid', sql`${table.type} IN ('checking', 'savings', 'cash', 'digital_wallet')`),
    check(
      'financial_accounts_bank_code_valid',
      sql`${table.bankCode} IN ('nubank', 'itau', 'bradesco', 'bb', 'santander', 'caixa', 'inter', 'btg', 'c6', 'cash', 'other')`,
    ),
    check('accounts_currency_iso4217', sql`${table.currencyCode} ~ '^[A-Z]{3}$'`),
  ],
);

export type AccountRecord = typeof accounts.$inferSelect;
