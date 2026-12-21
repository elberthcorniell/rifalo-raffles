-- Replace the public free plan with a 7-day Plus trial at publish time.
-- Existing organizations keep today's free-plan behavior via billing_legacy.
-- Raffles that were already active keep accepting purchases via sales_grandfathered.

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS billing_legacy boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS trial_used_at timestamptz,
  ADD COLUMN IF NOT EXISTS pending_publish_raffle_id uuid;

ALTER TABLE public.raffles
  ADD COLUMN IF NOT EXISTS sales_grandfathered boolean NOT NULL DEFAULT false;

-- Every org that already exists keeps the current free-plan limits and publish rules.
UPDATE public.organizations
SET billing_legacy = true
WHERE billing_legacy = false;

-- Already-published raffles keep selling even if a later subscription lapses.
UPDATE public.raffles
SET sales_grandfathered = true
WHERE status = 'active'
  AND sales_grandfathered = false;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'organizations_pending_publish_raffle_id_fkey'
  ) THEN
    ALTER TABLE public.organizations
      ADD CONSTRAINT organizations_pending_publish_raffle_id_fkey
      FOREIGN KEY (pending_publish_raffle_id)
      REFERENCES public.raffles (id)
      ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS organizations_pending_publish_raffle_id_idx
  ON public.organizations (pending_publish_raffle_id)
  WHERE pending_publish_raffle_id IS NOT NULL;
