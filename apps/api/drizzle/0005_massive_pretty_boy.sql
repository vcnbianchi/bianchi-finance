CREATE INDEX "statements_owner_period_idx" ON "statements" USING btree ("owner_user_id","reference_year","reference_month");--> statement-breakpoint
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
      UNION ALL
      SELECT
        owner_user_id,
        destination_financial_account_id AS account_id,
        amount_cents AS delta_cents
      FROM transactions
      WHERE type = 'transfer'
        AND destination_financial_account_id IS NOT NULL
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
    s.status,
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
    s.due_date,
    s.status
);