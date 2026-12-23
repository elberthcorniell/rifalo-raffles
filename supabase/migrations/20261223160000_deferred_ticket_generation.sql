-- Defer ticket inserts so publish can return before large ranges finish.
-- Existing raffles stay ready. New jobs record the requested span and progress.

ALTER TABLE public.raffles
  ADD COLUMN IF NOT EXISTS tickets_status text NOT NULL DEFAULT 'ready',
  ADD COLUMN IF NOT EXISTS tickets_target integer,
  ADD COLUMN IF NOT EXISTS tickets_generated integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tickets_gen_start integer,
  ADD COLUMN IF NOT EXISTS tickets_gen_end integer,
  ADD COLUMN IF NOT EXISTS tickets_gen_next integer,
  ADD COLUMN IF NOT EXISTS tickets_gen_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tickets_gen_error text,
  ADD COLUMN IF NOT EXISTS tickets_gen_heartbeat_at timestamptz;

ALTER TABLE public.raffles
  DROP CONSTRAINT IF EXISTS raffles_tickets_status_check;

ALTER TABLE public.raffles
  ADD CONSTRAINT raffles_tickets_status_check
  CHECK (tickets_status IN ('generating', 'ready', 'failed'));

CREATE INDEX IF NOT EXISTS raffles_tickets_status_generating_idx
  ON public.raffles (tickets_status)
  WHERE tickets_status IN ('generating', 'failed');

-- Idempotent batch insert used by the background generator. Retries of the
-- same span skip numbers that already landed.
CREATE OR REPLACE FUNCTION private.generate_ticket_batch(
  p_raffle_id uuid,
  p_start integer,
  p_end integer
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
  v_range_id uuid;
  v_pad integer;
  v_pad_end integer;
  v_inserted integer;
BEGIN
  IF p_start IS NULL OR p_end IS NULL OR p_end < p_start THEN
    RAISE EXCEPTION 'Invalid range: start=% end=%', p_start, p_end;
  END IF;

  IF p_end - p_start + 1 > 2000 THEN
    RAISE EXCEPTION 'Batch too large (max 2000 tickets)';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.raffles WHERE id = p_raffle_id) THEN
    RAISE EXCEPTION 'Raffle not found';
  END IF;

  SELECT GREATEST(
    p_end,
    COALESCE((SELECT MAX(t.number) FROM public.tickets t WHERE t.raffle_id = p_raffle_id), p_end),
    COALESCE((SELECT r.tickets_gen_end FROM public.raffles r WHERE r.id = p_raffle_id), p_end)
  ) INTO v_pad_end;

  v_pad := length(v_pad_end::text);
  IF v_pad < 4 THEN
    v_pad := 4;
  END IF;

  SELECT id INTO v_range_id
  FROM public.ticket_ranges
  WHERE raffle_id = p_raffle_id
    AND start_number = p_start
    AND end_number = p_end
  LIMIT 1;

  IF v_range_id IS NULL THEN
    INSERT INTO public.ticket_ranges (raffle_id, start_number, end_number)
    VALUES (p_raffle_id, p_start, p_end)
    ON CONFLICT (raffle_id, start_number, end_number) DO UPDATE
      SET end_number = EXCLUDED.end_number
    RETURNING id INTO v_range_id;
  END IF;

  INSERT INTO public.tickets (raffle_id, number, display_number, status, range_id)
  SELECT
    p_raffle_id,
    g.n,
    private.pad_ticket_number(g.n, v_pad),
    'available',
    v_range_id
  FROM generate_series(p_start, p_end) AS g(n)
  ON CONFLICT (raffle_id, number) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_ticket_batch(
  p_raffle_id uuid,
  p_start integer,
  p_end integer
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
  v_org_id uuid;
BEGIN
  SELECT org_id INTO v_org_id FROM public.raffles WHERE id = p_raffle_id;
  IF v_org_id IS NULL THEN
    RAISE EXCEPTION 'Raffle not found';
  END IF;
  IF auth.role() IS DISTINCT FROM 'service_role' AND NOT public.is_org_member(v_org_id) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  RETURN private.generate_ticket_batch(p_raffle_id, p_start, p_end);
END;
$$;

REVOKE ALL ON FUNCTION public.generate_ticket_batch(uuid, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_ticket_batch(uuid, integer, integer) TO authenticated, service_role;
