import { sql } from 'drizzle-orm';
import { char, check, date, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { safeBigintCents } from '../../../shared/infrastructure/database/moneyColumn.js';

export const settlements = pgTable(
  'settlements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    payerUserId: uuid('payer_user_id'),
    receiverUserId: uuid('receiver_user_id'),
    transactionId: uuid('transaction_id'),
    amountCents: safeBigintCents('amount_cents').notNull(),
    currencyCode: char('currency_code', { length: 3 }).notNull().default('BRL'),
    payerFinancialAccountId: uuid('payer_financial_account_id'),
    receiverFinancialAccountId: uuid('receiver_financial_account_id'),
    settledOn: date('settled_on', { mode: 'string' }).notNull(),
    notes: text('notes'),
    createdByUserId: uuid('created_by_user_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('settlements_payer_idx').on(table.payerUserId, table.settledOn),
    index('settlements_receiver_idx').on(table.receiverUserId, table.settledOn),
    index('settlements_transaction_idx')
      .on(table.transactionId)
      .where(sql`${table.transactionId} IS NOT NULL`),
    check('settlements_amount_positive', sql`${table.amountCents} > 0`),
    check('settlements_currency_iso4217', sql`${table.currencyCode} ~ '^[A-Z]{3}$'`),
    check(
      'settlements_distinct_parties',
      sql`(${table.payerUserId} IS NULL OR ${table.receiverUserId} IS NULL OR ${table.payerUserId} <> ${table.receiverUserId})`,
    ),
    check(
      'settlements_at_least_one_party',
      sql`(${table.payerUserId} IS NOT NULL OR ${table.receiverUserId} IS NOT NULL)`,
    ),
    check('settlements_notes_len', sql`(${table.notes} IS NULL OR length(${table.notes}) <= 500)`),
  ],
);

export type SettlementRecord = typeof settlements.$inferSelect;
