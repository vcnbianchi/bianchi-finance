import { sql } from 'drizzle-orm';
import {
  bigint,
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

export const transactionShares = pgTable(
  'transaction_shares',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    transactionId: uuid('transaction_id').notNull(),
    ownerUserId: uuid('owner_user_id'),
    participantUserId: uuid('participant_user_id'),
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
    categoryId: uuid('category_id'),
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

export const settlements = pgTable(
  'settlements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    payerUserId: uuid('payer_user_id'),
    receiverUserId: uuid('receiver_user_id'),
    transactionId: uuid('transaction_id'),
    amountCents: bigint('amount_cents', { mode: 'number' }).notNull(),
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

export type TransactionShareRecord = typeof transactionShares.$inferSelect;
export type SettlementRecord = typeof settlements.$inferSelect;
