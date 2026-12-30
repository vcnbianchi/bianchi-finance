import { sql } from 'drizzle-orm';
import { char, check, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const cards = pgTable(
  'cards',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id').notNull(),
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
    check('cards_currency_iso4217', sql`${table.currencyCode} ~ '^[A-Z]{3}$'`),
  ],
);

export type CardRecord = typeof cards.$inferSelect;
