CREATE TABLE "audit_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"transaction_id" uuid,
	"actor_user_id" uuid,
	"action" text NOT NULL,
	"changes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_entries_entity_type_valid" CHECK ("audit_entries"."entity_type" IN ('transaction', 'import_batch')),
	CONSTRAINT "audit_entries_action_valid" CHECK ("audit_entries"."action" IN (
        'transaction_shared',
        'share_accepted',
        'share_declined',
        'shared_updated',
        'share_reconfirmed',
        'participant_removed',
        'shared_cancelled',
        'imported_transaction_created',
        'imported_transaction_updated'
      ))
);
--> statement-breakpoint
CREATE TABLE "settlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payer_user_id" uuid,
	"receiver_user_id" uuid,
	"transaction_id" uuid,
	"amount_cents" bigint NOT NULL,
	"currency_code" char(3) DEFAULT 'BRL' NOT NULL,
	"payer_financial_account_id" uuid,
	"receiver_financial_account_id" uuid,
	"settled_on" date NOT NULL,
	"notes" text,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "settlements_amount_positive" CHECK ("settlements"."amount_cents" > 0),
	CONSTRAINT "settlements_currency_brl" CHECK ("settlements"."currency_code" = 'BRL'),
	CONSTRAINT "settlements_distinct_parties" CHECK (("settlements"."payer_user_id" IS NULL OR "settlements"."receiver_user_id" IS NULL OR "settlements"."payer_user_id" <> "settlements"."receiver_user_id")),
	CONSTRAINT "settlements_at_least_one_party" CHECK (("settlements"."payer_user_id" IS NOT NULL OR "settlements"."receiver_user_id" IS NOT NULL)),
	CONSTRAINT "settlements_notes_len" CHECK (("settlements"."notes" IS NULL OR length("settlements"."notes") <= 500))
);
--> statement-breakpoint
DROP VIEW "public"."v_account_balances";--> statement-breakpoint
DROP VIEW "public"."v_monthly_cashflow_summary";--> statement-breakpoint
DROP VIEW "public"."v_monthly_expenses_by_category";--> statement-breakpoint
DROP VIEW "public"."v_statement_summaries";--> statement-breakpoint
ALTER TABLE "transaction_shares" DROP CONSTRAINT "transaction_shares_owner_accepted";--> statement-breakpoint
ALTER TABLE "transaction_shares" ADD COLUMN "confirmed_share_amount_cents" bigint;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "cancelled_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "cancellation_reason" text;--> statement-breakpoint
ALTER TABLE "audit_entries" ADD CONSTRAINT "audit_entries_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_entries" ADD CONSTRAINT "audit_entries_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_payer_user_id_users_id_fk" FOREIGN KEY ("payer_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_receiver_user_id_users_id_fk" FOREIGN KEY ("receiver_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_payer_financial_account_id_financial_accounts_id_fk" FOREIGN KEY ("payer_financial_account_id") REFERENCES "public"."financial_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_receiver_financial_account_id_financial_accounts_id_fk" FOREIGN KEY ("receiver_financial_account_id") REFERENCES "public"."financial_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_entries_transaction_created_idx" ON "audit_entries" USING btree ("transaction_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_entries_entity_created_idx" ON "audit_entries" USING btree ("entity_type","entity_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_entries_actor_idx" ON "audit_entries" USING btree ("actor_user_id");--> statement-breakpoint
CREATE INDEX "settlements_payer_idx" ON "settlements" USING btree ("payer_user_id","settled_on");--> statement-breakpoint
CREATE INDEX "settlements_receiver_idx" ON "settlements" USING btree ("receiver_user_id","settled_on");--> statement-breakpoint
CREATE INDEX "settlements_transaction_idx" ON "settlements" USING btree ("transaction_id") WHERE "settlements"."transaction_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_cancelled_by_user_id_users_id_fk" FOREIGN KEY ("cancelled_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_shares" ADD CONSTRAINT "transaction_shares_confirmed_amount_positive" CHECK (("transaction_shares"."confirmed_share_amount_cents" IS NULL OR "transaction_shares"."confirmed_share_amount_cents" > 0));--> statement-breakpoint
ALTER TABLE "transaction_shares" ADD CONSTRAINT "transaction_shares_owner_accepted" CHECK (("transaction_shares"."role" <> 'owner' OR ("transaction_shares"."invitation_status" IN ('accepted', 'pending_reconfirmation') AND "transaction_shares"."participant_user_id" = "transaction_shares"."owner_user_id")));--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_cancelled_only_shared" CHECK (("transactions"."cancelled_at" IS NULL OR "transactions"."split_rule" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_cancellation_reason_len" CHECK (("transactions"."cancellation_reason" IS NULL OR length(btrim("transactions"."cancellation_reason")) BETWEEN 1 AND 500));--> statement-breakpoint
CREATE VIEW "public"."v_account_balances" AS (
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
    ) raw_flows
    GROUP BY owner_user_id, account_id
  ) flows
    ON flows.account_id = fa.id
   AND flows.owner_user_id = fa.owner_user_id
);--> statement-breakpoint
CREATE VIEW "public"."v_monthly_cashflow_summary" AS (
  SELECT
    owner_user_id,
    EXTRACT(YEAR FROM occurred_on)::integer AS reference_year,
    EXTRACT(MONTH FROM occurred_on)::integer AS reference_month,
    COALESCE(SUM(amount_cents) FILTER (WHERE type = 'income'), 0)::bigint AS total_income_cents,
    COALESCE(SUM(amount_cents) FILTER (WHERE type = 'expense'), 0)::bigint AS total_expense_cents,
    (
      COALESCE(SUM(amount_cents) FILTER (WHERE type = 'income'), 0)
      - COALESCE(SUM(amount_cents) FILTER (WHERE type = 'expense'), 0)
    )::bigint AS net_balance_cents
  FROM transactions
  WHERE type IN ('income', 'expense')
    AND cancelled_at IS NULL
  GROUP BY
    owner_user_id,
    EXTRACT(YEAR FROM occurred_on)::integer,
    EXTRACT(MONTH FROM occurred_on)::integer
);--> statement-breakpoint
CREATE VIEW "public"."v_monthly_expenses_by_category" AS (
  SELECT
    t.owner_user_id,
    EXTRACT(YEAR FROM t.occurred_on)::integer AS reference_year,
    EXTRACT(MONTH FROM t.occurred_on)::integer AS reference_month,
    t.category_id,
    COALESCE(c.name, 'Sem categoria') AS category_name,
    SUM(t.amount_cents)::bigint AS total_expense_cents,
    COUNT(*)::integer AS transaction_count
  FROM transactions t
  LEFT JOIN categories c
    ON c.id = t.category_id
   AND c.owner_user_id = t.owner_user_id
  WHERE t.type = 'expense'
    AND t.cancelled_at IS NULL
  GROUP BY
    t.owner_user_id,
    EXTRACT(YEAR FROM t.occurred_on)::integer,
    EXTRACT(MONTH FROM t.occurred_on)::integer,
    t.category_id,
    COALESCE(c.name, 'Sem categoria')
);--> statement-breakpoint
CREATE VIEW "public"."v_statement_summaries" AS (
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
        AND COALESCE(SUM(t.amount_cents) FILTER (WHERE t.type = 'statement_payment'), 0)
          >= COALESCE(SUM(t.amount_cents) FILTER (WHERE t.type = 'expense'), 0)
        THEN 'paid'
      WHEN (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date > s.closing_date
        THEN 'closed'
      ELSE 'open'
    END AS status,
    COALESCE(SUM(t.amount_cents) FILTER (WHERE t.type = 'expense'), 0)::bigint AS total_expenses_cents,
    COALESCE(SUM(t.amount_cents) FILTER (WHERE t.type = 'statement_payment'), 0)::bigint AS paid_amount_cents,
    (
      COALESCE(SUM(t.amount_cents) FILTER (WHERE t.type = 'expense'), 0)
      - COALESCE(SUM(t.amount_cents) FILTER (WHERE t.type = 'statement_payment'), 0)
    )::bigint AS remaining_balance_cents
  FROM statements s
  INNER JOIN credit_cards cc
    ON cc.id = s.credit_card_id
   AND cc.owner_user_id = s.owner_user_id
  LEFT JOIN transactions t
    ON t.statement_id = s.id
   AND t.owner_user_id = s.owner_user_id
   AND t.cancelled_at IS NULL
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
    s.due_date
);--> statement-breakpoint
UPDATE "transaction_shares"
SET "confirmed_share_amount_cents" = "share_amount_cents"
WHERE "invitation_status" = 'accepted'
  AND "confirmed_share_amount_cents" IS NULL;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "public"."prevent_audit_entry_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Allow only FK ON DELETE SET NULL anonymization of actor_user_id when all other columns remain unchanged.
  IF TG_OP = 'UPDATE'
     AND OLD.actor_user_id IS NOT NULL
     AND NEW.actor_user_id IS NULL
     AND NEW.id = OLD.id
     AND NEW.entity_type = OLD.entity_type
     AND NEW.entity_id = OLD.entity_id
     AND NEW.transaction_id IS NOT DISTINCT FROM OLD.transaction_id
     AND NEW.action = OLD.action
     AND NEW.changes IS NOT DISTINCT FROM OLD.changes
     AND NEW.created_at = OLD.created_at THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'audit_entries is immutable and append-only';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "audit_entries_immutable_update_trg"
BEFORE UPDATE ON "public"."audit_entries"
FOR EACH ROW
EXECUTE FUNCTION "public"."prevent_audit_entry_mutation"();
