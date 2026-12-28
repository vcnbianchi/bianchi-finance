import { sql } from 'drizzle-orm';
import {
  bigint,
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

export const importedDocuments = pgTable(
  'imported_documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id').notNull(),
    documentType: text('document_type').notNull(),
    originalFilename: text('original_filename').notNull(),
    mimeType: text('mime_type').notNull().default('application/pdf'),
    sizeBytes: integer('size_bytes').notNull(),
    storageKey: uuid('storage_key').notNull(),
    sha256Hash: char('sha256_hash', { length: 64 }).notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('imported_documents_storage_key_uidx').on(table.storageKey),
    index('imported_documents_owner_created_idx')
      .on(table.ownerUserId, table.createdAt)
      .where(sql`${table.deletedAt} IS NULL`),
    index('imported_documents_owner_sha256_idx').on(table.ownerUserId, table.sha256Hash),
    check(
      'imported_documents_type_valid',
      sql`${table.documentType} IN ('statement', 'bank_extract', 'receipt')`,
    ),
    check(
      'imported_documents_filename_valid',
      sql`length(btrim(${table.originalFilename})) BETWEEN 1 AND 255`,
    ),
    check('imported_documents_mime_pdf', sql`${table.mimeType} = 'application/pdf'`),
    check('imported_documents_size_valid', sql`${table.sizeBytes} BETWEEN 1 AND 10485760`),
    check('imported_documents_sha256_hex', sql`${table.sha256Hash} ~ '^[0-9a-f]{64}$'`),
  ],
);

export const importBatches = pgTable(
  'import_batches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id').notNull(),
    importedDocumentId: uuid('imported_document_id')
      .notNull()
      .references(() => importedDocuments.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('processing'),
    isDuplicateDocument: boolean('is_duplicate_document').notNull().default(false),
    duplicateOfDocumentId: uuid('duplicate_of_document_id').references(() => importedDocuments.id, {
      onDelete: 'set null',
    }),
    defaultFinancialAccountId: uuid('default_financial_account_id'),
    defaultCreditCardId: uuid('default_credit_card_id'),
    idempotencyKey: text('idempotency_key'),
    errorMessage: text('error_message'),
    warnings: jsonb('warnings_json').$type<string[]>().notNull().default(sql`'[]'::jsonb`),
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
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    currencyCode: char('currency_code', { length: 3 }).notNull().default('BRL'),
    occurredOn: date('occurred_on', { mode: 'string' }).notNull(),
    financialAccountId: uuid('financial_account_id'),
    creditCardId: uuid('credit_card_id'),
    categoryId: uuid('category_id'),
    possibleDuplicate: boolean('possible_duplicate').notNull().default(false),
    candidateTransactionId: uuid('candidate_transaction_id'),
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
  ],
);

export type ImportedDocumentRecord = typeof importedDocuments.$inferSelect;
export type ImportBatchRecord = typeof importBatches.$inferSelect;
export type ImportBatchItemRecord = typeof importBatchItems.$inferSelect;
