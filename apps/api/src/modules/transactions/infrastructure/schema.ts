import { sql } from 'drizzle-orm';
import { char, check, date, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { safeBigintCents } from '../../../shared/infrastructure/database/moneyColumn.js';

export const transactions = pgTable(
  'transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id'),
    type: text('type').notNull(),
    description: text('description').notNull(),
    amountCents: safeBigintCents('amount_cents').notNull(),
    currencyCode: char('currency_code', { length: 3 }).notNull().default('BRL'),
    occurredOn: date('occurred_on', { mode: 'string' }).notNull(),
    financialAccountId: uuid('financial_account_id'),
    destinationFinancialAccountId: uuid('destination_financial_account_id'),
    statementId: uuid('statement_id'),
    categoryId: uuid('category_id'),
    installmentPurchaseId: uuid('installment_purchase_id'),
    installmentNumber: integer('installment_number'),
    totalInstallments: integer('total_installments'),
    importedDocumentId: uuid('imported_document_id'),
    importNaturalKey: text('import_natural_key'),
    splitRule: text('split_rule'),
    privateNotes: text('private_notes'),
    version: integer('version').notNull().default(1),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledByUserId: uuid('cancelled_by_user_id'),
    cancellationReason: text('cancellation_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('transactions_owner_occurred_idx').on(table.ownerUserId, table.occurredOn, table.createdAt),
    index('transactions_owner_type_idx').on(table.ownerUserId, table.type),
    index('transactions_owner_account_idx').on(table.ownerUserId, table.financialAccountId),
    index('transactions_owner_dest_account_idx').on(table.ownerUserId, table.destinationFinancialAccountId),
    index('transactions_owner_statement_idx').on(table.ownerUserId, table.statementId),
    index('transactions_owner_category_idx').on(table.ownerUserId, table.categoryId),
    index('transactions_owner_installment_purchase_idx').on(table.ownerUserId, table.installmentPurchaseId),
    index('transactions_owner_imported_doc_idx')
      .on(table.ownerUserId, table.importedDocumentId)
      .where(sql`${table.importedDocumentId} IS NOT NULL`),
    uniqueIndex('transactions_installment_purchase_number_uidx')
      .on(table.installmentPurchaseId, table.installmentNumber)
      .where(sql`${table.installmentPurchaseId} IS NOT NULL`),
    uniqueIndex('transactions_owner_import_natural_key_uidx')
      .on(table.ownerUserId, table.importNaturalKey)
      .where(
        sql`${table.importNaturalKey} IS NOT NULL AND ${table.ownerUserId} IS NOT NULL AND ${table.cancelledAt} IS NULL`,
      ),
    check('transactions_version_positive', sql`${table.version} >= 1`),
    check('transactions_currency_iso4217', sql`${table.currencyCode} ~ '^[A-Z]{3}$'`),
  ],
);

export type TransactionRecord = typeof transactions.$inferSelect;
