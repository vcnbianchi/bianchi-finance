DROP VIEW "public"."v_participant_balances";--> statement-breakpoint
ALTER TABLE "transaction_shares" DROP CONSTRAINT "transaction_shares_owner_accepted";--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_links_consistent";--> statement-breakpoint
ALTER TABLE "transaction_shares" DROP CONSTRAINT "transaction_shares_owner_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_owner_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_financial_account_id_financial_accounts_id_fk";
--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_destination_financial_account_id_financial_accounts_id_fk";
--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_statement_id_statements_id_fk";
--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_installment_purchase_id_installment_purchases_id_fk";
--> statement-breakpoint
ALTER TABLE "transaction_shares" ALTER COLUMN "owner_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ALTER COLUMN "owner_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "transaction_shares" ADD CONSTRAINT "transaction_shares_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_financial_account_id_financial_accounts_id_fk" FOREIGN KEY ("financial_account_id") REFERENCES "public"."financial_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_destination_financial_account_id_financial_accounts_id_fk" FOREIGN KEY ("destination_financial_account_id") REFERENCES "public"."financial_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_statement_id_statements_id_fk" FOREIGN KEY ("statement_id") REFERENCES "public"."statements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_installment_purchase_id_installment_purchases_id_fk" FOREIGN KEY ("installment_purchase_id") REFERENCES "public"."installment_purchases"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_shares" ADD CONSTRAINT "transaction_shares_owner_accepted" CHECK ((
        "transaction_shares"."role" <> 'owner'
        OR ("transaction_shares"."owner_user_id" IS NULL AND "transaction_shares"."participant_user_id" IS NULL AND "transaction_shares"."invitation_status" = 'accepted')
        OR ("transaction_shares"."invitation_status" IN ('accepted', 'pending_reconfirmation') AND "transaction_shares"."participant_user_id" = "transaction_shares"."owner_user_id")
      ));--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_owner_or_shared" CHECK (("transactions"."owner_user_id" IS NOT NULL OR "transactions"."split_rule" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_links_consistent" CHECK ((
        ("transactions"."owner_user_id" IS NULL AND "transactions"."split_rule" IS NOT NULL AND "transactions"."type" IN ('income', 'expense') AND "transactions"."financial_account_id" IS NULL AND "transactions"."destination_financial_account_id" IS NULL AND "transactions"."statement_id" IS NULL AND "transactions"."category_id" IS NULL AND "transactions"."imported_document_id" IS NULL AND "transactions"."private_notes" IS NULL)
        OR ("transactions"."owner_user_id" IS NOT NULL AND "transactions"."type" = 'income' AND "transactions"."financial_account_id" IS NOT NULL AND "transactions"."destination_financial_account_id" IS NULL AND "transactions"."statement_id" IS NULL)
        OR ("transactions"."owner_user_id" IS NOT NULL AND "transactions"."type" = 'expense' AND "transactions"."destination_financial_account_id" IS NULL AND (("transactions"."financial_account_id" IS NOT NULL AND "transactions"."statement_id" IS NULL) OR ("transactions"."financial_account_id" IS NULL AND "transactions"."statement_id" IS NOT NULL)))
        OR ("transactions"."owner_user_id" IS NOT NULL AND "transactions"."type" = 'transfer' AND "transactions"."financial_account_id" IS NOT NULL AND "transactions"."destination_financial_account_id" IS NOT NULL AND "transactions"."financial_account_id" <> "transactions"."destination_financial_account_id" AND "transactions"."statement_id" IS NULL AND "transactions"."category_id" IS NULL)
        OR ("transactions"."owner_user_id" IS NOT NULL AND "transactions"."type" = 'statement_payment' AND "transactions"."financial_account_id" IS NOT NULL AND "transactions"."destination_financial_account_id" IS NULL AND "transactions"."statement_id" IS NOT NULL AND "transactions"."category_id" IS NULL)
      ));--> statement-breakpoint
CREATE OR REPLACE VIEW "public"."v_effective_personal_transactions" AS (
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
);--> statement-breakpoint
CREATE VIEW "public"."v_participant_balances" AS (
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
);--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."prevent_audit_entry_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Allow FK ON DELETE SET NULL anonymization of actor_user_id, OR explicit LGPD account deletion anonymization
  -- scoped to a transaction via SET LOCAL bianchi.anonymizing_user = 'on'.
  IF TG_OP = 'UPDATE'
     AND NEW.id = OLD.id
     AND NEW.entity_type = OLD.entity_type
     AND NEW.entity_id = OLD.entity_id
     AND NEW.transaction_id IS NOT DISTINCT FROM OLD.transaction_id
     AND NEW.action = OLD.action
     AND NEW.created_at = OLD.created_at THEN
    IF (OLD.actor_user_id IS NOT NULL AND NEW.actor_user_id IS NULL AND NEW.changes IS NOT DISTINCT FROM OLD.changes)
       OR current_setting('bianchi.anonymizing_user', true) = 'on' THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'audit_entries is immutable and append-only';
END;
$$;
