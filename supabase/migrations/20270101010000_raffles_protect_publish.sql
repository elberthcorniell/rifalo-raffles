-- Members could publish a raffle straight from the browser, skipping the plan check.
-- Publishing (moving a raffle into 'active', or inserting one as 'active') is only
-- allowed for the server (service role) or the database owner. Other status
-- transitions and edits to already-active raffles are unaffected.

CREATE OR REPLACE FUNCTION public.protect_raffle_publish() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF auth.role() = 'service_role' OR current_user IN ('postgres', 'supabase_admin') THEN
    RETURN NEW;
  END IF;
  IF NEW.status = 'active' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'active') THEN
    RAISE EXCEPTION 'Publishing a raffle is only allowed through the server'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS raffles_protect_publish ON public.raffles;
CREATE TRIGGER raffles_protect_publish BEFORE INSERT OR UPDATE ON public.raffles
  FOR EACH ROW EXECUTE FUNCTION public.protect_raffle_publish();
