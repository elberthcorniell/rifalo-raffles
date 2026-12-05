-- WhatsApp of the raffle owner or admin, so Rifalo can help them sell.
-- Not organizations.phone (the public number on the storefront) and not
-- customers.whatsapp (the buyer). It is not a column on profiles: any org
-- member can read every profile row, and this number should not travel with
-- that select.
-- No policies for anon or authenticated. The admin API writes with the
-- service role after requireOrgAdmin, same as org_meta_pixels.

CREATE TABLE public.profile_whatsapp (
  user_id uuid PRIMARY KEY REFERENCES public.profiles (id) ON DELETE CASCADE,
  whatsapp text NOT NULL,
  collected_at timestamptz NOT NULL DEFAULT now(),
  consent_at timestamptz NOT NULL,
  CONSTRAINT profile_whatsapp_e164 CHECK (whatsapp ~ '^\+[1-9][0-9]{7,14}$')
);

COMMENT ON TABLE public.profile_whatsapp IS
  'E.164 WhatsApp of an org owner or admin, collected so Rifalo can help them run raffles.';
COMMENT ON COLUMN public.profile_whatsapp.consent_at IS
  'When the user agreed to be contacted by Rifalo on WhatsApp about their raffles.';

ALTER TABLE public.profile_whatsapp ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.profile_whatsapp FROM PUBLIC;
REVOKE ALL ON public.profile_whatsapp FROM anon;
REVOKE ALL ON public.profile_whatsapp FROM authenticated;
GRANT ALL ON public.profile_whatsapp TO service_role;
