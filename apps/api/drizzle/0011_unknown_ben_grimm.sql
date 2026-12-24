CREATE TABLE "transaction_shares" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transaction_id" uuid NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"participant_user_id" uuid,
	"invited_email_normalized" text NOT NULL,
	"role" text NOT NULL,
	"visibility_scope" text DEFAULT 'full' NOT NULL,
	"invitation_status" text DEFAULT 'pending' NOT NULL,
	"share_amount_cents" bigint NOT NULL,
	"share_percentage_bps" integer,
	"currency_code" char(3) DEFAULT 'BRL' NOT NULL,
	"category_id" uuid,
	"private_notes" text,
	"responded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transaction_shares_role_valid" CHECK ("transaction_shares"."role" IN ('owner', 'editor', 'viewer')),
	CONSTRAINT "transaction_shares_visibility_valid" CHECK ("transaction_shares"."visibility_scope" IN ('full', 'restricted')),
	CONSTRAINT "transaction_shares_visibility_by_role" CHECK (("transaction_shares"."role" = 'viewer' OR "transaction_shares"."visibility_scope" = 'full')),
	CONSTRAINT "transaction_shares_status_valid" CHECK ("transaction_shares"."invitation_status" IN ('accepted', 'pending', 'declined', 'pending_reconfirmation')),
	CONSTRAINT "transaction_shares_owner_accepted" CHECK (("transaction_shares"."role" <> 'owner' OR ("transaction_shares"."invitation_status" = 'accepted' AND "transaction_shares"."participant_user_id" = "transaction_shares"."owner_user_id"))),
	CONSTRAINT "transaction_shares_amount_positive" CHECK ("transaction_shares"."share_amount_cents" > 0),
	CONSTRAINT "transaction_shares_currency_brl" CHECK ("transaction_shares"."currency_code" = 'BRL'),
	CONSTRAINT "transaction_shares_percentage_bps_valid" CHECK (("transaction_shares"."share_percentage_bps" IS NULL OR "transaction_shares"."share_percentage_bps" BETWEEN 1 AND 9999)),
	CONSTRAINT "transaction_shares_email_valid" CHECK ("transaction_shares"."invited_email_normalized" = lower(btrim("transaction_shares"."invited_email_normalized")) AND position('@' in "transaction_shares"."invited_email_normalized") > 1),
	CONSTRAINT "transaction_shares_notes_len" CHECK (("transaction_shares"."private_notes" IS NULL OR length("transaction_shares"."private_notes") <= 1000))
);
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "split_rule" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "private_notes" text;--> statement-breakpoint
ALTER TABLE "transaction_shares" ADD CONSTRAINT "transaction_shares_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_shares" ADD CONSTRAINT "transaction_shares_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_shares" ADD CONSTRAINT "transaction_shares_participant_user_id_users_id_fk" FOREIGN KEY ("participant_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_shares" ADD CONSTRAINT "transaction_shares_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "transaction_shares_tx_email_uidx" ON "transaction_shares" USING btree ("transaction_id","invited_email_normalized");--> statement-breakpoint
CREATE UNIQUE INDEX "transaction_shares_tx_participant_uidx" ON "transaction_shares" USING btree ("transaction_id","participant_user_id") WHERE "transaction_shares"."participant_user_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "transaction_shares_tx_owner_role_uidx" ON "transaction_shares" USING btree ("transaction_id") WHERE "transaction_shares"."role" = 'owner';--> statement-breakpoint
CREATE INDEX "transaction_shares_participant_status_idx" ON "transaction_shares" USING btree ("participant_user_id","invitation_status");--> statement-breakpoint
CREATE INDEX "transaction_shares_invited_email_unlinked_idx" ON "transaction_shares" USING btree ("invited_email_normalized") WHERE "transaction_shares"."participant_user_id" IS NULL;--> statement-breakpoint
CREATE INDEX "transaction_shares_owner_idx" ON "transaction_shares" USING btree ("owner_user_id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_split_rule_valid" CHECK (("transactions"."split_rule" IS NULL OR ("transactions"."split_rule" IN ('equal', 'fixed_amount', 'percentage') AND "transactions"."type" IN ('income', 'expense'))));--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_private_notes_len" CHECK (("transactions"."private_notes" IS NULL OR length("transactions"."private_notes") <= 1000));