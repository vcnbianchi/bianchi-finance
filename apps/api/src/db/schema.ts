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
  pgView,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    emailNormalized: text('email_normalized').notNull(),
    passwordHash: text('password_hash').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('users_email_normalized_uidx').on(table.emailNormalized),
    check('users_name_not_empty', sql`length(btrim(${table.name})) >= 2`),
    check(
      'users_email_normalized_valid',
      sql`${table.emailNormalized} = lower(btrim(${table.emailNormalized})) AND position('@' in ${table.emailNormalized}) > 1`,
    ),
    check('users_password_hash_argon2id', sql`${table.passwordHash} LIKE '$argon2id$%'`),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    csrfTokenHash: text('csrf_token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).defaultNow().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('sessions_token_hash_uidx').on(table.tokenHash),
    index('sessions_user_id_idx').on(table.userId),
    index('sessions_expires_at_idx').on(table.expiresAt),
    check('sessions_token_hash_sha256_len', sql`length(${table.tokenHash}) = 64`),
    check('sessions_csrf_hash_sha256_len', sql`length(${table.csrfTokenHash}) = 64`),
    check('sessions_expires_after_created', sql`${table.expiresAt} > ${table.createdAt}`),
  ],
);

export const financialAccounts = pgTable(
  'financial_accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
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
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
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
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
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
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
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
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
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
    ownerUserId: uuid('owner_user_id').references(() => users.id, { onDelete: 'set null' }),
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
    importedDocumentId: uuid('imported_document_id').references(() => importedDocuments.id, {
      onDelete: 'set null',
    }),
    splitRule: text('split_rule'),
    privateNotes: text('private_notes'),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelledByUserId: uuid('cancelled_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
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
    index('transactions_owner_cashflow_period_idx')
      .on(
        table.ownerUserId,
        sql`(EXTRACT(YEAR FROM ${table.occurredOn})::integer)`,
        sql`(EXTRACT(MONTH FROM ${table.occurredOn})::integer)`,
      )
      .where(sql`${table.type} IN ('income', 'expense')`),
    uniqueIndex('transactions_installment_purchase_number_uidx')
      .on(table.installmentPurchaseId, table.installmentNumber)
      .where(sql`${table.installmentPurchaseId} IS NOT NULL`),
    check('transactions_description_not_empty', sql`length(btrim(${table.description})) >= 1`),
    check('transactions_amount_positive', sql`${table.amountCents} > 0`),
    check('transactions_currency_brl', sql`${table.currencyCode} = 'BRL'`),
    check(
      'transactions_type_valid',
      sql`${table.type} IN ('income', 'expense', 'transfer', 'statement_payment')`,
    ),
    check(
      'transactions_owner_or_shared',
      sql`(${table.ownerUserId} IS NOT NULL OR ${table.splitRule} IS NOT NULL)`,
    ),
    check(
      'transactions_links_consistent',
      sql`(
        (${table.ownerUserId} IS NULL AND ${table.splitRule} IS NOT NULL AND ${table.type} IN ('income', 'expense') AND ${table.financialAccountId} IS NULL AND ${table.destinationFinancialAccountId} IS NULL AND ${table.statementId} IS NULL AND ${table.categoryId} IS NULL AND ${table.importedDocumentId} IS NULL AND ${table.privateNotes} IS NULL)
        OR (${table.ownerUserId} IS NOT NULL AND ${table.type} = 'income' AND ${table.financialAccountId} IS NOT NULL AND ${table.destinationFinancialAccountId} IS NULL AND ${table.statementId} IS NULL)
        OR (${table.ownerUserId} IS NOT NULL AND ${table.type} = 'expense' AND ${table.destinationFinancialAccountId} IS NULL AND ((${table.financialAccountId} IS NOT NULL AND ${table.statementId} IS NULL) OR (${table.financialAccountId} IS NULL AND ${table.statementId} IS NOT NULL)))
        OR (${table.ownerUserId} IS NOT NULL AND ${table.type} = 'transfer' AND ${table.financialAccountId} IS NOT NULL AND ${table.destinationFinancialAccountId} IS NOT NULL AND ${table.financialAccountId} <> ${table.destinationFinancialAccountId} AND ${table.statementId} IS NULL AND ${table.categoryId} IS NULL)
        OR (${table.ownerUserId} IS NOT NULL AND ${table.type} = 'statement_payment' AND ${table.financialAccountId} IS NOT NULL AND ${table.destinationFinancialAccountId} IS NULL AND ${table.statementId} IS NOT NULL AND ${table.categoryId} IS NULL)
      )`,
    ),
    check(
      'transactions_installment_fields_consistent',
      sql`(
        (${table.installmentPurchaseId} IS NULL AND ${table.installmentNumber} IS NULL AND ${table.totalInstallments} IS NULL)
        OR (
          ${table.installmentPurchaseId} IS NOT NULL
          AND ${table.type} = 'expense'
          AND ${table.statementId} IS NOT NULL
          AND ${table.financialAccountId} IS NULL
          AND ${table.totalInstallments} >= 2
          AND ${table.installmentNumber} BETWEEN 1 AND ${table.totalInstallments}
        )
      )`,
    ),
    check(
      'transactions_split_rule_valid',
      sql`(${table.splitRule} IS NULL OR (${table.splitRule} IN ('equal', 'fixed_amount', 'percentage') AND ${table.type} IN ('income', 'expense')))`,
    ),
    check(
      'transactions_private_notes_len',
      sql`(${table.privateNotes} IS NULL OR length(${table.privateNotes}) <= 1000)`,
    ),
    check(
      'transactions_cancelled_only_shared',
      sql`(${table.cancelledAt} IS NULL OR ${table.splitRule} IS NOT NULL)`,
    ),
    check(
      'transactions_cancellation_reason_len',
      sql`(${table.cancellationReason} IS NULL OR length(btrim(${table.cancellationReason})) BETWEEN 1 AND 500)`,
    ),
  ],
);

