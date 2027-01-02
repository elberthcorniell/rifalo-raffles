-- Floating WhatsApp button on the public storefront.
-- Reuses organizations.phone (the public Teléfono / WhatsApp field).
-- Off until the organizer turns it on.

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS whatsapp_button_enabled boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.organizations.whatsapp_button_enabled IS
  'When true and organizations.phone has a usable number, the public home and raffle pages show a WhatsApp button.';
