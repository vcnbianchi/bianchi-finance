-- Enforce append-only immutability on direct DELETE from audit_entries while permitting FK ON DELETE CASCADE
-- (e.g., private transaction deletion or account deletion in TASK-013, which runs at pg_trigger_depth() > 1).
CREATE OR REPLACE FUNCTION "public"."prevent_audit_entry_delete"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF pg_trigger_depth() <= 1 THEN
    RAISE EXCEPTION 'audit_entries is immutable and cannot be directly deleted';
  END IF;
  RETURN OLD;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "audit_entries_immutable_delete_trg"
BEFORE DELETE ON "public"."audit_entries"
FOR EACH ROW
EXECUTE FUNCTION "public"."prevent_audit_entry_delete"();