export const transactionShares = pgTable(
  'transaction_shares',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.id, { onDelete: 'cascade' }),
    ownerUserId: uuid('owner_user_id').references(() => users.id, { onDelete: 'set null' }),
    participantUserId: uuid('participant_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    invitedEmailNormalized: text('invited_email_normalized').notNull(),
    role: text('role').notNull(),
    visibilityScope: text('visibility_scope').notNull().default('full'),
    invitationStatus: text('invitation_status').notNull().default('pending'),
    shareAmountCents: bigint('share_amount_cents', { mode: 'number' }).notNull(),
    confirmedShareAmountCents: bigint('confirmed_share_amount_cents', { mode: 'number' }),
    refundedShareAmountCents: bigint('refunded_share_amount_cents', { mode: 'number' })
      .notNull()
      .default(0),
    sharePercentageBps: integer('share_percentage_bps'),
    currencyCode: char('currency_code', { length: 3 }).notNull().default('BRL'),
    categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'set null' }),
    privateNotes: text('private_notes'),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('transaction_shares_tx_email_uidx').on(
      table.transactionId,
      table.invitedEmailNormalized,
    ),
    uniqueIndex('transaction_shares_tx_participant_uidx')
      .on(table.transactionId, table.participantUserId)
      .where(sql`${table.participantUserId} IS NOT NULL`),
    uniqueIndex('transaction_shares_tx_owner_role_uidx')
      .on(table.transactionId)
      .where(sql`${table.role} = 'owner'`),
    index('transaction_shares_participant_status_idx').on(
      table.participantUserId,
      table.invitationStatus,
    ),
    index('transaction_shares_invited_email_unlinked_idx')
      .on(table.invitedEmailNormalized)
      .where(sql`${table.participantUserId} IS NULL`),
    index('transaction_shares_owner_idx').on(table.ownerUserId),
    check('transaction_shares_role_valid', sql`${table.role} IN ('owner', 'editor', 'viewer')`),
    check(
      'transaction_shares_visibility_valid',
      sql`${table.visibilityScope} IN ('full', 'restricted')`,
    ),
    check(
      'transaction_shares_visibility_by_role',
      sql`(${table.role} = 'viewer' OR ${table.visibilityScope} = 'full')`,
    ),
    check(
      'transaction_shares_status_valid',
      sql`${table.invitationStatus} IN ('accepted', 'pending', 'declined', 'pending_reconfirmation')`,
    ),
    check(
      'transaction_shares_owner_accepted',
      sql`(
        ${table.role} <> 'owner'
        OR (${table.ownerUserId} IS NULL AND ${table.participantUserId} IS NULL AND ${table.invitationStatus} = 'accepted')
        OR (${table.invitationStatus} IN ('accepted', 'pending_reconfirmation') AND ${table.participantUserId} = ${table.ownerUserId})
      )`,
    ),
    check('transaction_shares_amount_positive', sql`${table.shareAmountCents} > 0`),
    check(
      'transaction_shares_confirmed_amount_positive',
      sql`(${table.confirmedShareAmountCents} IS NULL OR ${table.confirmedShareAmountCents} > 0)`,
    ),
    check(
      'transaction_shares_refunded_amount_range',
      sql`${table.refundedShareAmountCents} >= 0 AND ${table.refundedShareAmountCents} <= ${table.shareAmountCents}`,
    ),
    check('transaction_shares_currency_brl', sql`${table.currencyCode} = 'BRL'`),
    check(
      'transaction_shares_percentage_bps_valid',
      sql`(${table.sharePercentageBps} IS NULL OR ${table.sharePercentageBps} BETWEEN 1 AND 9999)`,
    ),
    check(
      'transaction_shares_email_valid',
      sql`${table.invitedEmailNormalized} = lower(btrim(${table.invitedEmailNormalized})) AND position('@' in ${table.invitedEmailNormalized}) > 1`,
    ),
    check(
      'transaction_shares_notes_len',
      sql`(${table.privateNotes} IS NULL OR length(${table.privateNotes}) <= 1000)`,
    ),
  ],
);

