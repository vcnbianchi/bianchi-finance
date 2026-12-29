CREATE TABLE "idempotency_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"scope" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"request_hash" char(64) NOT NULL,
	"response_status" integer NOT NULL,
	"response_body" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "idempotency_keys_key_len" CHECK (length("idempotency_keys"."idempotency_key") BETWEEN 8 AND 128),
	CONSTRAINT "idempotency_keys_request_hash_len" CHECK (length("idempotency_keys"."request_hash") = 64),
	CONSTRAINT "idempotency_keys_status_valid" CHECK ("idempotency_keys"."response_status" BETWEEN 200 AND 299),
	CONSTRAINT "idempotency_keys_expires_after_created" CHECK ("idempotency_keys"."expires_at" > "idempotency_keys"."created_at")
);
--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "idempotency_keys_owner_scope_key_uidx" ON "idempotency_keys" USING btree ("owner_user_id","scope","idempotency_key");
--> statement-breakpoint
CREATE INDEX "idempotency_keys_expires_at_idx" ON "idempotency_keys" USING btree ("expires_at");
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "version" integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_version_positive" CHECK ("transactions"."version" >= 1);
--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "import_natural_key" text;
--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_owner_import_natural_key_uidx" ON "transactions" USING btree ("owner_user_id","import_natural_key") WHERE ("transactions"."import_natural_key" IS NOT NULL AND "transactions"."owner_user_id" IS NOT NULL AND "transactions"."cancelled_at" IS NULL);
--> statement-breakpoint
ALTER TABLE "import_batch_items" ADD COLUMN "import_natural_key" text;
