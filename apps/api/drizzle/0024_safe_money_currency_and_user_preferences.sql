ALTER TABLE "users" ADD COLUMN "timezone" text DEFAULT 'America/Sao_Paulo' NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "default_currency_code" char(3) DEFAULT 'BRL' NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_timezone_valid" CHECK (length(btrim("users"."timezone")) BETWEEN 1 AND 64);
--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_default_currency_iso4217" CHECK ("users"."default_currency_code" ~ '^[A-Z]{3}$');
--> statement-breakpoint
ALTER TABLE "accounts" DROP CONSTRAINT IF EXISTS "financial_accounts_currency_brl";
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_currency_iso4217" CHECK ("accounts"."currency_code" ~ '^[A-Z]{3}$');
--> statement-breakpoint
ALTER TABLE "cards" DROP CONSTRAINT IF EXISTS "credit_cards_currency_brl";
--> statement-breakpoint
ALTER TABLE "cards" ADD CONSTRAINT "cards_currency_iso4217" CHECK ("cards"."currency_code" ~ '^[A-Z]{3}$');
--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT IF EXISTS "transactions_currency_brl";
--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_currency_iso4217" CHECK ("transactions"."currency_code" ~ '^[A-Z]{3}$');
--> statement-breakpoint
ALTER TABLE "installment_purchases" DROP CONSTRAINT IF EXISTS "installment_purchases_currency_brl";
--> statement-breakpoint
ALTER TABLE "installment_purchases" ADD CONSTRAINT "installment_purchases_currency_iso4217" CHECK ("installment_purchases"."currency_code" ~ '^[A-Z]{3}$');
--> statement-breakpoint
ALTER TABLE "import_batch_items" DROP CONSTRAINT IF EXISTS "import_batch_items_currency_brl";
--> statement-breakpoint
ALTER TABLE "import_batch_items" ADD CONSTRAINT "import_batch_items_currency_iso4217" CHECK ("import_batch_items"."currency_code" ~ '^[A-Z]{3}$');
--> statement-breakpoint
ALTER TABLE "transaction_shares" DROP CONSTRAINT IF EXISTS "transaction_shares_currency_brl";
--> statement-breakpoint
ALTER TABLE "transaction_shares" ADD CONSTRAINT "transaction_shares_currency_iso4217" CHECK ("transaction_shares"."currency_code" ~ '^[A-Z]{3}$');
--> statement-breakpoint
ALTER TABLE "settlements" DROP CONSTRAINT IF EXISTS "settlements_currency_brl";
--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_currency_iso4217" CHECK ("settlements"."currency_code" ~ '^[A-Z]{3}$');
--> statement-breakpoint
ALTER TABLE "expense_adjustments" DROP CONSTRAINT IF EXISTS "expense_adjustments_currency_brl";
--> statement-breakpoint
ALTER TABLE "expense_adjustments" ADD CONSTRAINT "expense_adjustments_currency_iso4217" CHECK ("expense_adjustments"."currency_code" ~ '^[A-Z]{3}$');