export interface StoredAuditShareDiff {
  shareId: string;
  participantUserId: string | null;
  displayName: string;
  invitedEmail?: string;
  role: 'owner' | 'editor' | 'viewer';
  visibilityScope: 'full' | 'restricted';
  shareAmountCentsBefore: number | null;
  shareAmountCentsAfter: number | null;
  sharePercentageBpsBefore?: number | null;
  sharePercentageBpsAfter?: number | null;
  statusBefore?: 'accepted' | 'pending' | 'declined' | 'pending_reconfirmation' | 'removed' | null;
  statusAfter?: 'accepted' | 'pending' | 'declined' | 'pending_reconfirmation' | 'removed' | null;
}

export interface StoredAuditChanges {
  description?: { before: string; after: string };
  occurredOn?: { before: string; after: string };
  totalAmountCents?: { before: number; after: number };
  splitRule?: { before: 'equal' | 'fixed_amount' | 'percentage'; after: 'equal' | 'fixed_amount' | 'percentage' };
  shares?: StoredAuditShareDiff[];
  removedParticipant?: {
    shareId: string;
    participantUserId: string | null;
    displayName: string;
    shareAmountCentsBefore: number;
  };
  cancelled?: {
    before: boolean;
    after: boolean;
    reason?: string | null;
  };
  ownerPrivate?: {
    categoryId?: { before: string | null; after: string | null };
    financialAccountId?: { before: string | null; after: string | null };
    statementId?: { before: string | null; after: string | null };
    importedDocumentId?: { before: string | null; after: string | null };
    privateNotesChanged?: boolean;
  };
}

