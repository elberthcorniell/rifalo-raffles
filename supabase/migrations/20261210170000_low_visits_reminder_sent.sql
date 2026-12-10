-- One 24h low-visits reminder per raffle. Service role writes the stamp.
-- Org members cannot set or clear it.

ALTER TABLE public.raffles
  ADD COLUMN IF NOT EXISTS low_visits_reminder_sent_at timestamptz;

COMMENT ON COLUMN public.raffles.low_visits_reminder_sent_at IS
  'When the 24h low-visits reminder was emailed. Null means it has not been sent.';

CREATE INDEX IF NOT EXISTS raffles_low_visits_reminder_idx
  ON public.raffles (created_at)
  WHERE status = 'active' AND low_visits_reminder_sent_at IS NULL;

CREATE OR REPLACE FUNCTION public.protect_raffle_verification()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  NEW.verification_status := OLD.verification_status;
  NEW.verification_requested_at := OLD.verification_requested_at;
  NEW.verification_reviewed_at := OLD.verification_reviewed_at;
  NEW.verification_note := OLD.verification_note;
  NEW.verification_response_email_for := OLD.verification_response_email_for;
  NEW.low_visits_reminder_sent_at := OLD.low_visits_reminder_sent_at;
  RETURN NEW;
END;
$$;
