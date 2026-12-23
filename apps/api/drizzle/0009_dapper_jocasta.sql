CREATE TABLE "import_batch_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"import_batch_id" uuid NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"line_order" integer NOT NULL,
	"type" text NOT NULL,
	"description" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"occurred_on" date NOT NULL,
	"financial_account_id" uuid,
	"credit_card_id" uuid,
	"category_id" uuid,
	"possible_duplicate" boolean DEFAULT false NOT NULL,
	"candidate_transaction_id" uuid,
	"action" text DEFAULT 'import' NOT NULL,
	"linked_transaction_id" uuid,
	"created_transaction_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "import_batch_items_line_order_positive" CHECK ("import_batch_items"."line_order" >= 1),
	CONSTRAINT "import_batch_items_type_valid" CHECK ("import_batch_items"."type" IN ('income', 'expense')),
	CONSTRAINT "import_batch_items_description_valid" CHECK (length(btrim("import_batch_items"."description")) BETWEEN 1 AND 200),
	CONSTRAINT "import_batch_items_amount_positive" CHECK ("import_batch_items"."amount_cents" > 0),
	CONSTRAINT "import_batch_items_action_valid" CHECK ("import_batch_items"."action" IN ('import', 'ignore', 'link')),
	CONSTRAINT "import_batch_items_destination_exclusive" CHECK (NOT ("import_batch_items"."financial_account_id" IS NOT NULL AND "import_batch_items"."credit_card_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "import_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"imported_document_id" uuid NOT NULL,
	"status" text DEFAULT 'processing' NOT NULL,
	"is_duplicate_document" boolean DEFAULT false NOT NULL,
	"duplicate_of_document_id" uuid,
	"default_financial_account_id" uuid,
	"default_credit_card_id" uuid,
	"idempotency_key" text,
	"error_message" text,
	"warnings_json" text DEFAULT '[]' NOT NULL,
	"confirmed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "import_batches_status_valid" CHECK ("import_batches"."status" IN ('processing', 'ready_for_review', 'confirmed', 'cancelled', 'failed')),
	CONSTRAINT "import_batches_default_destination_exclusive" CHECK (NOT ("import_batches"."default_financial_account_id" IS NOT NULL AND "import_batches"."default_credit_card_id" IS NOT NULL)),
	CONSTRAINT "import_batches_confirmed_has_idempotency" CHECK (("import_batches"."status" <> 'confirmed' OR ("import_batches"."idempotency_key" IS NOT NULL AND length(btrim("import_batches"."idempotency_key")) >= 8 AND "import_batches"."confirmed_at" IS NOT NULL)))
);
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "imported_document_id" uuid;--> statement-breakpoint
ALTER TABLE "import_batch_items" ADD CONSTRAINT "import_batch_items_import_batch_id_import_batches_id_fk" FOREIGN KEY ("import_batch_id") REFERENCES "public"."import_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batch_items" ADD CONSTRAINT "import_batch_items_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batch_items" ADD CONSTRAINT "import_batch_items_financial_account_id_financial_accounts_id_fk" FOREIGN KEY ("financial_account_id") REFERENCES "public"."financial_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batch_items" ADD CONSTRAINT "import_batch_items_credit_card_id_credit_cards_id_fk" FOREIGN KEY ("credit_card_id") REFERENCES "public"."credit_cards"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batch_items" ADD CONSTRAINT "import_batch_items_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batch_items" ADD CONSTRAINT "import_batch_items_candidate_transaction_id_transactions_id_fk" FOREIGN KEY ("candidate_transaction_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batch_items" ADD CONSTRAINT "import_batch_items_linked_transaction_id_transactions_id_fk" FOREIGN KEY ("linked_transaction_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batch_items" ADD CONSTRAINT "import_batch_items_created_transaction_id_transactions_id_fk" FOREIGN KEY ("created_transaction_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_imported_document_id_imported_documents_id_fk" FOREIGN KEY ("imported_document_id") REFERENCES "public"."imported_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_duplicate_of_document_id_imported_documents_id_fk" FOREIGN KEY ("duplicate_of_document_id") REFERENCES "public"."imported_documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_default_financial_account_id_financial_accounts_id_fk" FOREIGN KEY ("default_financial_account_id") REFERENCES "public"."financial_accounts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_default_credit_card_id_credit_cards_id_fk" FOREIGN KEY ("default_credit_card_id") REFERENCES "public"."credit_cards"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "import_batch_items_batch_order_uidx" ON "import_batch_items" USING btree ("import_batch_id","line_order");--> statement-breakpoint
CREATE INDEX "import_batch_items_batch_idx" ON "import_batch_items" USING btree ("import_batch_id");--> statement-breakpoint
CREATE INDEX "import_batch_items_owner_idx" ON "import_batch_items" USING btree ("owner_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "import_batches_document_uidx" ON "import_batches" USING btree ("imported_document_id");--> statement-breakpoint
CREATE UNIQUE INDEX "import_batches_owner_idempotency_uidx" ON "import_batches" USING btree ("owner_user_id","idempotency_key") WHERE "import_batches"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "import_batches_owner_created_idx" ON "import_batches" USING btree ("owner_user_id","created_at");--> statement-breakpoint
CREATE INDEX "import_batches_status_created_idx" ON "import_batches" USING btree ("status","created_at");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_imported_document_id_imported_documents_id_fk" FOREIGN KEY ("imported_document_id") REFERENCES "public"."imported_documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transactions_owner_imported_doc_idx" ON "transactions" USING btree ("owner_user_id","imported_document_id") WHERE "transactions"."imported_document_id" IS NOT NULL;