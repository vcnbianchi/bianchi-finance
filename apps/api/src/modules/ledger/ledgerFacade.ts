import type { DbExecutor } from '../../db/client.js';
import {
  LedgerHttpError,
  assertAccountOwned,
  assertCategoryOwned,
  reconcileStatementStatus,
} from './ledgerService.js';

export { LedgerHttpError };

/**
 * Public cross-module facade for validating Financial Account ownership without exposing Ledger internals (ADR-0002).
 */
export async function assertOwnedAccount(
  tx: DbExecutor,
  ownerUserId: string,
  accountId: string,
): Promise<void> {
  await assertAccountOwned(tx, accountId, ownerUserId);
}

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

/**
 * Public cross-module facade for reconciling Credit Card Statement status after shared amount/cancellation updates.
 */
export async function reconcileStatementStatusForOwner(
  tx: DbExecutor,
  statementId: string,
  ownerUserId: string,
): Promise<void> {
  await reconcileStatementStatus(tx, statementId, ownerUserId);
}
