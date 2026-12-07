-- Several placed winners per raffle. The admin API records them with the
-- service role after the same org-member check as the other raffle routes.
-- A row is allowed only for a sold ticket on a confirmed paid purchase.
-- Buyer contact is not granted to anon. The public page reads through the
-- service role and returns the name, place, and ticket only.

CREATE TABLE public.raffle_winners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES public.organizations (id) ON DELETE CASCADE,
  raffle_id uuid NOT NULL REFERENCES public.raffles (id) ON DELETE CASCADE,
  place integer NOT NULL CHECK (place BETWEEN 1 AND 100),
  ticket_id uuid NOT NULL REFERENCES public.tickets (id) ON DELETE CASCADE,
  ticket_number integer NOT NULL CHECK (ticket_number >= 0),
  display_number text NOT NULL,
  purchase_id uuid NOT NULL REFERENCES public.purchases (id) ON DELETE CASCADE,
  buyer_name text NOT NULL,
  buyer_contact text NOT NULL DEFAULT '',
  prize text NOT NULL CHECK (char_length(btrim(prize)) BETWEEN 1 AND 200),
  delivered boolean NOT NULL DEFAULT false,
  delivered_at timestamptz,
  note text CHECK (note IS NULL OR char_length(note) <= 500),
  pick_method text NOT NULL CHECK (pick_method IN ('random', 'manual')),
  picked_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT raffle_winners_place_unique UNIQUE (raffle_id, place),
  CONSTRAINT raffle_winners_ticket_unique UNIQUE (raffle_id, ticket_id),
  CONSTRAINT raffle_winners_delivered_at_check CHECK (
    (delivered = false AND delivered_at IS NULL)
    OR (delivered = true AND delivered_at IS NOT NULL)
  )
);

CREATE INDEX raffle_winners_org_picked_idx
  ON public.raffle_winners (org_id, picked_at DESC);
CREATE INDEX raffle_winners_ticket_idx ON public.raffle_winners (ticket_id);
CREATE INDEX raffle_winners_purchase_idx ON public.raffle_winners (purchase_id);

