-- Unlimited owners store their own Meta pixel id and CAPI token here.
-- The token column holds ciphertext only. It is not a column on organizations,
-- so a select * of that table cannot return it.
-- No policies: anon and authenticated cannot read or write. The Next.js
-- admin API uses the service role after checking the effective plan.

CREATE TABLE public.org_meta_pixels (
  org_id uuid PRIMARY KEY REFERENCES public.organizations (id) ON DELETE CASCADE,
  pixel_id text NOT NULL,
  capi_token_ciphertext text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT org_meta_pixels_pixel_id_check CHECK (pixel_id ~ '^[0-9]{5,20}$'),
  CONSTRAINT org_meta_pixels_ciphertext_len CHECK (
    char_length(capi_token_ciphertext) BETWEEN 40 AND 4000
  )
);

CREATE TRIGGER org_meta_pixels_updated_at
  BEFORE UPDATE ON public.org_meta_pixels
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.org_meta_pixels ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.org_meta_pixels FROM PUBLIC;
REVOKE ALL ON public.org_meta_pixels FROM anon;
REVOKE ALL ON public.org_meta_pixels FROM authenticated;
GRANT ALL ON public.org_meta_pixels TO service_role;
