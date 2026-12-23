CREATE TABLE "installment_purchases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"credit_card_id" uuid NOT NULL,
	"category_id" uuid,
	"description" text NOT NULL,
	"total_amount_cents" bigint NOT NULL,
	"total_installments" integer NOT NULL,
	"currency_code" char(3) DEFAULT 'BRL' NOT NULL,
	"purchase_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "installment_purchases_description_not_empty" CHECK (length(btrim("installment_purchases"."description")) >= 1),
	CONSTRAINT "installment_purchases_total_installments_min" CHECK ("installment_purchases"."total_installments" >= 2),
	CONSTRAINT "installment_purchases_total_amount_min" CHECK ("installment_purchases"."total_amount_cents" >= "installment_purchases"."total_installments"),
	CONSTRAINT "installment_purchases_currency_brl" CHECK ("installment_purchases"."currency_code" = 'BRL')
);
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "installment_purchase_id" uuid;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "installment_number" integer;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "total_installments" integer;--> statement-breakpoint
ALTER TABLE "installment_purchases" ADD CONSTRAINT "installment_purchases_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installment_purchases" ADD CONSTRAINT "installment_purchases_credit_card_id_credit_cards_id_fk" FOREIGN KEY ("credit_card_id") REFERENCES "public"."credit_cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "installment_purchases" ADD CONSTRAINT "installment_purchases_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "installment_purchases_owner_date_idx" ON "installment_purchases" USING btree ("owner_user_id","purchase_date");--> statement-breakpoint
CREATE INDEX "installment_purchases_owner_card_idx" ON "installment_purchases" USING btree ("owner_user_id","credit_card_id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_installment_purchase_id_installment_purchases_id_fk" FOREIGN KEY ("installment_purchase_id") REFERENCES "public"."installment_purchases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transactions_owner_installment_purchase_idx" ON "transactions" USING btree ("owner_user_id","installment_purchase_id");--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_installment_purchase_number_uidx" ON "transactions" USING btree ("installment_purchase_id","installment_number") WHERE "transactions"."installment_purchase_id" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_installment_fields_consistent" CHECK ((
        ("transactions"."installment_purchase_id" IS NULL AND "transactions"."installment_number" IS NULL AND "transactions"."total_installments" IS NULL)
        OR (
          "transactions"."installment_purchase_id" IS NOT NULL
          AND "transactions"."type" = 'expense'
          AND "transactions"."statement_id" IS NOT NULL
          AND "transactions"."financial_account_id" IS NULL
          AND "transactions"."total_installments" >= 2
          AND "transactions"."installment_number" BETWEEN 1 AND "transactions"."total_installments"
        )
      ));