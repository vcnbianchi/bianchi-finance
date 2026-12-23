DROP VIEW "public"."v_statement_summaries";--> statement-breakpoint
CREATE INDEX "transactions_owner_cashflow_period_idx" ON "transactions" USING btree ("owner_user_id",(EXTRACT(YEAR FROM "occurred_on")::integer),(EXTRACT(MONTH FROM "occurred_on")::integer)) WHERE "transactions"."type" IN ('income', 'expense');--> statement-breakpoint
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
);