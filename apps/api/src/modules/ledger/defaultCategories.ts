import { DEFAULT_CATEGORY_NAMES } from '@bianchi-finance/shared';
import type { DatabaseClient } from '../../db/client.js';
import { categories } from '../../db/schema.js';

export function normalizeCategoryName(name: string): string {
  return name.trim().toLowerCase();
}

export async function seedDefaultCategories(
  db: Pick<DatabaseClient['db'], 'insert'>,
  ownerUserId: string,
): Promise<void> {
  await db.insert(categories).values(
    DEFAULT_CATEGORY_NAMES.map((name) => ({
      ownerUserId,
      name,
      nameNormalized: normalizeCategoryName(name),
      isDefault: true,
    })),
  );
}
