import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  char,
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

export const financialAccounts = pgTable(
  'financial_accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id').notNull(),
    name: text('name').notNull(),
    type: text('type').notNull(),
    bankCode: text('bank_code').notNull().default('other'),
    branchNumber: text('branch_number'),
    accountNumber: text('account_number'),
    accountDigit: text('account_digit'),
    initialBalanceCents: bigint('initial_balance_cents', { mode: 'number' }).notNull().default(0),
    currencyCode: char('currency_code', { length: 3 }).notNull().default('BRL'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('financial_accounts_owner_idx').on(table.ownerUserId),
    check('financial_accounts_name_not_empty', sql`length(btrim(${table.name})) >= 1`),
    check(
      'financial_accounts_type_valid',
      sql`${table.type} IN ('checking', 'savings', 'cash', 'digital_wallet')`,
    ),
    check(
      'financial_accounts_bank_code_valid',
      sql`${table.bankCode} IN ('nubank', 'itau', 'bradesco', 'bb', 'santander', 'caixa', 'inter', 'btg', 'c6', 'cash', 'other')`,
    ),
    check('financial_accounts_currency_brl', sql`${table.currencyCode} = 'BRL'`),
  ],
);

export const creditCards = pgTable(
  'credit_cards',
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
    check('credit_cards_currency_brl', sql`${table.currencyCode} = 'BRL'`),
  ],
);

export const statements = pgTable(
  'statements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    creditCardId: uuid('credit_card_id')
      .notNull()
      .references(() => creditCards.id, { onDelete: 'cascade' }),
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

export const categories = pgTable(
  'categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id').notNull(),
    name: text('name').notNull(),
    nameNormalized: text('name_normalized').notNull(),
    isDefault: boolean('is_default').notNull().default(false),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('categories_owner_idx').on(table.ownerUserId),
    uniqueIndex('categories_owner_active_name_uidx')
      .on(table.ownerUserId, table.nameNormalized)
      .where(sql`${table.archivedAt} IS NULL`),
    check('categories_name_not_empty', sql`length(btrim(${table.name})) >= 1`),
    check(
      'categories_name_normalized_valid',
      sql`${table.nameNormalized} = lower(btrim(${table.nameNormalized}))`,
    ),
  ],
);

export const installmentPurchases = pgTable(
  'installment_purchases',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id').notNull(),
    creditCardId: uuid('credit_card_id')
      .notNull()
      .references(() => creditCards.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'set null' }),
    description: text('description').notNull(),
    totalAmountCents: bigint('total_amount_cents', { mode: 'number' }).notNull(),
    totalInstallments: integer('total_installments').notNull(),
    currencyCode: char('currency_code', { length: 3 }).notNull().default('BRL'),
    purchaseDate: date('purchase_date', { mode: 'string' }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('installment_purchases_owner_date_idx').on(table.ownerUserId, table.purchaseDate),
    index('installment_purchases_owner_card_idx').on(table.ownerUserId, table.creditCardId),
    check(
      'installment_purchases_description_not_empty',
      sql`length(btrim(${table.description})) >= 1`,
    ),
    check('installment_purchases_total_installments_min', sql`${table.totalInstallments} >= 2`),
    check(
      'installment_purchases_total_amount_min',
      sql`${table.totalAmountCents} >= ${table.totalInstallments}`,
    ),
    check('installment_purchases_currency_brl', sql`${table.currencyCode} = 'BRL'`),
  ],
);

export const transactions = pgTable(
  'transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id'),
    type: text('type').notNull(),
    description: text('description').notNull(),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    currencyCode: char('currency_code', { length: 3 }).notNull().default('BRL'),
    occurredOn: date('occurred_on', { mode: 'string' }).notNull(),
    financialAccountId: uuid('financial_account_id').references(() => financialAccounts.id, {
      onDelete: 'set null',
    }),
    destinationFinancialAccountId: uuid('destination_financial_account_id').references(
      () => financialAccounts.id,
      { onDelete: 'set null' },
    ),
    statementId: uuid('statement_id').references(() => statements.id, { onDelete: 'set null' }),
    categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'set null' }),
    installmentPurchaseId: uuid('installment_purchase_id').references(
      () => installmentPurchases.id,
      { onDelete: 'set null' },
    ),
    installmentNumber: integer('installment_number'),
    totalInstallments: integer('total_installments'),
    importedDocumentId: uuid('imported_document_id'),
    splitRule: text('split_rule'),
    privateNotes: text('private_notes'),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledByUserId: uuid('cancelled_by_user_id'),
    cancellationReason: text('cancellation_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('transactions_owner_occurred_idx').on(
      table.ownerUserId,
      table.occurredOn,
      table.createdAt,
    ),
    index('transactions_owner_type_idx').on(table.ownerUserId, table.type),
    index('transactions_owner_account_idx').on(table.ownerUserId, table.financialAccountId),
    index('transactions_owner_dest_account_idx').on(
      table.ownerUserId,
      table.destinationFinancialAccountId,
    ),
    index('transactions_owner_statement_idx').on(table.ownerUserId, table.statementId),
    index('transactions_owner_category_idx').on(table.ownerUserId, table.categoryId),
    index('transactions_owner_installment_purchase_idx').on(
      table.ownerUserId,
      table.installmentPurchaseId,
    ),
    index('transactions_owner_imported_doc_idx')
      .on(table.ownerUserId, table.importedDocumentId)
      .where(sql`${table.importedDocumentId} IS NOT NULL`),
    uniqueIndex('transactions_installment_purchase_number_uidx')
      .on(table.installmentPurchaseId, table.installmentNumber)
      .where(sql`${table.installmentPurchaseId} IS NOT NULL`),
  ],
);

export const expenseAdjustments = pgTable(
  'expense_adjustments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id').notNull(),
    originalTransactionId: uuid('original_transaction_id')
      .notNull()
      .references(() => transactions.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    description: text('description').notNull(),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    currencyCode: char('currency_code', { length: 3 }).notNull().default('BRL'),
    occurredOn: date('occurred_on', { mode: 'string' }).notNull(),
    financialAccountId: uuid('financial_account_id').references(() => financialAccounts.id, {
      onDelete: 'cascade',
    }),
    statementId: uuid('statement_id').references(() => statements.id, {
      onDelete: 'cascade',
    }),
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
  ],
);

export type FinancialAccountRecord = typeof financialAccounts.$inferSelect;
export type CreditCardRecord = typeof creditCards.$inferSelect;
export type StatementRecord = typeof statements.$inferSelect;
export type CategoryRecord = typeof categories.$inferSelect;
export type InstallmentPurchaseRecord = typeof installmentPurchases.$inferSelect;
export type TransactionRecord = typeof transactions.$inferSelect;
export type ExpenseAdjustmentRecord = typeof expenseAdjustments.$inferSelect;
