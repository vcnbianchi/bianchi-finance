DROP VIEW "public"."v_statement_summaries";--> statement-breakpoint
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
    COALESCE(ref.refund_credits_cents, 0)::bigint AS refund_credits_cents,
    COALESCE(SUM(t.amount_cents) FILTER (WHERE t.type = 'statement_payment'), 0)::bigint AS paid_amount_cents,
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