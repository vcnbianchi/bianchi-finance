CREATE TABLE "imported_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"document_type" text NOT NULL,
	"original_filename" text NOT NULL,
	"mime_type" text DEFAULT 'application/pdf' NOT NULL,
	"size_bytes" integer NOT NULL,
	"storage_key" text NOT NULL,
	"sha256_hash" char(64) NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "imported_documents_type_valid" CHECK ("imported_documents"."document_type" IN ('statement', 'bank_extract', 'receipt')),
	CONSTRAINT "imported_documents_filename_valid" CHECK (length(btrim("imported_documents"."original_filename")) BETWEEN 1 AND 255),
	CONSTRAINT "imported_documents_mime_pdf" CHECK ("imported_documents"."mime_type" = 'application/pdf'),
	CONSTRAINT "imported_documents_size_valid" CHECK ("imported_documents"."size_bytes" BETWEEN 1 AND 10485760),
	CONSTRAINT "imported_documents_storage_key_valid" CHECK (length(btrim("imported_documents"."storage_key")) >= 36),
	CONSTRAINT "imported_documents_sha256_len" CHECK (length("imported_documents"."sha256_hash") = 64)
);
--> statement-breakpoint
ALTER TABLE "imported_documents" ADD CONSTRAINT "imported_documents_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "imported_documents_storage_key_uidx" ON "imported_documents" USING btree ("storage_key");--> statement-breakpoint
CREATE INDEX "imported_documents_owner_created_idx" ON "imported_documents" USING btree ("owner_user_id","created_at");--> statement-breakpoint
CREATE INDEX "imported_documents_owner_sha256_idx" ON "imported_documents" USING btree ("owner_user_id","sha256_hash");