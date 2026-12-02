-- Replace blessed numbers in one transaction, and hide them from public
-- reads unless the org's effective plan is paid.
--
-- Effective plan matches effectiveOrgPlan in src/lib/billing.ts:
-- plan_override when it is free, plus, or unlimited; otherwise plan when it
-- is one of those; otherwise free. Paid is plus or unlimited.
-- The helper returns only that boolean. It does not expose org columns.
--
-- replace_blessed_numbers is the admin write path (service role, after the
-- API checks membership and plan). Delete and insert run in the caller's
-- transaction, so a failed insert rolls the delete back.

CREATE OR REPLACE FUNCTION public.raffle_has_paid_plan(p_raffle_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan text;
BEGIN
  SELECT CASE
    WHEN o.plan_override IN ('free', 'plus', 'unlimited') THEN o.plan_override
    WHEN o.plan IN ('free', 'plus', 'unlimited') THEN o.plan
    ELSE 'free'
  END
  INTO v_plan
  FROM public.raffles r
  JOIN public.organizations o ON o.id = r.org_id
  WHERE r.id = p_raffle_id;

  RETURN coalesce(v_plan IN ('plus', 'unlimited'), false);
END;
$$;

REVOKE ALL ON FUNCTION public.raffle_has_paid_plan(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.raffle_has_paid_plan(uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.replace_blessed_numbers(
  p_raffle_id uuid,
  p_org_id uuid,
  p_numbers jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_org_id uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF p_numbers IS NOT NULL AND jsonb_typeof(p_numbers) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Los números bendecidos no son válidos';
  END IF;

  SELECT r.org_id
  INTO v_org_id
  FROM public.raffles r
  WHERE r.id = p_raffle_id
  FOR UPDATE;

  IF v_org_id IS NULL OR v_org_id IS DISTINCT FROM p_org_id THEN
    RAISE EXCEPTION 'Rifa no encontrada';
  END IF;

  DELETE FROM public.blessed_numbers
  WHERE raffle_id = p_raffle_id;

  IF p_numbers IS NULL OR jsonb_array_length(p_numbers) = 0 THEN
    RETURN;
  END IF;

  INSERT INTO public.blessed_numbers (
    raffle_id,
    number,
    prize_kind,
    prize_amount,
    prize_text,
    sort_order
  )
  SELECT
    p_raffle_id,
    (item.value ->> 'number')::integer,
    item.value ->> 'prize_kind',
    CASE
      WHEN item.value ->> 'prize_kind' = 'amount'
        THEN (item.value ->> 'prize_amount')::numeric
      ELSE NULL
    END,
    CASE
      WHEN item.value ->> 'prize_kind' = 'text'
        THEN item.value ->> 'prize_text'
      ELSE NULL
    END,
    (item.ordinality - 1)::integer
  FROM jsonb_array_elements(p_numbers) WITH ORDINALITY AS item(value, ordinality);
END;
$$;

REVOKE ALL ON FUNCTION public.replace_blessed_numbers(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_blessed_numbers(uuid, uuid, jsonb) TO service_role;

DROP POLICY IF EXISTS blessed_numbers_public_select ON public.blessed_numbers;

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
    AND public.raffle_has_paid_plan(blessed_numbers.raffle_id)
  );

DROP VIEW IF EXISTS public.blessed_numbers_public;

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
)
AND public.raffle_has_paid_plan(b.raffle_id);

REVOKE ALL ON public.blessed_numbers_public FROM PUBLIC;
GRANT SELECT ON public.blessed_numbers_public TO anon, authenticated, service_role;
