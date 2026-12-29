import { sql } from 'drizzle-orm';
import { char, check, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    ownerUserId: uuid('owner_user_id').notNull(),
    scope: text('scope').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    requestHash: char('request_hash', { length: 64 }).notNull(),
    responseStatus: integer('response_status').notNull(),
    responseBody: jsonb('response_body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex('idempotency_keys_owner_scope_key_uidx').on(table.ownerUserId, table.scope, table.idempotencyKey),
    index('idempotency_keys_expires_at_idx').on(table.expiresAt),
    check('idempotency_keys_key_len', sql`length(${table.idempotencyKey}) BETWEEN 8 AND 128`),
    check('idempotency_keys_request_hash_len', sql`length(${table.requestHash}) = 64`),
    check('idempotency_keys_status_valid', sql`${table.responseStatus} BETWEEN 200 AND 299`),
    check('idempotency_keys_expires_after_created', sql`${table.expiresAt} > ${table.createdAt}`),
  ],
);

export type IdempotencyKeyRecord = typeof idempotencyKeys.$inferSelect;
