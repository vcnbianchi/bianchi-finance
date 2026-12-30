import { sql } from 'drizzle-orm';
import { char, check, date, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { safeBigintCents } from '../../../shared/infrastructure/database/moneyColumn.js';

export const installmentPurchases = pgTable(
  'installment_purchases',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id').notNull(),
    creditCardId: uuid('credit_card_id').notNull(),
    categoryId: uuid('category_id'),
    description: text('description').notNull(),
    totalAmountCents: safeBigintCents('total_amount_cents').notNull(),
    totalInstallments: integer('total_installments').notNull(),
    currencyCode: char('currency_code', { length: 3 }).notNull().default('BRL'),
    purchaseDate: date('purchase_date', { mode: 'string' }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('installment_purchases_owner_date_idx').on(table.ownerUserId, table.purchaseDate),
    index('installment_purchases_owner_card_idx').on(table.ownerUserId, table.creditCardId),
    check('installment_purchases_description_not_empty', sql`length(btrim(${table.description})) >= 1`),
    check('installment_purchases_total_installments_min', sql`${table.totalInstallments} >= 2`),
    check('installment_purchases_total_amount_min', sql`${table.totalAmountCents} >= ${table.totalInstallments}`),
    check('installment_purchases_currency_iso4217', sql`${table.currencyCode} ~ '^[A-Z]{3}$'`),
  ],
);

export type InstallmentPurchaseRecord = typeof installmentPurchases.$inferSelect;
