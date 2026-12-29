import { sql } from 'drizzle-orm';
import {
  char,
  check,
  index,
  integer,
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

export type ImportedDocumentRecord = typeof importedDocuments.$inferSelect;
