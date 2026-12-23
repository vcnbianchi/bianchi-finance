CREATE TABLE "expense_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"original_transaction_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"description" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"currency_code" char(3) DEFAULT 'BRL' NOT NULL,
	"occurred_on" date NOT NULL,
	"financial_account_id" uuid,
	"statement_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expense_adjustments_kind_valid" CHECK ("expense_adjustments"."kind" IN ('refund', 'reimbursement')),
	CONSTRAINT "expense_adjustments_description_not_empty" CHECK (length(btrim("expense_adjustments"."description")) BETWEEN 1 AND 200),
	CONSTRAINT "expense_adjustments_amount_positive" CHECK ("expense_adjustments"."amount_cents" > 0),
	CONSTRAINT "expense_adjustments_currency_brl" CHECK ("expense_adjustments"."currency_code" = 'BRL'),
	CONSTRAINT "expense_adjustments_destination_valid" CHECK ((
        ("expense_adjustments"."kind" = 'reimbursement' AND "expense_adjustments"."financial_account_id" IS NOT NULL AND "expense_adjustments"."statement_id" IS NULL)
        OR (
          "expense_adjustments"."kind" = 'refund'
          AND (
            ("expense_adjustments"."financial_account_id" IS NOT NULL AND "expense_adjustments"."statement_id" IS NULL)
            OR ("expense_adjustments"."financial_account_id" IS NULL AND "expense_adjustments"."statement_id" IS NOT NULL)
          )
        )
      ))
);
--> statement-breakpoint
DROP VIEW "public"."v_account_balances";--> statement-breakpoint
DROP VIEW "public"."v_participant_balances";--> statement-breakpoint
DROP VIEW "public"."v_statement_summaries";--> statement-breakpoint
ALTER TABLE "audit_entries" DROP CONSTRAINT "audit_entries_action_valid";--> statement-breakpoint
ALTER TABLE "transaction_shares" ADD COLUMN "refunded_share_amount_cents" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "expense_adjustments" ADD CONSTRAINT "expense_adjustments_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_adjustments" ADD CONSTRAINT "expense_adjustments_original_transaction_id_transactions_id_fk" FOREIGN KEY ("original_transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_adjustments" ADD CONSTRAINT "expense_adjustments_financial_account_id_financial_accounts_id_fk" FOREIGN KEY ("financial_account_id") REFERENCES "public"."financial_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_adjustments" ADD CONSTRAINT "expense_adjustments_statement_id_statements_id_fk" FOREIGN KEY ("statement_id") REFERENCES "public"."statements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "expense_adjustments_owner_tx_idx" ON "expense_adjustments" USING btree ("owner_user_id","original_transaction_id");--> statement-breakpoint
CREATE INDEX "expense_adjustments_owner_account_idx" ON "expense_adjustments" USING btree ("owner_user_id","financial_account_id") WHERE "expense_adjustments"."financial_account_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "expense_adjustments_owner_statement_idx" ON "expense_adjustments" USING btree ("owner_user_id","statement_id") WHERE "expense_adjustments"."statement_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "audit_entries" ADD CONSTRAINT "audit_entries_action_valid" CHECK ("audit_entries"."action" IN (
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
      ));--> statement-breakpoint
ALTER TABLE "transaction_shares" ADD CONSTRAINT "transaction_shares_refunded_amount_range" CHECK ("transaction_shares"."refunded_share_amount_cents" >= 0 AND "transaction_shares"."refunded_share_amount_cents" <= "transaction_shares"."share_amount_cents");--> statement-breakpoint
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
      UNION ALL
      SELECT
        payer_user_id AS owner_user_id,
        payer_financial_account_id AS account_id,
        -amount_cents AS delta_cents
      FROM settlements
      WHERE payer_user_id IS NOT NULL
        AND payer_financial_account_id IS NOT NULL
      UNION ALL
      SELECT
        receiver_user_id AS owner_user_id,
        receiver_financial_account_id AS account_id,
        amount_cents AS delta_cents
      FROM settlements
      WHERE receiver_user_id IS NOT NULL
        AND receiver_financial_account_id IS NOT NULL
      UNION ALL
      SELECT
        ea.owner_user_id,
        ea.financial_account_id AS account_id,
        ea.amount_cents AS delta_cents
      FROM expense_adjustments ea
      INNER JOIN transactions t
        ON t.id = ea.original_transaction_id
      WHERE ea.financial_account_id IS NOT NULL
        AND t.cancelled_at IS NULL
    ) raw_flows
    GROUP BY owner_user_id, account_id
  ) flows
    ON flows.account_id = fa.id
   AND flows.owner_user_id = fa.owner_user_id
);--> statement-breakpoint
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
  WHERE t.type IN ('income', 'expense')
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
    GREATEST(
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
    )::bigint AS effective_amount_cents
  FROM transactions t
  WHERE t.type IN ('income', 'expense')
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
    WHERE t.cancelled_at IS NULL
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
    WHERE t.cancelled_at IS NULL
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
        AND (
          COALESCE(SUM(t.amount_cents) FILTER (WHERE t.type = 'statement_payment'), 0)
          + COALESCE(ref.refund_credits_cents, 0)
        ) >= COALESCE(SUM(t.amount_cents) FILTER (WHERE t.type = 'expense'), 0)
        THEN 'paid'
      WHEN (CURRENT_TIMESTAMP AT TIME ZONE 'America/Sao_Paulo')::date > s.closing_date
        THEN 'closed'
      ELSE 'open'
    END AS status,
    COALESCE(SUM(t.amount_cents) FILTER (WHERE t.type = 'expense'), 0)::bigint AS total_expenses_cents,
    (
      COALESCE(SUM(t.amount_cents) FILTER (WHERE t.type = 'statement_payment'), 0)
      + COALESCE(ref.refund_credits_cents, 0)
    )::bigint AS paid_amount_cents,
    (
      COALESCE(SUM(t.amount_cents) FILTER (WHERE t.type = 'expense'), 0)
      - COALESCE(SUM(t.amount_cents) FILTER (WHERE t.type = 'statement_payment'), 0)
      - COALESCE(ref.refund_credits_cents, 0)
    )::bigint AS remaining_balance_cents
  FROM statements s
  INNER JOIN credit_cards cc
    ON cc.id = s.credit_card_id
   AND cc.owner_user_id = s.owner_user_id
  LEFT JOIN transactions t
    ON t.statement_id = s.id
   AND t.owner_user_id = s.owner_user_id
   AND t.cancelled_at IS NULL
  LEFT JOIN (
    SELECT
      ea.statement_id,
      ea.owner_user_id,
      SUM(ea.amount_cents)::bigint AS refund_credits_cents
    FROM expense_adjustments ea
    INNER JOIN transactions orig
      ON orig.id = ea.original_transaction_id
    WHERE ea.kind = 'refund'
      AND ea.statement_id IS NOT NULL
      AND orig.cancelled_at IS NULL
    GROUP BY ea.statement_id, ea.owner_user_id
  ) ref
    ON ref.statement_id = s.id
   AND ref.owner_user_id = s.owner_user_id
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
    s.due_date,
    ref.refund_credits_cents
);