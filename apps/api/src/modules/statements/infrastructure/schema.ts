import { sql } from 'drizzle-orm';
import {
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

export const statements = pgTable(
  'statements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    creditCardId: uuid('credit_card_id').notNull(),
    ownerUserId: uuid('owner_user_id').notNull(),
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
    index('statements_owner_period_idx').on(
      table.ownerUserId,
      table.referenceYear,
      table.referenceMonth,
    ),
    check('statements_reference_year_valid', sql`${table.referenceYear} BETWEEN 2000 AND 2100`),
    check('statements_reference_month_valid', sql`${table.referenceMonth} BETWEEN 1 AND 12`),
    check('statements_status_valid', sql`${table.status} IN ('open', 'closed', 'paid')`),
    check('statements_due_after_closing', sql`${table.dueDate} >= ${table.closingDate}`),
  ],
);

export type StatementRecord = typeof statements.$inferSelect;
