import { sql } from 'drizzle-orm';
import { char, check, date, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { safeBigintCents } from '../../../shared/infrastructure/database/moneyColumn.js';

export const expenseAdjustments = pgTable(
  'expense_adjustments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id').notNull(),
    originalTransactionId: uuid('original_transaction_id').notNull(),
    kind: text('kind').notNull(),
    description: text('description').notNull(),
    amountCents: safeBigintCents('amount_cents').notNull(),
    currencyCode: char('currency_code', { length: 3 }).notNull().default('BRL'),
    occurredOn: date('occurred_on', { mode: 'string' }).notNull(),
    financialAccountId: uuid('financial_account_id'),
    statementId: uuid('statement_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('expense_adjustments_owner_tx_idx').on(table.ownerUserId, table.originalTransactionId),
    index('expense_adjustments_owner_account_idx')
      .on(table.ownerUserId, table.financialAccountId)
      .where(sql`${table.financialAccountId} IS NOT NULL`),
    index('expense_adjustments_owner_statement_idx')
      .on(table.ownerUserId, table.statementId)
      .where(sql`${table.statementId} IS NOT NULL`),
    check('expense_adjustments_currency_iso4217', sql`${table.currencyCode} ~ '^[A-Z]{3}$'`),
  ],
);

export type ExpenseAdjustmentRecord = typeof expenseAdjustments.$inferSelect;
