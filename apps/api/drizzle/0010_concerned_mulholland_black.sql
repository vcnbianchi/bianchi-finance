ALTER TABLE "import_batches" ALTER COLUMN "warnings_json" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "import_batches" ALTER COLUMN "warnings_json" SET DATA TYPE jsonb USING "warnings_json"::jsonb;--> statement-breakpoint
ALTER TABLE "import_batches" ALTER COLUMN "warnings_json" SET DEFAULT '[]'::jsonb;--> statement-breakpoint
ALTER TABLE "import_batch_items" ADD COLUMN "currency_code" char(3) DEFAULT 'BRL' NOT NULL;--> statement-breakpoint
ALTER TABLE "import_batch_items" ADD CONSTRAINT "import_batch_items_currency_brl" CHECK ("import_batch_items"."currency_code" = 'BRL');--> statement-breakpoint
ALTER TABLE "import_batch_items" ADD CONSTRAINT "import_batch_items_income_no_card" CHECK (NOT ("import_batch_items"."type" = 'income' AND "import_batch_items"."credit_card_id" IS NOT NULL));