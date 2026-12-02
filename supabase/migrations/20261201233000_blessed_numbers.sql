-- Instant prizes ("números bendecidos") chosen by the organizer.
-- Public read is the number, the prize, and a derived status. There is no
-- buyer column. Ganado is only a sold ticket (pago aprobado). Reserved
-- (comprobante pendiente) is No disponible. Available or no ticket is Disponible.
-- Writes are limited to the org owner. The Next.js admin uses the service
-- role after checking membership and a paid plan.

CREATE TABLE public.blessed_numbers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  raffle_id uuid NOT NULL REFERENCES public.raffles (id) ON DELETE CASCADE,
  number integer NOT NULL CHECK (number >= 0),
  prize_kind text NOT NULL CHECK (prize_kind IN ('amount', 'text')),
  prize_amount numeric(12, 2),
  prize_text text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT blessed_numbers_raffle_number_unique UNIQUE (raffle_id, number),
  CONSTRAINT blessed_numbers_prize_check CHECK (
    (
      prize_kind = 'amount'
      AND prize_amount IS NOT NULL
      AND prize_amount > 0
      AND prize_text IS NULL
    )
    OR (
      prize_kind = 'text'
      AND prize_amount IS NULL
      AND prize_text IS NOT NULL
      AND char_length(btrim(prize_text)) BETWEEN 1 AND 80
    )
  )
);

CREATE TRIGGER blessed_numbers_updated_at
  BEFORE UPDATE ON public.blessed_numbers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.blessed_numbers_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.ticket_ranges tr
    WHERE tr.raffle_id = NEW.raffle_id
      AND NEW.number BETWEEN tr.start_number AND tr.end_number
  ) THEN
    RAISE EXCEPTION 'El número % no está entre los boletos de esta rifa', NEW.number;
  END IF;

  SELECT count(*)::integer
  INTO v_count
  FROM public.blessed_numbers existing
  WHERE existing.raffle_id = NEW.raffle_id
    AND existing.id IS DISTINCT FROM NEW.id;

  IF v_count >= 30 THEN
    RAISE EXCEPTION 'Puedes bendecir hasta 30 números';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS blessed_numbers_before_write ON public.blessed_numbers;
CREATE TRIGGER blessed_numbers_before_write
  BEFORE INSERT OR UPDATE ON public.blessed_numbers
  FOR EACH ROW EXECUTE FUNCTION public.blessed_numbers_before_write();

REVOKE ALL ON FUNCTION public.blessed_numbers_before_write() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.blessed_numbers_before_write() TO authenticated, service_role;

ALTER TABLE public.blessed_numbers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.blessed_numbers FROM PUBLIC;
GRANT SELECT ON public.blessed_numbers TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.blessed_numbers TO authenticated;
GRANT ALL ON public.blessed_numbers TO service_role;

CREATE POLICY blessed_numbers_public_select
  ON public.blessed_numbers
  FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.raffles r
      WHERE r.id = blessed_numbers.raffle_id
        AND r.status = 'active'
    )
  );

CREATE POLICY blessed_numbers_owner_select
  ON public.blessed_numbers
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.raffles r
      WHERE r.id = blessed_numbers.raffle_id
        AND public.is_org_owner(r.org_id)
    )
  );

CREATE POLICY blessed_numbers_owner_insert
  ON public.blessed_numbers
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.raffles r
      WHERE r.id = blessed_numbers.raffle_id
        AND public.is_org_owner(r.org_id)
    )
  );

CREATE POLICY blessed_numbers_owner_update
  ON public.blessed_numbers
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.raffles r
      WHERE r.id = blessed_numbers.raffle_id
        AND public.is_org_owner(r.org_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.raffles r
      WHERE r.id = blessed_numbers.raffle_id
        AND public.is_org_owner(r.org_id)
    )
  );

CREATE POLICY blessed_numbers_owner_delete
  ON public.blessed_numbers
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.raffles r
      WHERE r.id = blessed_numbers.raffle_id
        AND public.is_org_owner(r.org_id)
    )
  );

-- Public status without buyer columns. security_invoker keeps the table RLS.
-- sold -> ganado, reserved -> no_disponible, anything else -> disponible.
CREATE VIEW public.blessed_numbers_public
WITH (security_invoker = true) AS
SELECT
  b.id,
  b.raffle_id,
  b.number,
  b.prize_kind,
  b.prize_amount,
  b.prize_text,
  CASE
    WHEN t.status = 'sold' THEN 'ganado'
    WHEN t.status = 'reserved' THEN 'no_disponible'
    ELSE 'disponible'
  END AS status
FROM public.blessed_numbers b
LEFT JOIN public.tickets t
  ON t.raffle_id = b.raffle_id
 AND t.number = b.number
WHERE EXISTS (
  SELECT 1
  FROM public.ticket_ranges tr
  WHERE tr.raffle_id = b.raffle_id
    AND b.number BETWEEN tr.start_number AND tr.end_number
);

REVOKE ALL ON public.blessed_numbers_public FROM PUBLIC;
GRANT SELECT ON public.blessed_numbers_public TO anon, authenticated, service_role;
