import type { DbExecutor } from '../../db/client.js';
import { LedgerHttpError, assertCategoryOwned } from './ledgerService.js';

export { LedgerHttpError };

/**
 * Public cross-module facade for validating Category ownership without exposing Ledger internals (ADR-0002).
 */
export async function assertOwnedCategory(
  tx: DbExecutor,
  ownerUserId: string,
  categoryId: string,
): Promise<void> {
  await assertCategoryOwned(tx, categoryId, ownerUserId);
}
