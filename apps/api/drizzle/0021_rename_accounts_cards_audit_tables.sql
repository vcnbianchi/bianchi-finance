-- ADR-0007: Rename PostgreSQL tables to align 1:1 with DDD domain modules:
-- financial_accounts -> accounts, credit_cards -> cards, audit_entries -> audit.
-- PostgreSQL binds foreign keys, indexes, and triggers by OID, preserving all
-- referential integrity and audit immutability triggers automatically.

ALTER TABLE "public"."financial_accounts" RENAME TO "accounts";
--> statement-breakpoint
ALTER TABLE "public"."credit_cards" RENAME TO "cards";
--> statement-breakpoint
ALTER TABLE "public"."audit_entries" RENAME TO "audit";
