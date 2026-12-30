-- Issue #23 / ADR-0017: PostgreSQL Row-Level Security (RLS) as defense in depth.
-- Protects all 14 private and shared domain tables (+ idempotency_keys) with ENABLE + FORCE ROW LEVEL SECURITY.
--
-- Transaction-scoped session variables (set via SELECT set_config(..., true) / SET LOCAL):
--   app.current_user_id : UUID of the authenticated user for the current transaction (fail-closed when absent)
--   app.rls_bypass      : 'on' strictly inside auditable internal system transactions (DP-03 cleanup, expired
--                         idempotency cleanup, post-verification pending invitation linking, LGPD account deletion)

CREATE OR REPLACE FUNCTION "public"."app_current_user_id"()
RETURNS uuid
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  raw_value text;
BEGIN
  raw_value := NULLIF(btrim(current_setting('app.current_user_id', true)), '');
  IF raw_value IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN raw_value::uuid;
EXCEPTION
  WHEN invalid_text_representation THEN
    RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."app_is_system_context"()
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT current_setting('app.rls_bypass', true) = 'on';
$$;
--> statement-breakpoint
-- SECURITY DEFINER helpers break mutual policy recursion (42P17) between transactions, transaction_shares,
-- expense_adjustments, and audit while remaining strictly scoped to public.app_current_user_id().
CREATE OR REPLACE FUNCTION "public"."app_user_has_transaction_access"(target_transaction_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  current_uid uuid;
BEGIN
  IF target_transaction_id IS NULL THEN
    RETURN FALSE;
  END IF;
  IF public.app_is_system_context() THEN
    RETURN TRUE;
  END IF;
  current_uid := public.app_current_user_id();
  IF current_uid IS NULL THEN
    RETURN FALSE;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.transactions t
    WHERE t.id = target_transaction_id
      AND t.owner_user_id = current_uid
  ) OR EXISTS (
    SELECT 1
    FROM public.transaction_shares ts
    WHERE ts.transaction_id = target_transaction_id
      AND (ts.owner_user_id = current_uid OR ts.participant_user_id = current_uid)
  );
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."app_user_owns_import_batch"(target_batch_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  current_uid uuid;
BEGIN
  IF target_batch_id IS NULL THEN
    RETURN FALSE;
  END IF;
  IF public.app_is_system_context() THEN
    RETURN TRUE;
  END IF;
  current_uid := public.app_current_user_id();
  IF current_uid IS NULL THEN
    RETURN FALSE;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.import_batches b
    WHERE b.id = target_batch_id
      AND b.owner_user_id = current_uid
  );
END;
$$;
--> statement-breakpoint
-- ============================================================================
-- 1. Strictly private owner-scoped tables (9 tables)
-- ============================================================================
ALTER TABLE "public"."accounts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."accounts" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "accounts_owner_isolation" ON "public"."accounts";
--> statement-breakpoint
CREATE POLICY "accounts_owner_isolation" ON "public"."accounts"
  FOR ALL
  USING (public.app_is_system_context() OR owner_user_id = public.app_current_user_id())
  WITH CHECK (public.app_is_system_context() OR owner_user_id = public.app_current_user_id());
--> statement-breakpoint
ALTER TABLE "public"."cards" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."cards" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "cards_owner_isolation" ON "public"."cards";
--> statement-breakpoint
CREATE POLICY "cards_owner_isolation" ON "public"."cards"
  FOR ALL
  USING (public.app_is_system_context() OR owner_user_id = public.app_current_user_id())
  WITH CHECK (public.app_is_system_context() OR owner_user_id = public.app_current_user_id());
--> statement-breakpoint
ALTER TABLE "public"."statements" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."statements" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "statements_owner_isolation" ON "public"."statements";
--> statement-breakpoint
CREATE POLICY "statements_owner_isolation" ON "public"."statements"
  FOR ALL
  USING (public.app_is_system_context() OR owner_user_id = public.app_current_user_id())
  WITH CHECK (public.app_is_system_context() OR owner_user_id = public.app_current_user_id());
--> statement-breakpoint
ALTER TABLE "public"."categories" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."categories" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "categories_owner_isolation" ON "public"."categories";
--> statement-breakpoint
CREATE POLICY "categories_owner_isolation" ON "public"."categories"
  FOR ALL
  USING (public.app_is_system_context() OR owner_user_id = public.app_current_user_id())
  WITH CHECK (public.app_is_system_context() OR owner_user_id = public.app_current_user_id());
--> statement-breakpoint
ALTER TABLE "public"."installment_purchases" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."installment_purchases" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "installment_purchases_owner_isolation" ON "public"."installment_purchases";
--> statement-breakpoint
CREATE POLICY "installment_purchases_owner_isolation" ON "public"."installment_purchases"
  FOR ALL
  USING (public.app_is_system_context() OR owner_user_id = public.app_current_user_id())
  WITH CHECK (public.app_is_system_context() OR owner_user_id = public.app_current_user_id());
