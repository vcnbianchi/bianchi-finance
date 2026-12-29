ALTER TABLE "users" ADD COLUMN "email_verified_at" timestamp with time zone;
--> statement-breakpoint
UPDATE "users" SET "email_verified_at" = "created_at" WHERE "email_verified_at" IS NULL;
--> statement-breakpoint
CREATE TABLE "auth_action_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"purpose" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "auth_action_tokens_purpose_valid" CHECK ("auth_action_tokens"."purpose" IN ('email_verification', 'password_reset')),
	CONSTRAINT "auth_action_tokens_token_hash_sha256_len" CHECK (length("auth_action_tokens"."token_hash") = 64),
	CONSTRAINT "auth_action_tokens_expires_after_created" CHECK ("auth_action_tokens"."expires_at" > "auth_action_tokens"."created_at")
);
--> statement-breakpoint
ALTER TABLE "auth_action_tokens" ADD CONSTRAINT "auth_action_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "auth_action_tokens_token_hash_uidx" ON "auth_action_tokens" USING btree ("token_hash");
--> statement-breakpoint
CREATE INDEX "auth_action_tokens_user_purpose_idx" ON "auth_action_tokens" USING btree ("user_id","purpose");
--> statement-breakpoint
CREATE INDEX "auth_action_tokens_expires_at_idx" ON "auth_action_tokens" USING btree ("expires_at");