CREATE TRIGGER raffle_winners_updated_at
  BEFORE UPDATE ON public.raffle_winners
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.raffle_winners_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_org_id uuid;
  v_ticket_raffle uuid;
  v_ticket_number integer;
  v_display_number text;
  v_ticket_status text;
  v_ticket_purchase uuid;
  v_purchase_raffle uuid;
  v_purchase_org uuid;
  v_purchase_status text;
  v_purchase_kind text;
  v_customer_id uuid;
  v_buyer_name text;
  v_buyer_whatsapp text;
  v_buyer_email text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.raffle_id IS DISTINCT FROM OLD.raffle_id
      OR NEW.org_id IS DISTINCT FROM OLD.org_id
      OR NEW.ticket_id IS DISTINCT FROM OLD.ticket_id
      OR NEW.purchase_id IS DISTINCT FROM OLD.purchase_id
      OR NEW.ticket_number IS DISTINCT FROM OLD.ticket_number
      OR NEW.display_number IS DISTINCT FROM OLD.display_number
      OR NEW.buyer_name IS DISTINCT FROM OLD.buyer_name
      OR NEW.buyer_contact IS DISTINCT FROM OLD.buyer_contact
      OR NEW.pick_method IS DISTINCT FROM OLD.pick_method
      OR NEW.place IS DISTINCT FROM OLD.place
      OR NEW.picked_at IS DISTINCT FROM OLD.picked_at
      OR NEW.created_at IS DISTINCT FROM OLD.created_at
    THEN
      RAISE EXCEPTION 'No puedes cambiar el boleto ni el comprador de un ganador.';
    END IF;

    NEW.prize := btrim(coalesce(NEW.prize, ''));
    IF char_length(NEW.prize) < 1 OR char_length(NEW.prize) > 200 THEN
      RAISE EXCEPTION 'Escribe el premio de este lugar.';
    END IF;
    NEW.note := nullif(btrim(coalesce(NEW.note, '')), '');
    IF NEW.note IS NOT NULL AND char_length(NEW.note) > 500 THEN
      RAISE EXCEPTION 'La nota es muy larga.';
    END IF;

    IF NEW.delivered AND NEW.delivered_at IS NULL THEN
      NEW.delivered_at := now();
    ELSIF NOT NEW.delivered THEN
      NEW.delivered_at := NULL;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.place IS NULL OR NEW.place < 1 OR NEW.place > 100 THEN
    RAISE EXCEPTION 'El lugar debe ser un número del 1 al 100.';
  END IF;
  IF NEW.pick_method NOT IN ('random', 'manual') THEN
    RAISE EXCEPTION 'Elige si el sorteo es al azar o manual.';
  END IF;

  NEW.prize := btrim(coalesce(NEW.prize, ''));
  IF char_length(NEW.prize) < 1 OR char_length(NEW.prize) > 200 THEN
    RAISE EXCEPTION 'Escribe el premio de este lugar.';
  END IF;
  NEW.note := nullif(btrim(coalesce(NEW.note, '')), '');
  IF NEW.note IS NOT NULL AND char_length(NEW.note) > 500 THEN
    RAISE EXCEPTION 'La nota es muy larga.';
  END IF;

  SELECT r.org_id
  INTO v_org_id
  FROM public.raffles r
  WHERE r.id = NEW.raffle_id;

  IF v_org_id IS NULL OR v_org_id IS DISTINCT FROM NEW.org_id THEN
    RAISE EXCEPTION 'La rifa no pertenece a esta organización.';
  END IF;

  SELECT t.raffle_id, t.number, t.display_number, t.status, t.purchase_id
  INTO v_ticket_raffle, v_ticket_number, v_display_number, v_ticket_status, v_ticket_purchase
  FROM public.tickets t
  WHERE t.id = NEW.ticket_id;

  IF NOT FOUND OR v_ticket_raffle IS DISTINCT FROM NEW.raffle_id THEN
    RAISE EXCEPTION 'Ese boleto no pertenece a esta rifa.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.raffle_winners existing
    WHERE existing.raffle_id = NEW.raffle_id
      AND existing.ticket_id = NEW.ticket_id
  ) THEN
    RAISE EXCEPTION 'Ese boleto ya ganó un lugar en esta rifa.';
  END IF;

  IF v_ticket_purchase IS NULL THEN
    RAISE EXCEPTION 'Ese boleto no fue comprado.';
  END IF;

  SELECT p.raffle_id, p.org_id, p.status, p.kind, p.customer_id
  INTO v_purchase_raffle, v_purchase_org, v_purchase_status, v_purchase_kind, v_customer_id
  FROM public.purchases p
  WHERE p.id = v_ticket_purchase;

  IF NOT FOUND
    OR v_purchase_raffle IS DISTINCT FROM NEW.raffle_id
    OR v_purchase_org IS DISTINCT FROM NEW.org_id
  THEN
    RAISE EXCEPTION 'Ese boleto no pertenece a una compra de esta rifa.';
  END IF;

  IF v_purchase_status = 'rejected' THEN
    RAISE EXCEPTION 'Ese boleto no está pagado. La compra fue rechazada.';
  END IF;
  IF v_purchase_kind = 'referral_reward' THEN
    RAISE EXCEPTION 'Ese boleto es un premio de referido, no una compra pagada.';
  END IF;
  IF v_purchase_status = 'pending' OR v_ticket_status = 'reserved' THEN
    RAISE EXCEPTION 'Ese boleto todavía no está pagado. La compra sigue pendiente.';
  END IF;
  IF v_ticket_status IS DISTINCT FROM 'sold'
    OR v_purchase_status IS DISTINCT FROM 'confirmed'
    OR v_purchase_kind IS DISTINCT FROM 'paid'
  THEN
    RAISE EXCEPTION 'Ese boleto no está pagado. Solo puedes elegir boletos de compras confirmadas.';
  END IF;

  SELECT c.name, c.whatsapp, c.email
  INTO v_buyer_name, v_buyer_whatsapp, v_buyer_email
  FROM public.customers c
  WHERE c.id = v_customer_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No encontramos al comprador de ese boleto.';
  END IF;

  NEW.purchase_id := v_ticket_purchase;
  NEW.ticket_number := v_ticket_number;
  NEW.display_number := v_display_number;
  NEW.buyer_name := coalesce(nullif(btrim(v_buyer_name), ''), 'Sin nombre');
  NEW.buyer_contact := coalesce(
    nullif(btrim(coalesce(v_buyer_whatsapp, '')), ''),
    nullif(btrim(coalesce(v_buyer_email, '')), ''),
    ''
  );
  IF NEW.picked_at IS NULL THEN
    NEW.picked_at := now();
  END IF;
  IF NOT NEW.delivered THEN
    NEW.delivered_at := NULL;
  ELSIF NEW.delivered_at IS NULL THEN
    NEW.delivered_at := now();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS raffle_winners_before_write ON public.raffle_winners;
CREATE TRIGGER raffle_winners_before_write
  BEFORE INSERT OR UPDATE ON public.raffle_winners
  FOR EACH ROW EXECUTE FUNCTION public.raffle_winners_before_write();

REVOKE ALL ON FUNCTION public.raffle_winners_before_write() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.raffle_winners_before_write() TO authenticated, service_role;

ALTER TABLE public.raffle_winners ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.raffle_winners FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.raffle_winners TO authenticated, service_role;

-- Same membership rule as raffles: owner and admin of the organization.
CREATE POLICY raffle_winners_member_all ON public.raffle_winners
  FOR ALL TO authenticated
  USING (public.is_org_member(org_id))
  WITH CHECK (public.is_org_member(org_id));