--> statement-breakpoint
ALTER TABLE "public"."imported_documents" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."imported_documents" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "imported_documents_owner_isolation" ON "public"."imported_documents";
--> statement-breakpoint
CREATE POLICY "imported_documents_owner_isolation" ON "public"."imported_documents"
  FOR ALL
  USING (public.app_is_system_context() OR owner_user_id = public.app_current_user_id())
  WITH CHECK (public.app_is_system_context() OR owner_user_id = public.app_current_user_id());
--> statement-breakpoint
ALTER TABLE "public"."import_batches" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."import_batches" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "import_batches_owner_isolation" ON "public"."import_batches";
--> statement-breakpoint
CREATE POLICY "import_batches_owner_isolation" ON "public"."import_batches"
  FOR ALL
  USING (public.app_is_system_context() OR owner_user_id = public.app_current_user_id())
  WITH CHECK (public.app_is_system_context() OR owner_user_id = public.app_current_user_id());
--> statement-breakpoint
ALTER TABLE "public"."import_batch_items" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."import_batch_items" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "import_batch_items_owner_isolation" ON "public"."import_batch_items";
--> statement-breakpoint
CREATE POLICY "import_batch_items_owner_isolation" ON "public"."import_batch_items"
  FOR ALL
  USING (public.app_is_system_context() OR owner_user_id = public.app_current_user_id())
  WITH CHECK (public.app_is_system_context() OR owner_user_id = public.app_current_user_id());
--> statement-breakpoint
ALTER TABLE "public"."idempotency_keys" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."idempotency_keys" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "idempotency_keys_owner_isolation" ON "public"."idempotency_keys";
--> statement-breakpoint
CREATE POLICY "idempotency_keys_owner_isolation" ON "public"."idempotency_keys"
  FOR ALL
  USING (public.app_is_system_context() OR owner_user_id = public.app_current_user_id())
  WITH CHECK (public.app_is_system_context() OR owner_user_id = public.app_current_user_id());
--> statement-breakpoint
-- ============================================================================
-- 2. Expense adjustments (private writes; SELECT also allowed for shared tx participants to compute net totals)
-- ============================================================================
ALTER TABLE "public"."expense_adjustments" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."expense_adjustments" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "expense_adjustments_select" ON "public"."expense_adjustments";
--> statement-breakpoint
CREATE POLICY "expense_adjustments_select" ON "public"."expense_adjustments"
  FOR SELECT
  USING (
    public.app_is_system_context()
    OR owner_user_id = public.app_current_user_id()
    OR public.app_user_has_transaction_access(original_transaction_id)
  );
--> statement-breakpoint
DROP POLICY IF EXISTS "expense_adjustments_insert" ON "public"."expense_adjustments";
--> statement-breakpoint
CREATE POLICY "expense_adjustments_insert" ON "public"."expense_adjustments"
  FOR INSERT
  WITH CHECK (public.app_is_system_context() OR owner_user_id = public.app_current_user_id());
--> statement-breakpoint
DROP POLICY IF EXISTS "expense_adjustments_update" ON "public"."expense_adjustments";
--> statement-breakpoint
CREATE POLICY "expense_adjustments_update" ON "public"."expense_adjustments"
  FOR UPDATE
  USING (public.app_is_system_context() OR owner_user_id = public.app_current_user_id())
  WITH CHECK (public.app_is_system_context() OR owner_user_id = public.app_current_user_id());
--> statement-breakpoint
DROP POLICY IF EXISTS "expense_adjustments_delete" ON "public"."expense_adjustments";
--> statement-breakpoint
CREATE POLICY "expense_adjustments_delete" ON "public"."expense_adjustments"
  FOR DELETE
  USING (public.app_is_system_context() OR owner_user_id = public.app_current_user_id());
--> statement-breakpoint
-- ============================================================================
-- 3. Shared / multi-participant domain tables (4 tables)
-- ============================================================================
ALTER TABLE "public"."transactions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."transactions" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "transactions_select" ON "public"."transactions";
--> statement-breakpoint
CREATE POLICY "transactions_select" ON "public"."transactions"
  FOR SELECT
  USING (
    public.app_is_system_context()
    OR owner_user_id = public.app_current_user_id()
    OR public.app_user_has_transaction_access(id)
  );
--> statement-breakpoint
DROP POLICY IF EXISTS "transactions_insert" ON "public"."transactions";
--> statement-breakpoint
CREATE POLICY "transactions_insert" ON "public"."transactions"
  FOR INSERT
  WITH CHECK (public.app_is_system_context() OR owner_user_id = public.app_current_user_id());
--> statement-breakpoint
DROP POLICY IF EXISTS "transactions_update" ON "public"."transactions";
--> statement-breakpoint
CREATE POLICY "transactions_update" ON "public"."transactions"
  FOR UPDATE
  USING (
    public.app_is_system_context()
    OR owner_user_id = public.app_current_user_id()
    OR public.app_user_has_transaction_access(id)
  )
  WITH CHECK (
    public.app_is_system_context()
    OR owner_user_id = public.app_current_user_id()
    OR public.app_user_has_transaction_access(id)
  );
