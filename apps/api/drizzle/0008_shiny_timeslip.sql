ALTER TABLE "imported_documents" DROP CONSTRAINT "imported_documents_storage_key_valid";--> statement-breakpoint
ALTER TABLE "imported_documents" DROP CONSTRAINT "imported_documents_sha256_len";--> statement-breakpoint
DROP INDEX "imported_documents_owner_created_idx";--> statement-breakpoint
ALTER TABLE "imported_documents" ALTER COLUMN "storage_key" SET DATA TYPE uuid USING "storage_key"::uuid;--> statement-breakpoint
CREATE INDEX "imported_documents_owner_created_idx" ON "imported_documents" USING btree ("owner_user_id","created_at") WHERE "imported_documents"."deleted_at" IS NULL;--> statement-breakpoint
ALTER TABLE "imported_documents" ADD CONSTRAINT "imported_documents_sha256_hex" CHECK ("imported_documents"."sha256_hash" ~ '^[0-9a-f]{64}$');