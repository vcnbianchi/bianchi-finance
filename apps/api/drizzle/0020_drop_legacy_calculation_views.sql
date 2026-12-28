-- ADR-0006: Drop legacy calculation SQL VIEWs now that all financial projections
-- (account balances, statement summaries, participant balances, and Effective Amount)
-- are computed in a single typed TypeScript + Drizzle source of truth.
-- All PostgreSQL structural integrity primitives (CHECK, FK, partial UNIQUE,
-- indexes, and audit_entries immutability triggers) remain strictly intact.

DROP VIEW IF EXISTS "public"."v_monthly_cashflow_summary";
--> statement-breakpoint
DROP VIEW IF EXISTS "public"."v_monthly_expenses_by_category";
--> statement-breakpoint
DROP VIEW IF EXISTS "public"."v_effective_personal_transactions";
--> statement-breakpoint
DROP VIEW IF EXISTS "public"."v_account_balances";
--> statement-breakpoint
DROP VIEW IF EXISTS "public"."v_participant_balances";
--> statement-breakpoint
DROP VIEW IF EXISTS "public"."v_statement_summaries";
