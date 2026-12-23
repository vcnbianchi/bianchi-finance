ALTER TABLE "credit_cards" ADD COLUMN "brand" text DEFAULT 'other' NOT NULL;--> statement-breakpoint
ALTER TABLE "financial_accounts" ADD COLUMN "bank_code" text DEFAULT 'other' NOT NULL;--> statement-breakpoint
ALTER TABLE "financial_accounts" ADD COLUMN "branch_number" text;--> statement-breakpoint
ALTER TABLE "financial_accounts" ADD COLUMN "account_number" text;--> statement-breakpoint
ALTER TABLE "financial_accounts" ADD COLUMN "account_digit" text;--> statement-breakpoint
ALTER TABLE "credit_cards" ADD CONSTRAINT "credit_cards_brand_valid" CHECK ("credit_cards"."brand" IN ('mastercard', 'visa', 'elo', 'amex', 'hipercard', 'other'));--> statement-breakpoint
ALTER TABLE "financial_accounts" ADD CONSTRAINT "financial_accounts_bank_code_valid" CHECK ("financial_accounts"."bank_code" IN ('nubank', 'itau', 'bradesco', 'bb', 'santander', 'caixa', 'inter', 'btg', 'c6', 'cash', 'other'));