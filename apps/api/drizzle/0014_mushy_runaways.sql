DROP VIEW "public"."v_account_balances";--> statement-breakpoint
DROP VIEW "public"."v_monthly_cashflow_summary";--> statement-breakpoint
DROP VIEW "public"."v_monthly_expenses_by_category";--> statement-breakpoint
CREATE VIEW "public"."v_participant_balances" AS (
  SELECT
    ledger.user_id,
    ledger.counterparty_user_id,
    COALESCE(u.name, 'Usuário removido') AS counterparty_name,
    SUM(ledger.delta_cents)::bigint AS net_balance_cents
  FROM (
    -- Shared expense: guest owes owner (+ for owner, - for guest).
    -- Shared income: owner owes guest (- for owner, + for guest).
    SELECT
      t.owner_user_id AS user_id,
      ts.participant_user_id AS counterparty_user_id,
      CASE
        WHEN t.type = 'expense' THEN ts.confirmed_share_amount_cents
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
        WHEN t.type = 'expense' THEN -ts.confirmed_share_amount_cents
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
    ) raw_flows
    GROUP BY owner_user_id, account_id
  ) flows
    ON flows.account_id = fa.id
   AND flows.owner_user_id = fa.owner_user_id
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
  FROM (
    -- Private (non-shared) transactions belong 100% to their Owner.
    SELECT
      t.owner_user_id,
      t.occurred_on,
      t.type,
      t.amount_cents::bigint AS effective_amount_cents
    FROM transactions t
    WHERE t.type IN ('income', 'expense')
      AND t.cancelled_at IS NULL
      AND t.split_rule IS NULL
    UNION ALL
    -- Shared transactions: Owner's effective personal share = full amount minus confirmed non-owner shares
    -- (preserves previous confirmed balance during pending_reconfirmation and absorbs pending/declined shares).
    SELECT
      t.owner_user_id,
      t.occurred_on,
      t.type,
      CASE
        WHEN owner_share.invitation_status = 'pending_reconfirmation'
          AND owner_share.confirmed_share_amount_cents IS NOT NULL
          THEN owner_share.confirmed_share_amount_cents::bigint
        ELSE GREATEST(
          0,
          t.amount_cents - COALESCE((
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
    LEFT JOIN transaction_shares owner_share
      ON owner_share.transaction_id = t.id
     AND owner_share.role = 'owner'
    WHERE t.type IN ('income', 'expense')
      AND t.cancelled_at IS NULL
      AND t.split_rule IS NOT NULL
    UNION ALL
    -- Shared transactions: Non-owner participant's confirmed individual share (pending/declined excluded; DP-01 preserved).
    SELECT
      ts.participant_user_id AS owner_user_id,
      t.occurred_on,
      t.type,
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
  ) effective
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
  FROM (
    SELECT
      t.owner_user_id,
      t.occurred_on,
      t.category_id,
      t.amount_cents::bigint AS effective_amount_cents
    FROM transactions t
    WHERE t.type = 'expense'
      AND t.cancelled_at IS NULL
      AND t.split_rule IS NULL
    UNION ALL
    SELECT
      t.owner_user_id,
      t.occurred_on,
      t.category_id,
      CASE
        WHEN owner_share.invitation_status = 'pending_reconfirmation'
          AND owner_share.confirmed_share_amount_cents IS NOT NULL
          THEN owner_share.confirmed_share_amount_cents::bigint
        ELSE GREATEST(
          0,
          t.amount_cents - COALESCE((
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
    LEFT JOIN transaction_shares owner_share
      ON owner_share.transaction_id = t.id
     AND owner_share.role = 'owner'
    WHERE t.type = 'expense'
      AND t.cancelled_at IS NULL
      AND t.split_rule IS NOT NULL
    UNION ALL
    SELECT
      ts.participant_user_id AS owner_user_id,
      t.occurred_on,
      ts.category_id,
      ts.confirmed_share_amount_cents::bigint AS effective_amount_cents
    FROM transaction_shares ts
    INNER JOIN transactions t
      ON t.id = ts.transaction_id
    WHERE t.type = 'expense'
      AND t.cancelled_at IS NULL
      AND t.split_rule IS NOT NULL
      AND ts.role <> 'owner'
      AND ts.participant_user_id IS NOT NULL
      AND ts.invitation_status IN ('accepted', 'pending_reconfirmation')
      AND ts.confirmed_share_amount_cents IS NOT NULL
  ) effective
  LEFT JOIN categories c
    ON c.id = effective.category_id
   AND c.owner_user_id = effective.owner_user_id
  WHERE effective.effective_amount_cents > 0
  GROUP BY
    effective.owner_user_id,
    EXTRACT(YEAR FROM effective.occurred_on)::integer,
    EXTRACT(MONTH FROM effective.occurred_on)::integer,
    effective.category_id,
    COALESCE(c.name, 'Sem categoria')
);