--> statement-breakpoint
DROP POLICY IF EXISTS "transactions_delete" ON "public"."transactions";
--> statement-breakpoint
CREATE POLICY "transactions_delete" ON "public"."transactions"
  FOR DELETE
  USING (public.app_is_system_context() OR owner_user_id = public.app_current_user_id());
--> statement-breakpoint
ALTER TABLE "public"."transaction_shares" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."transaction_shares" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "transaction_shares_select" ON "public"."transaction_shares";
--> statement-breakpoint
CREATE POLICY "transaction_shares_select" ON "public"."transaction_shares"
  FOR SELECT
  USING (
    public.app_is_system_context()
    OR owner_user_id = public.app_current_user_id()
    OR participant_user_id = public.app_current_user_id()
    OR public.app_user_has_transaction_access(transaction_id)
  );
--> statement-breakpoint
DROP POLICY IF EXISTS "transaction_shares_insert" ON "public"."transaction_shares";
--> statement-breakpoint
CREATE POLICY "transaction_shares_insert" ON "public"."transaction_shares"
  FOR INSERT
  WITH CHECK (
    public.app_is_system_context()
    OR owner_user_id = public.app_current_user_id()
    OR public.app_user_has_transaction_access(transaction_id)
  );
--> statement-breakpoint
DROP POLICY IF EXISTS "transaction_shares_update" ON "public"."transaction_shares";
--> statement-breakpoint
CREATE POLICY "transaction_shares_update" ON "public"."transaction_shares"
  FOR UPDATE
  USING (
    public.app_is_system_context()
    OR owner_user_id = public.app_current_user_id()
    OR participant_user_id = public.app_current_user_id()
    OR public.app_user_has_transaction_access(transaction_id)
  )
  WITH CHECK (
    public.app_is_system_context()
    OR owner_user_id = public.app_current_user_id()
    OR participant_user_id = public.app_current_user_id()
    OR public.app_user_has_transaction_access(transaction_id)
  );
--> statement-breakpoint
DROP POLICY IF EXISTS "transaction_shares_delete" ON "public"."transaction_shares";
--> statement-breakpoint
CREATE POLICY "transaction_shares_delete" ON "public"."transaction_shares"
  FOR DELETE
  USING (
    public.app_is_system_context()
    OR owner_user_id = public.app_current_user_id()
    OR public.app_user_has_transaction_access(transaction_id)
  );
--> statement-breakpoint
ALTER TABLE "public"."settlements" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."settlements" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "settlements_party_isolation" ON "public"."settlements";
--> statement-breakpoint
CREATE POLICY "settlements_party_isolation" ON "public"."settlements"
  FOR ALL
  USING (
    public.app_is_system_context()
    OR payer_user_id = public.app_current_user_id()
    OR receiver_user_id = public.app_current_user_id()
    OR created_by_user_id = public.app_current_user_id()
  )
  WITH CHECK (
    public.app_is_system_context()
    OR payer_user_id = public.app_current_user_id()
    OR receiver_user_id = public.app_current_user_id()
    OR created_by_user_id = public.app_current_user_id()
  );
--> statement-breakpoint
ALTER TABLE "public"."audit" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "public"."audit" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "audit_select" ON "public"."audit";
--> statement-breakpoint
CREATE POLICY "audit_select" ON "public"."audit"
  FOR SELECT
  USING (
    public.app_is_system_context()
    OR actor_user_id = public.app_current_user_id()
    OR (transaction_id IS NOT NULL AND public.app_user_has_transaction_access(transaction_id))
    OR (entity_type = 'import_batch' AND public.app_user_owns_import_batch(entity_id))
  );
--> statement-breakpoint
DROP POLICY IF EXISTS "audit_insert" ON "public"."audit";
--> statement-breakpoint
CREATE POLICY "audit_insert" ON "public"."audit"
  FOR INSERT
  WITH CHECK (
    public.app_is_system_context()
    OR actor_user_id = public.app_current_user_id()
    OR (transaction_id IS NOT NULL AND public.app_user_has_transaction_access(transaction_id))
    OR (entity_type = 'import_batch' AND public.app_user_owns_import_batch(entity_id))
  );
--> statement-breakpoint
DROP POLICY IF EXISTS "audit_update" ON "public"."audit";
--> statement-breakpoint
CREATE POLICY "audit_update" ON "public"."audit"
  FOR UPDATE
  USING (
    public.app_is_system_context()
    OR actor_user_id = public.app_current_user_id()
    OR (transaction_id IS NOT NULL AND public.app_user_has_transaction_access(transaction_id))
  )
  WITH CHECK (
    public.app_is_system_context()
    OR actor_user_id IS NULL
    OR actor_user_id = public.app_current_user_id()
    OR (transaction_id IS NOT NULL AND public.app_user_has_transaction_access(transaction_id))
  );
--> statement-breakpoint
DROP POLICY IF EXISTS "audit_delete" ON "public"."audit";
--> statement-breakpoint
CREATE POLICY "audit_delete" ON "public"."audit"
  FOR DELETE
  USING (public.app_is_system_context());
