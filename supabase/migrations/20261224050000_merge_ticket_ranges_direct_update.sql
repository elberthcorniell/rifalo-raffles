-- Speed up merge_ticket_ranges under the 8s statement_timeout.
-- Update tickets in place by raffle_id + number instead of joining back
-- through tickets_pkey, and move at most 2000 rows per call.

CREATE OR REPLACE FUNCTION private.merge_ticket_ranges(p_raffle_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
  v_budget integer := 2000;
  v_moved integer;
  v_lo integer;
  v_ids uuid[];
  v_starts integer[];
  v_ends integer[];
  v_keep_id uuid;
  v_keep_start integer;
  v_keep_end integer;
  v_absorb_id uuid;
  v_absorb_start integer;
  v_absorb_end integer;
  v_remaining boolean;
  i integer;
BEGIN
  IF p_raffle_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.raffles WHERE id = p_raffle_id
  ) THEN
    RAISE EXCEPTION 'Raffle not found';
  END IF;

  PERFORM 1
  FROM public.ticket_ranges
  WHERE raffle_id = p_raffle_id
  FOR UPDATE;

  LOOP
    SELECT
      coalesce(array_agg(id ORDER BY start_number, end_number, id), ARRAY[]::uuid[]),
      coalesce(array_agg(start_number ORDER BY start_number, end_number, id), ARRAY[]::integer[]),
      coalesce(array_agg(end_number ORDER BY start_number, end_number, id), ARRAY[]::integer[])
    INTO v_ids, v_starts, v_ends
    FROM public.ticket_ranges
    WHERE raffle_id = p_raffle_id;

    IF coalesce(array_length(v_ids, 1), 0) < 2 THEN
      RETURN false;
    END IF;

    v_keep_id := NULL;
    FOR i IN 1 .. array_length(v_ids, 1) - 1 LOOP
      IF v_starts[i + 1] <= v_ends[i] + 1 THEN
        v_keep_id := v_ids[i];
        v_keep_start := v_starts[i];
        v_keep_end := v_ends[i];
        v_absorb_id := v_ids[i + 1];
        v_absorb_start := v_starts[i + 1];
        v_absorb_end := v_ends[i + 1];
        EXIT;
      END IF;
    END LOOP;

    IF v_keep_id IS NULL THEN
      RETURN false;
    END IF;

    SELECT MIN(t.number)
    INTO v_lo
    FROM public.tickets t
    WHERE t.raffle_id = p_raffle_id
      AND t.range_id = v_absorb_id;

    IF v_lo IS NOT NULL THEN
      UPDATE public.tickets
      SET range_id = v_keep_id
      WHERE raffle_id = p_raffle_id
        AND range_id = v_absorb_id
        AND number BETWEEN v_lo AND v_lo + v_budget - 1;

      GET DIAGNOSTICS v_moved = ROW_COUNT;
      v_budget := v_budget - v_moved;
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM public.tickets WHERE range_id = v_absorb_id
    ) INTO v_remaining;

    IF v_remaining THEN
      RETURN true;
    END IF;

    DELETE FROM public.ticket_ranges WHERE id = v_absorb_id;

    UPDATE public.ticket_ranges
    SET
      start_number = LEAST(v_keep_start, v_absorb_start),
      end_number = GREATEST(v_keep_end, v_absorb_end)
    WHERE id = v_keep_id;

    IF v_budget <= 0 THEN
      SELECT
        coalesce(array_agg(start_number ORDER BY start_number, end_number, id), ARRAY[]::integer[]),
        coalesce(array_agg(end_number ORDER BY start_number, end_number, id), ARRAY[]::integer[])
      INTO v_starts, v_ends
      FROM public.ticket_ranges
      WHERE raffle_id = p_raffle_id;

      IF coalesce(array_length(v_starts, 1), 0) < 2 THEN
        RETURN false;
      END IF;

      FOR i IN 1 .. array_length(v_starts, 1) - 1 LOOP
        IF v_starts[i + 1] <= v_ends[i] + 1 THEN
          RETURN true;
        END IF;
      END LOOP;

      RETURN false;
    END IF;
  END LOOP;
END;
$$;
