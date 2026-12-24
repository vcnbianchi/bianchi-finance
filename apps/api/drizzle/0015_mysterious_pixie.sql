DROP VIEW "public"."v_monthly_cashflow_summary";--> statement-breakpoint
DROP VIEW "public"."v_monthly_expenses_by_category";--> statement-breakpoint
CREATE VIEW "public"."v_effective_personal_transactions" AS (
  -- Private (non-shared) transactions belong 100% to their Owner.
  SELECT
    t.owner_user_id,
    t.occurred_on,
    t.type,
    t.category_id,
    t.amount_cents::bigint AS effective_amount_cents
  FROM transactions t
  WHERE t.type IN ('income', 'expense')
    AND t.cancelled_at IS NULL
    AND t.split_rule IS NULL
  UNION ALL
  -- Shared transactions: Owner's effective personal share = full amount minus confirmed non-owner shares
  -- (absorbs pending/declined shares and preserves pre-edit balances while pending_reconfirmation).
  SELECT
    t.owner_user_id,
    t.occurred_on,
    t.type,
    t.category_id,
    GREATEST(
      0,
      t.amount_cents - COALESCE((
        SELECT SUM(gs.confirmed_share_amount_cents)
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
  -- Shared transactions: Non-owner participant's confirmed individual share (pending/declined excluded; DP-01 preserved).
  SELECT
    ts.participant_user_id AS owner_user_id,
    t.occurred_on,
    t.type,
    ts.category_id,
    ts.confirmed_share_amount_cents::bigint AS effective_amount_cents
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
CREATE VIEW "public"."v_monthly_cashflow_summary" AS (
  SELECT
    effective.owner_user_id,
    EXTRACT(YEAR FROM effective.occurred_on)::integer AS reference_year,
    EXTRACT(MONTH FROM effective.occurred_on)::integer AS reference_month,
    COALESCE(SUM(effective.effective_amount_cents) FILTER (WHERE effective.type = 'income'), 0)::bigint AS total_income_cents,
    COALESCE(SUM(effective.effective_amount_cents) FILTER (WHERE effective.type = 'expense'), 0)::bigint AS total_expense_cents,
    (
      COALESCE(SUM(effective.effective_amount_cents) FILTER (WHERE effective.type = 'income'), 0)
      - COALESCE(SUM(effective.effective_amount_cents) FILTER (WHERE effective.type = 'expense'), 0)
    )::bigint AS net_balance_cents
  FROM v_effective_personal_transactions effective
  GROUP BY
    effective.owner_user_id,
    EXTRACT(YEAR FROM effective.occurred_on)::integer,
    EXTRACT(MONTH FROM effective.occurred_on)::integer
);--> statement-breakpoint
CREATE VIEW "public"."v_monthly_expenses_by_category" AS (
  SELECT
    effective.owner_user_id,
    EXTRACT(YEAR FROM effective.occurred_on)::integer AS reference_year,
    EXTRACT(MONTH FROM effective.occurred_on)::integer AS reference_month,
    effective.category_id,
    COALESCE(c.name, 'Sem categoria') AS category_name,
    SUM(effective.effective_amount_cents)::bigint AS total_expense_cents,
    COUNT(*)::integer AS transaction_count
  FROM v_effective_personal_transactions effective
  LEFT JOIN categories c
    ON c.id = effective.category_id
   AND c.owner_user_id = effective.owner_user_id
  WHERE effective.type = 'expense'
    AND effective.effective_amount_cents > 0
  GROUP BY
    effective.owner_user_id,
    EXTRACT(YEAR FROM effective.occurred_on)::integer,
    EXTRACT(MONTH FROM effective.occurred_on)::integer,
    effective.category_id,
    COALESCE(c.name, 'Sem categoria')
);