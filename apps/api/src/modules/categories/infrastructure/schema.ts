import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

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

export type CategoryRecord = typeof categories.$inferSelect;
