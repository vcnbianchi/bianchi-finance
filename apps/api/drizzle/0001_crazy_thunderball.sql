CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"name_normalized" text NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categories_name_not_empty" CHECK (length(btrim("categories"."name")) >= 1),
	CONSTRAINT "categories_name_normalized_valid" CHECK ("categories"."name_normalized" = lower(btrim("categories"."name_normalized")))
);
--> statement-breakpoint
CREATE TABLE "credit_cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"closing_day" integer NOT NULL,
	"due_day" integer NOT NULL,
	"currency_code" char(3) DEFAULT 'BRL' NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credit_cards_name_not_empty" CHECK (length(btrim("credit_cards"."name")) >= 1),
	CONSTRAINT "credit_cards_closing_day_range" CHECK ("credit_cards"."closing_day" BETWEEN 1 AND 31),
	CONSTRAINT "credit_cards_due_day_range" CHECK ("credit_cards"."due_day" BETWEEN 1 AND 31),
	CONSTRAINT "credit_cards_currency_brl" CHECK ("credit_cards"."currency_code" = 'BRL')
);
--> statement-breakpoint
CREATE TABLE "financial_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"initial_balance_cents" bigint DEFAULT 0 NOT NULL,
	"currency_code" char(3) DEFAULT 'BRL' NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "financial_accounts_name_not_empty" CHECK (length(btrim("financial_accounts"."name")) >= 1),
	CONSTRAINT "financial_accounts_type_valid" CHECK ("financial_accounts"."type" IN ('checking', 'savings', 'cash', 'digital_wallet')),
	CONSTRAINT "financial_accounts_currency_brl" CHECK ("financial_accounts"."currency_code" = 'BRL')
);
--> statement-breakpoint
CREATE TABLE "statements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"credit_card_id" uuid NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"reference_year" integer NOT NULL,
	"reference_month" integer NOT NULL,
	"closing_date" date NOT NULL,
	"due_date" date NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "statements_reference_year_valid" CHECK ("statements"."reference_year" BETWEEN 2000 AND 2100),
	CONSTRAINT "statements_reference_month_valid" CHECK ("statements"."reference_month" BETWEEN 1 AND 12),
	CONSTRAINT "statements_status_valid" CHECK ("statements"."status" IN ('open', 'closed', 'paid')),
	CONSTRAINT "statements_due_after_closing" CHECK ("statements"."due_date" >= "statements"."closing_date")
);
--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_cards" ADD CONSTRAINT "credit_cards_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "financial_accounts" ADD CONSTRAINT "financial_accounts_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "statements" ADD CONSTRAINT "statements_credit_card_id_credit_cards_id_fk" FOREIGN KEY ("credit_card_id") REFERENCES "public"."credit_cards"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "statements" ADD CONSTRAINT "statements_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "categories_owner_idx" ON "categories" USING btree ("owner_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "categories_owner_active_name_uidx" ON "categories" USING btree ("owner_user_id","name_normalized") WHERE "categories"."archived_at" IS NULL;--> statement-breakpoint
CREATE INDEX "credit_cards_owner_idx" ON "credit_cards" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "financial_accounts_owner_idx" ON "financial_accounts" USING btree ("owner_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "statements_card_period_uidx" ON "statements" USING btree ("credit_card_id","reference_year","reference_month");--> statement-breakpoint
CREATE INDEX "statements_owner_idx" ON "statements" USING btree ("owner_user_id");