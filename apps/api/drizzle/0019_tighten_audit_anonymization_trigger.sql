CREATE OR REPLACE FUNCTION "public"."prevent_audit_entry_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Allow FK ON DELETE SET NULL anonymization of actor_user_id, OR explicit LGPD account deletion anonymization
  -- scoped to a transaction via SET LOCAL bianchi.anonymizing_user = 'on' (only keeping actor_user_id or setting NULL).
  IF TG_OP = 'UPDATE'
     AND NEW.id = OLD.id
     AND NEW.entity_type = OLD.entity_type
     AND NEW.entity_id = OLD.entity_id
     AND NEW.transaction_id IS NOT DISTINCT FROM OLD.transaction_id
     AND NEW.action = OLD.action
     AND NEW.created_at = OLD.created_at
     AND (NEW.actor_user_id IS NOT DISTINCT FROM OLD.actor_user_id OR NEW.actor_user_id IS NULL) THEN
    IF (OLD.actor_user_id IS NOT NULL AND NEW.actor_user_id IS NULL AND NEW.changes IS NOT DISTINCT FROM OLD.changes)
       OR current_setting('bianchi.anonymizing_user', true) = 'on' THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'audit_entries is immutable and append-only';
END;
$$;
