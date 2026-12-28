import { sql } from 'drizzle-orm';
import { check, index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { StoredAuditChanges } from '../domain/entities/auditEntry.js';

export type { StoredAuditChanges, StoredAuditShareDiff } from '../domain/entities/auditEntry.js';

export const auditEntries = pgTable(
  'audit_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id').notNull(),
    transactionId: uuid('transaction_id'),
    actorUserId: uuid('actor_user_id'),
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

export type AuditEntryRecord = typeof auditEntries.$inferSelect;