export const auditEntries = pgTable(
  'audit_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id').notNull(),
    transactionId: uuid('transaction_id').references(() => transactions.id, {
      onDelete: 'cascade',
    }),
    actorUserId: uuid('actor_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    action: text('action').notNull(),
    changes: jsonb('changes').$type<StoredAuditChanges>().notNull().default(sql`'{}'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('audit_entries_transaction_created_idx').on(table.transactionId, table.createdAt),
    index('audit_entries_entity_created_idx').on(table.entityType, table.entityId, table.createdAt),
    index('audit_entries_actor_idx').on(table.actorUserId),
    check(
      'audit_entries_entity_type_valid',
      sql`${table.entityType} IN ('transaction', 'import_batch')`,
    ),
    check(
      'audit_entries_action_valid',
      sql`${table.action} IN (
        'transaction_shared',
        'share_accepted',
        'share_declined',
        'shared_updated',
        'share_reconfirmed',
        'participant_removed',
        'shared_cancelled',
        'refund_applied',
        'imported_transaction_created',
        'imported_transaction_updated'
      )`,
    ),
  ],
);

export const settlements = pgTable(
  'settlements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    payerUserId: uuid('payer_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    receiverUserId: uuid('receiver_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    transactionId: uuid('transaction_id').references(() => transactions.id, {
      onDelete: 'set null',
    }),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    currencyCode: char('currency_code', { length: 3 }).notNull().default('BRL'),
    payerFinancialAccountId: uuid('payer_financial_account_id').references(
      () => financialAccounts.id,
      { onDelete: 'set null' },
    ),
    receiverFinancialAccountId: uuid('receiver_financial_account_id').references(
      () => financialAccounts.id,
      { onDelete: 'set null' },
    ),
    settledOn: date('settled_on', { mode: 'string' }).notNull(),
    notes: text('notes'),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('settlements_payer_idx').on(table.payerUserId, table.settledOn),
    index('settlements_receiver_idx').on(table.receiverUserId, table.settledOn),
    index('settlements_transaction_idx')
      .on(table.transactionId)
      .where(sql`${table.transactionId} IS NOT NULL`),
    check('settlements_amount_positive', sql`${table.amountCents} > 0`),
    check('settlements_currency_brl', sql`${table.currencyCode} = 'BRL'`),
    check(
      'settlements_distinct_parties',
      sql`(${table.payerUserId} IS NULL OR ${table.receiverUserId} IS NULL OR ${table.payerUserId} <> ${table.receiverUserId})`,
    ),
    check(
      'settlements_at_least_one_party',
      sql`(${table.payerUserId} IS NOT NULL OR ${table.receiverUserId} IS NOT NULL)`,
    ),
    check(
      'settlements_notes_len',
      sql`(${table.notes} IS NULL OR length(${table.notes}) <= 500)`,
    ),
  ],
);

export const expenseAdjustments = pgTable(
  'expense_adjustments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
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
    check('expense_adjustments_kind_valid', sql`${table.kind} IN ('refund', 'reimbursement')`),
    check(
      'expense_adjustments_description_not_empty',
      sql`length(btrim(${table.description})) BETWEEN 1 AND 200`,
    ),
    check('expense_adjustments_amount_positive', sql`${table.amountCents} > 0`),
    check('expense_adjustments_currency_brl', sql`${table.currencyCode} = 'BRL'`),
    check(
      'expense_adjustments_destination_valid',
      sql`(
        (${table.kind} = 'reimbursement' AND ${table.financialAccountId} IS NOT NULL AND ${table.statementId} IS NULL)
        OR (
          ${table.kind} = 'refund'
          AND (
            (${table.financialAccountId} IS NOT NULL AND ${table.statementId} IS NULL)
            OR (${table.financialAccountId} IS NULL AND ${table.statementId} IS NOT NULL)
          )
        )
      )`,
    ),
  ],
);

export const importedDocuments = pgTable(
  'imported_documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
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
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    importedDocumentId: uuid('imported_document_id')
      .notNull()
      .references(() => importedDocuments.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('processing'),
    isDuplicateDocument: boolean('is_duplicate_document').notNull().default(false),
    duplicateOfDocumentId: uuid('duplicate_of_document_id').references(
      () => importedDocuments.id,
      { onDelete: 'set null' },
    ),
    defaultFinancialAccountId: uuid('default_financial_account_id').references(
      () => financialAccounts.id,
      { onDelete: 'set null' },
    ),
    defaultCreditCardId: uuid('default_credit_card_id').references(() => creditCards.id, {
      onDelete: 'set null',
    }),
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
    check(
      'import_batches_status_valid',
      sql`${table.status} IN ('processing', 'ready_for_review', 'confirmed', 'cancelled', 'failed')`,
    ),
    check(
      'import_batches_default_destination_exclusive',
      sql`NOT (${table.defaultFinancialAccountId} IS NOT NULL AND ${table.defaultCreditCardId} IS NOT NULL)`,
    ),
    check(
      'import_batches_confirmed_has_idempotency',
      sql`(${table.status} <> 'confirmed' OR (${table.idempotencyKey} IS NOT NULL AND length(btrim(${table.idempotencyKey})) >= 8 AND ${table.confirmedAt} IS NOT NULL))`,
    ),
  ],
);

export const importBatchItems = pgTable(
  'import_batch_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    importBatchId: uuid('import_batch_id')
      .notNull()
      .references(() => importBatches.id, { onDelete: 'cascade' }),
    ownerUserId: uuid('owner_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    lineOrder: integer('line_order').notNull(),
    type: text('type').notNull(),
    description: text('description').notNull(),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
    currencyCode: char('currency_code', { length: 3 }).notNull().default('BRL'),
    occurredOn: date('occurred_on', { mode: 'string' }).notNull(),
    financialAccountId: uuid('financial_account_id').references(() => financialAccounts.id, {
      onDelete: 'set null',
    }),
    creditCardId: uuid('credit_card_id').references(() => creditCards.id, {
      onDelete: 'set null',
    }),
    categoryId: uuid('category_id').references(() => categories.id, {
      onDelete: 'set null',
    }),
    possibleDuplicate: boolean('possible_duplicate').notNull().default(false),
    candidateTransactionId: uuid('candidate_transaction_id').references(() => transactions.id, {
      onDelete: 'set null',
    }),
    action: text('action').notNull().default('import'),
    linkedTransactionId: uuid('linked_transaction_id').references(() => transactions.id, {
      onDelete: 'set null',
    }),
    createdTransactionId: uuid('created_transaction_id').references(() => transactions.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('import_batch_items_batch_order_uidx').on(table.importBatchId, table.lineOrder),
    index('import_batch_items_batch_idx').on(table.importBatchId),
    index('import_batch_items_owner_idx').on(table.ownerUserId),
    check('import_batch_items_line_order_positive', sql`${table.lineOrder} >= 1`),
    check('import_batch_items_type_valid', sql`${table.type} IN ('income', 'expense')`),
    check(
      'import_batch_items_description_valid',
      sql`length(btrim(${table.description})) BETWEEN 1 AND 200`,
    ),
    check('import_batch_items_amount_positive', sql`${table.amountCents} > 0`),
    check('import_batch_items_currency_brl', sql`${table.currencyCode} = 'BRL'`),
    check(
      'import_batch_items_action_valid',
      sql`${table.action} IN ('import', 'ignore', 'link')`,
    ),
    check(
      'import_batch_items_destination_exclusive',
      sql`NOT (${table.financialAccountId} IS NOT NULL AND ${table.creditCardId} IS NOT NULL)`,
    ),
    check(
      'import_batch_items_income_no_card',
      sql`NOT (${table.type} = 'income' AND ${table.creditCardId} IS NOT NULL)`,
    ),
  ],
);

export const accountBalancesView = pgView('v_account_balances', {
  financialAccountId: uuid('financial_account_id').notNull(),
  ownerUserId: uuid('owner_user_id').notNull(),
  name: text('name').notNull(),
  type: text('type').notNull(),
  bankCode: text('bank_code').notNull(),
  initialBalanceCents: bigint('initial_balance_cents', { mode: 'number' }).notNull(),
  currentBalanceCents: bigint('current_balance_cents', { mode: 'number' }).notNull(),
  currencyCode: char('currency_code', { length: 3 }).notNull(),
  archivedAt: timestamp('archived_at', { withTimezone: true }),
}).as(sql`
  SELECT
    fa.id AS financial_account_id,
    fa.owner_user_id,
    fa.name,
    fa.type,
    fa.bank_code,
    fa.initial_balance_cents,
    (fa.initial_balance_cents + COALESCE(flows.delta_cents, 0))::bigint AS current_balance_cents,
    fa.currency_code,
    fa.archived_at
  FROM financial_accounts fa
  LEFT JOIN (
    SELECT
      owner_user_id,
      account_id,
      SUM(delta_cents)::bigint AS delta_cents
    FROM (
      SELECT
        owner_user_id,
        financial_account_id AS account_id,
        CASE
          WHEN type = 'income' THEN amount_cents
          WHEN type IN ('expense', 'transfer', 'statement_payment') THEN -amount_cents
          ELSE 0
        END AS delta_cents
      FROM transactions
      WHERE financial_account_id IS NOT NULL
        AND cancelled_at IS NULL
      UNION ALL
      SELECT
        owner_user_id,
        destination_financial_account_id AS account_id,
        amount_cents AS delta_cents
      FROM transactions
      WHERE type = 'transfer'
        AND destination_financial_account_id IS NOT NULL
        AND cancelled_at IS NULL
      UNION ALL
      SELECT
        payer_user_id AS owner_user_id,
        payer_financial_account_id AS account_id,
        -amount_cents AS delta_cents
      FROM settlements
      WHERE payer_user_id IS NOT NULL
        AND payer_financial_account_id IS NOT NULL
      UNION ALL
      SELECT
        receiver_user_id AS owner_user_id,
        receiver_financial_account_id AS account_id,
        amount_cents AS delta_cents
      FROM settlements
      WHERE receiver_user_id IS NOT NULL
        AND receiver_financial_account_id IS NOT NULL
      UNION ALL
      SELECT
        ea.owner_user_id,
        ea.financial_account_id AS account_id,
        ea.amount_cents AS delta_cents
      FROM expense_adjustments ea
      INNER JOIN transactions t
        ON t.id = ea.original_transaction_id
      WHERE ea.financial_account_id IS NOT NULL
        AND t.cancelled_at IS NULL
    ) raw_flows
    GROUP BY owner_user_id, account_id
  ) flows
    ON flows.account_id = fa.id
   AND flows.owner_user_id = fa.owner_user_id
`);

export const effectivePersonalTransactionsView = pgView('v_effective_personal_transactions', {
  ownerUserId: uuid('owner_user_id').notNull(),
  occurredOn: date('occurred_on', { mode: 'string' }).notNull(),
  type: text('type').notNull(),
  categoryId: uuid('category_id'),
  effectiveAmountCents: bigint('effective_amount_cents', { mode: 'number' }).notNull(),
}).as(sql`
  -- Private (non-shared) transactions belong 100% to their Owner, net of any linked Refunds & Reimbursements.
  SELECT
    t.owner_user_id,
    t.occurred_on,
    t.type,
    t.category_id,
    CASE
      WHEN t.type = 'expense' THEN GREATEST(
        0,
        t.amount_cents - COALESCE((
          SELECT SUM(ea.amount_cents)
          FROM expense_adjustments ea
          WHERE ea.original_transaction_id = t.id
        ), 0)
      )::bigint
      ELSE t.amount_cents::bigint
    END AS effective_amount_cents
  FROM transactions t
  WHERE t.owner_user_id IS NOT NULL
    AND t.type IN ('income', 'expense')
    AND t.cancelled_at IS NULL
    AND t.split_rule IS NULL
  UNION ALL
  -- Shared transactions: Owner's effective personal share = net transaction amount (after refunds & owner reimbursements)
  -- minus net confirmed non-owner shares (after proportional participant refunds).
  SELECT
    t.owner_user_id,
    t.occurred_on,
    t.type,
    t.category_id,
    CASE
      WHEN t.type = 'expense' THEN GREATEST(
        0,
        t.amount_cents
        - COALESCE((
          SELECT SUM(ea.amount_cents)
          FROM expense_adjustments ea
          WHERE ea.original_transaction_id = t.id
        ), 0)
        - COALESCE((
          SELECT SUM(GREATEST(0, gs.confirmed_share_amount_cents - gs.refunded_share_amount_cents))
          FROM transaction_shares gs
          WHERE gs.transaction_id = t.id
            AND gs.role <> 'owner'
            AND gs.invitation_status IN ('accepted', 'pending_reconfirmation')
            AND gs.confirmed_share_amount_cents IS NOT NULL
        ), 0)
      )::bigint
      ELSE GREATEST(
        0,
        t.amount_cents
        - COALESCE((
          SELECT SUM(gs.confirmed_share_amount_cents)
          FROM transaction_shares gs
          WHERE gs.transaction_id = t.id
            AND gs.role <> 'owner'
            AND gs.invitation_status IN ('accepted', 'pending_reconfirmation')
            AND gs.confirmed_share_amount_cents IS NOT NULL
        ), 0)
      )::bigint
    END AS effective_amount_cents
  FROM transactions t
  WHERE t.owner_user_id IS NOT NULL
    AND t.type IN ('income', 'expense')
    AND t.cancelled_at IS NULL
    AND t.split_rule IS NOT NULL
  UNION ALL
  -- Shared transactions: Non-owner participant's confirmed individual share net of proportional refunds.
  SELECT
    ts.participant_user_id AS owner_user_id,
    t.occurred_on,
    t.type,
    ts.category_id,
    GREATEST(0, ts.confirmed_share_amount_cents - ts.refunded_share_amount_cents)::bigint AS effective_amount_cents
  FROM transaction_shares ts
  INNER JOIN transactions t
    ON t.id = ts.transaction_id
  WHERE t.type IN ('income', 'expense')
    AND t.cancelled_at IS NULL
    AND t.split_rule IS NOT NULL
    AND ts.role <> 'owner'
    AND ts.participant_user_id IS NOT NULL
    AND ts.invitation_status IN ('accepted', 'pending_reconfirmation')
    AND ts.confirmed_share_amount_cents IS NOT NULL
`);

export const monthlyCashflowSummaryView = pgView('v_monthly_cashflow_summary', {
  ownerUserId: uuid('owner_user_id').notNull(),
  referenceYear: integer('reference_year').notNull(),
  referenceMonth: integer('reference_month').notNull(),
  totalIncomeCents: bigint('total_income_cents', { mode: 'number' }).notNull(),
  totalExpenseCents: bigint('total_expense_cents', { mode: 'number' }).notNull(),
  netBalanceCents: bigint('net_balance_cents', { mode: 'number' }).notNull(),
}).as(sql`
  SELECT
    effective.owner_user_id,
    EXTRACT(YEAR FROM effective.occurred_on)::integer AS reference_year,
    EXTRACT(MONTH FROM effective.occurred_on)::integer AS reference_month,
    COALESCE(SUM(effective.effective_amount_cents) FILTER (WHERE effective.type = 'income'), 0)::bigint AS total_income_cents,
    COALESCE(SUM(effective.effective_amount_cents) FILTER (WHERE effective.type = 'expense'), 0)::bigint AS total_expense_cents,
    (
      COALESCE(SUM(effective.effective_amount_cents) FILTER (WHERE effective.type = 'income'), 0)
      - COALESCE(SUM(effective.effective_amount_cents) FILTER (WHERE effective.type = 'expense'), 0)
    )::bigint AS net_balance_cents
  FROM v_effective_personal_transactions effective
  GROUP BY
    effective.owner_user_id,
    EXTRACT(YEAR FROM effective.occurred_on)::integer,
    EXTRACT(MONTH FROM effective.occurred_on)::integer
`);

export const monthlyExpensesByCategoryView = pgView('v_monthly_expenses_by_category', {
  ownerUserId: uuid('owner_user_id').notNull(),
  referenceYear: integer('reference_year').notNull(),
  referenceMonth: integer('reference_month').notNull(),
  categoryId: uuid('category_id'),
  categoryName: text('category_name').notNull(),
  totalExpenseCents: bigint('total_expense_cents', { mode: 'number' }).notNull(),
  transactionCount: integer('transaction_count').notNull(),
}).as(sql`
  SELECT
    effective.owner_user_id,
    EXTRACT(YEAR FROM effective.occurred_on)::integer AS reference_year,
    EXTRACT(MONTH FROM effective.occurred_on)::integer AS reference_month,
    effective.category_id,
    COALESCE(c.name, 'Sem categoria') AS category_name,
    SUM(effective.effective_amount_cents)::bigint AS total_expense_cents,
    COUNT(*)::integer AS transaction_count
  FROM v_effective_personal_transactions effective
  LEFT JOIN categories c
    ON c.id = effective.category_id
   AND c.owner_user_id = effective.owner_user_id
  WHERE effective.type = 'expense'
    AND effective.effective_amount_cents > 0
  GROUP BY
    effective.owner_user_id,
    EXTRACT(YEAR FROM effective.occurred_on)::integer,
    EXTRACT(MONTH FROM effective.occurred_on)::integer,
    effective.category_id,
    COALESCE(c.name, 'Sem categoria')
`);

export const participantBalancesView = pgView('v_participant_balances', {
  userId: uuid('user_id').notNull(),
  counterpartyUserId: uuid('counterparty_user_id').notNull(),
  counterpartyName: text('counterparty_name').notNull(),
  netBalanceCents: bigint('net_balance_cents', { mode: 'number' }).notNull(),
}).as(sql`
  SELECT
    ledger.user_id,
    ledger.counterparty_user_id,
    COALESCE(u.name, 'Usuário removido') AS counterparty_name,
    SUM(ledger.delta_cents)::bigint AS net_balance_cents
  FROM (
    -- Shared expense: guest owes owner their confirmed share net of proportional refunds.
    -- Shared income: owner owes guest their confirmed share.
    SELECT
      t.owner_user_id AS user_id,
      ts.participant_user_id AS counterparty_user_id,
      CASE
        WHEN t.type = 'expense' THEN GREATEST(0, ts.confirmed_share_amount_cents - ts.refunded_share_amount_cents)
        WHEN t.type = 'income' THEN -ts.confirmed_share_amount_cents
        ELSE 0
      END::bigint AS delta_cents
    FROM transaction_shares ts
    INNER JOIN transactions t
      ON t.id = ts.transaction_id
    WHERE t.owner_user_id IS NOT NULL
      AND t.cancelled_at IS NULL
      AND t.split_rule IS NOT NULL
      AND t.type IN ('income', 'expense')
      AND ts.role <> 'owner'
      AND ts.participant_user_id IS NOT NULL
      AND ts.invitation_status IN ('accepted', 'pending_reconfirmation')
      AND ts.confirmed_share_amount_cents IS NOT NULL
    UNION ALL
    SELECT
      ts.participant_user_id AS user_id,
      t.owner_user_id AS counterparty_user_id,
      CASE
        WHEN t.type = 'expense' THEN -GREATEST(0, ts.confirmed_share_amount_cents - ts.refunded_share_amount_cents)
        WHEN t.type = 'income' THEN ts.confirmed_share_amount_cents
        ELSE 0
      END::bigint AS delta_cents
    FROM transaction_shares ts
    INNER JOIN transactions t
      ON t.id = ts.transaction_id
    WHERE t.owner_user_id IS NOT NULL
      AND t.cancelled_at IS NULL
      AND t.split_rule IS NOT NULL
      AND t.type IN ('income', 'expense')
      AND ts.role <> 'owner'
      AND ts.participant_user_id IS NOT NULL
      AND ts.invitation_status IN ('accepted', 'pending_reconfirmation')
      AND ts.confirmed_share_amount_cents IS NOT NULL
    UNION ALL
    -- Settlement: payer pays receiver (+ for payer, - for receiver).
    SELECT
      s.payer_user_id AS user_id,
      s.receiver_user_id AS counterparty_user_id,
      s.amount_cents::bigint AS delta_cents
    FROM settlements s
    WHERE s.payer_user_id IS NOT NULL
      AND s.receiver_user_id IS NOT NULL
    UNION ALL
    SELECT
      s.receiver_user_id AS user_id,
      s.payer_user_id AS counterparty_user_id,
      (-s.amount_cents)::bigint AS delta_cents
    FROM settlements s
    WHERE s.payer_user_id IS NOT NULL
      AND s.receiver_user_id IS NOT NULL
  ) ledger
  LEFT JOIN users u
    ON u.id = ledger.counterparty_user_id
  GROUP BY
    ledger.user_id,
    ledger.counterparty_user_id,
    COALESCE(u.name, 'Usuário removido')
`);

export const statementSummariesView = pgView('v_statement_summaries', {
  statementId: uuid('statement_id').notNull(),
  ownerUserId: uuid('owner_user_id').notNull(),
  creditCardId: uuid('credit_card_id').notNull(),
  creditCardName: text('credit_card_name').notNull(),
  creditCardBrand: text('credit_card_brand').notNull(),
  creditCardArchivedAt: timestamp('credit_card_archived_at', { withTimezone: true }),
  referenceYear: integer('reference_year').notNull(),
  referenceMonth: integer('reference_month').notNull(),
  closingDate: date('closing_date', { mode: 'string' }).notNull(),
  dueDate: date('due_date', { mode: 'string' }).notNull(),
  status: text('status').notNull(),
  totalExpensesCents: bigint('total_expenses_cents', { mode: 'number' }).notNull(),
  refundCreditsCents: bigint('refund_credits_cents', { mode: 'number' }).notNull(),
  paidAmountCents: bigint('paid_amount_cents', { mode: 'number' }).notNull(),
  remainingBalanceCents: bigint('remaining_balance_cents', { mode: 'number' }).notNull(),
}).as(sql`
  SELECT
    s.id AS statement_id,
    s.owner_user_id,
    s.credit_card_id,
    cc.name AS credit_card_name,
    cc.brand AS credit_card_brand,
    cc.archived_at AS credit_card_archived_at,
    s.reference_year,
    s.reference_month,
    s.closing_date,
    s.due_date,
    CASE
      WHEN COALESCE(SUM(t.amount_cents) FILTER (WHERE t.type = 'expense'), 0) > 0
        AND (
          COALESCE(SUM(t.amount_cents) FILTER (WHERE t.type = 'statement_payment'), 0)
          + COALESCE(ref.refund_credits_cents, 0)
        ) >= COALESCE(SUM(t.amount_cents) FILTER (WHERE t.type = 'expense'), 0)
        THEN 'paid'
      WHEN (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date > s.closing_date
        THEN 'closed'
      ELSE 'open'
    END AS status,
    COALESCE(SUM(t.amount_cents) FILTER (WHERE t.type = 'expense'), 0)::bigint AS total_expenses_cents,
    COALESCE(ref.refund_credits_cents, 0)::bigint AS refund_credits_cents,
    COALESCE(SUM(t.amount_cents) FILTER (WHERE t.type = 'statement_payment'), 0)::bigint AS paid_amount_cents,
    (
      COALESCE(SUM(t.amount_cents) FILTER (WHERE t.type = 'expense'), 0)
      - COALESCE(SUM(t.amount_cents) FILTER (WHERE t.type = 'statement_payment'), 0)
      - COALESCE(ref.refund_credits_cents, 0)
    )::bigint AS remaining_balance_cents
  FROM statements s
  INNER JOIN credit_cards cc
    ON cc.id = s.credit_card_id
   AND cc.owner_user_id = s.owner_user_id
  LEFT JOIN transactions t
    ON t.statement_id = s.id
   AND t.owner_user_id = s.owner_user_id
   AND t.cancelled_at IS NULL
  LEFT JOIN (
    SELECT
      ea.statement_id,
      ea.owner_user_id,
      SUM(ea.amount_cents)::bigint AS refund_credits_cents
    FROM expense_adjustments ea
    INNER JOIN transactions orig
      ON orig.id = ea.original_transaction_id
    WHERE ea.kind = 'refund'
      AND ea.statement_id IS NOT NULL
      AND orig.cancelled_at IS NULL
    GROUP BY ea.statement_id, ea.owner_user_id
  ) ref
    ON ref.statement_id = s.id
   AND ref.owner_user_id = s.owner_user_id
  GROUP BY
    s.id,
    s.owner_user_id,
    s.credit_card_id,
    cc.name,
    cc.brand,
    cc.archived_at,
    s.reference_year,
    s.reference_month,
    s.closing_date,
    s.due_date,
    ref.refund_credits_cents
`);

export type UserRecord = typeof users.$inferSelect;
export type SessionRecord = typeof sessions.$inferSelect;
export type FinancialAccountRecord = typeof financialAccounts.$inferSelect;
export type CreditCardRecord = typeof creditCards.$inferSelect;
export type StatementRecord = typeof statements.$inferSelect;
export type CategoryRecord = typeof categories.$inferSelect;
export type InstallmentPurchaseRecord = typeof installmentPurchases.$inferSelect;
export type TransactionRecord = typeof transactions.$inferSelect;
export type TransactionShareRecord = typeof transactionShares.$inferSelect;
export type AuditEntryRecord = typeof auditEntries.$inferSelect;
export type SettlementRecord = typeof settlements.$inferSelect;
export type ExpenseAdjustmentRecord = typeof expenseAdjustments.$inferSelect;
export type ImportedDocumentRecord = typeof importedDocuments.$inferSelect;
export type ImportBatchRecord = typeof importBatches.$inferSelect;
export type ImportBatchItemRecord = typeof importBatchItems.$inferSelect;
