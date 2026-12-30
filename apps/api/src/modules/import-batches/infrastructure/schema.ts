import { sql } from 'drizzle-orm';
import {
  boolean,
  char,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { safeBigintCents } from '../../../shared/infrastructure/database/moneyColumn.js';

export const importBatches = pgTable(
  'import_batches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id').notNull(),
    importedDocumentId: uuid('imported_document_id').notNull(),
    status: text('status').notNull().default('processing'),
    isDuplicateDocument: boolean('is_duplicate_document').notNull().default(false),
    duplicateOfDocumentId: uuid('duplicate_of_document_id'),
    defaultFinancialAccountId: uuid('default_financial_account_id'),
    defaultCreditCardId: uuid('default_credit_card_id'),
    idempotencyKey: text('idempotency_key'),
    errorMessage: text('error_message'),
    warnings: jsonb('warnings_json')
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('import_batches_document_uidx').on(table.importedDocumentId),
    uniqueIndex('import_batches_owner_idempotency_uidx')
      .on(table.ownerUserId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`),
    index('import_batches_owner_created_idx').on(table.ownerUserId, table.createdAt),
    index('import_batches_status_created_idx').on(table.status, table.createdAt),
  ],
);

export const importBatchItems = pgTable(
  'import_batch_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    importBatchId: uuid('import_batch_id')
      .notNull()
      .references(() => importBatches.id, { onDelete: 'cascade' }),
    ownerUserId: uuid('owner_user_id').notNull(),
    lineOrder: integer('line_order').notNull(),
    type: text('type').notNull(),
    description: text('description').notNull(),
    amountCents: safeBigintCents('amount_cents').notNull(),
    currencyCode: char('currency_code', { length: 3 }).notNull().default('BRL'),
    occurredOn: date('occurred_on', { mode: 'string' }).notNull(),
    financialAccountId: uuid('financial_account_id'),
    creditCardId: uuid('credit_card_id'),
    categoryId: uuid('category_id'),
    possibleDuplicate: boolean('possible_duplicate').notNull().default(false),
    candidateTransactionId: uuid('candidate_transaction_id'),
    importNaturalKey: text('import_natural_key'),
    action: text('action').notNull().default('import'),
    linkedTransactionId: uuid('linked_transaction_id'),
    createdTransactionId: uuid('created_transaction_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('import_batch_items_batch_order_uidx').on(table.importBatchId, table.lineOrder),
    index('import_batch_items_batch_idx').on(table.importBatchId),
    index('import_batch_items_owner_idx').on(table.ownerUserId),
    check('import_batch_items_currency_iso4217', sql`${table.currencyCode} ~ '^[A-Z]{3}$'`),
  ],
);

export type ImportBatchRecord = typeof importBatches.$inferSelect;
export type ImportBatchItemRecord = typeof importBatchItems.$inferSelect;
