-- Keep display_number padding stable when generate_ticket_range is called
-- for sub-ranges. Batches that insert the highest numbers first leave a
-- max ticket number the later batches can pad against.

CREATE OR REPLACE FUNCTION private.generate_ticket_range(
  p_raffle_id uuid,
  p_start integer,
  p_end integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
  v_range_id uuid;
  v_pad integer;
  v_overlap boolean;
  v_pad_end integer;
BEGIN
  IF p_start IS NULL OR p_end IS NULL OR p_end < p_start THEN
    RAISE EXCEPTION 'Invalid range: start=% end=%', p_start, p_end;
  END IF;

  IF p_end - p_start + 1 > 100000 THEN
    RAISE EXCEPTION 'Range too large (max 100000 tickets)';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.raffles WHERE id = p_raffle_id) THEN
    RAISE EXCEPTION 'Raffle not found';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.tickets t
    WHERE t.raffle_id = p_raffle_id
      AND t.number BETWEEN p_start AND p_end
  ) INTO v_overlap;

  IF v_overlap THEN
    RAISE EXCEPTION 'Ticket numbers overlap an existing range for this raffle';
  END IF;

  SELECT GREATEST(
    p_end,
    COALESCE((SELECT MAX(t.number) FROM public.tickets t WHERE t.raffle_id = p_raffle_id), p_end)
  ) INTO v_pad_end;

  v_pad := length(v_pad_end::text);
  IF v_pad < 4 THEN
    v_pad := 4;
  END IF;

  INSERT INTO public.ticket_ranges (raffle_id, start_number, end_number)
  VALUES (p_raffle_id, p_start, p_end)
  RETURNING id INTO v_range_id;

  INSERT INTO public.tickets (raffle_id, number, display_number, status, range_id)
  SELECT
    p_raffle_id,
    g.n,
    private.pad_ticket_number(g.n, v_pad),
    'available',
    v_range_id
  FROM generate_series(p_start, p_end) AS g(n);

  RETURN v_range_id;
END;
$$;
