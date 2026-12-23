CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"description" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"currency_code" char(3) DEFAULT 'BRL' NOT NULL,
	"occurred_on" date NOT NULL,
	"financial_account_id" uuid,
	"destination_financial_account_id" uuid,
	"statement_id" uuid,
	"category_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transactions_description_not_empty" CHECK (length(btrim("transactions"."description")) >= 1),
	CONSTRAINT "transactions_amount_positive" CHECK ("transactions"."amount_cents" > 0),
	CONSTRAINT "transactions_currency_brl" CHECK ("transactions"."currency_code" = 'BRL'),
	CONSTRAINT "transactions_type_valid" CHECK ("transactions"."type" IN ('income', 'expense', 'transfer', 'statement_payment')),
	CONSTRAINT "transactions_links_consistent" CHECK ((
        ("transactions"."type" = 'income' AND "transactions"."financial_account_id" IS NOT NULL AND "transactions"."destination_financial_account_id" IS NULL AND "transactions"."statement_id" IS NULL)
        OR ("transactions"."type" = 'expense' AND "transactions"."destination_financial_account_id" IS NULL AND (("transactions"."financial_account_id" IS NOT NULL AND "transactions"."statement_id" IS NULL) OR ("transactions"."financial_account_id" IS NULL AND "transactions"."statement_id" IS NOT NULL)))
        OR ("transactions"."type" = 'transfer' AND "transactions"."financial_account_id" IS NOT NULL AND "transactions"."destination_financial_account_id" IS NOT NULL AND "transactions"."financial_account_id" <> "transactions"."destination_financial_account_id" AND "transactions"."statement_id" IS NULL AND "transactions"."category_id" IS NULL)
        OR ("transactions"."type" = 'statement_payment' AND "transactions"."financial_account_id" IS NOT NULL AND "transactions"."destination_financial_account_id" IS NULL AND "transactions"."statement_id" IS NOT NULL AND "transactions"."category_id" IS NULL)
      ))
);
--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_financial_account_id_financial_accounts_id_fk" FOREIGN KEY ("financial_account_id") REFERENCES "public"."financial_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_destination_financial_account_id_financial_accounts_id_fk" FOREIGN KEY ("destination_financial_account_id") REFERENCES "public"."financial_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_statement_id_statements_id_fk" FOREIGN KEY ("statement_id") REFERENCES "public"."statements"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transactions_owner_occurred_idx" ON "transactions" USING btree ("owner_user_id","occurred_on","created_at");--> statement-breakpoint
CREATE INDEX "transactions_owner_type_idx" ON "transactions" USING btree ("owner_user_id","type");--> statement-breakpoint
CREATE INDEX "transactions_owner_account_idx" ON "transactions" USING btree ("owner_user_id","financial_account_id");--> statement-breakpoint
CREATE INDEX "transactions_owner_dest_account_idx" ON "transactions" USING btree ("owner_user_id","destination_financial_account_id");--> statement-breakpoint
CREATE INDEX "transactions_owner_statement_idx" ON "transactions" USING btree ("owner_user_id","statement_id");--> statement-breakpoint
CREATE INDEX "transactions_owner_category_idx" ON "transactions" USING btree ("owner_user_id","category_id");