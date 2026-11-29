-- Platform overview for the superadmin resumen.
-- Days and the current month use America/Santo_Domingo, matching org_ticket_quota.
-- Ticket totals count purchase quantities that are still pending or confirmed.

CREATE INDEX IF NOT EXISTS purchases_submitted_at_idx
  ON public.purchases (submitted_at);

CREATE OR REPLACE FUNCTION public.superadmin_dashboard_stats()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH bounds AS (
    SELECT
      (timezone('America/Santo_Domingo', now()))::date AS today,
      date_trunc('month', timezone('America/Santo_Domingo', now()))
        AT TIME ZONE 'America/Santo_Domingo' AS month_start,
      (date_trunc('month', timezone('America/Santo_Domingo', now())) + interval '1 month')
        AT TIME ZONE 'America/Santo_Domingo' AS month_end
  ),
  range_bounds AS (
    SELECT
      b.today,
      (b.today - 29) AS start_day,
      ((b.today - 29)::timestamp AT TIME ZONE 'America/Santo_Domingo') AS range_start,
      ((b.today + 1)::timestamp AT TIME ZONE 'America/Santo_Domingo') AS range_end,
      b.month_start,
      b.month_end
    FROM bounds b
  ),
  days AS (
    SELECT to_char(d::date, 'YYYY-MM-DD') AS day
    FROM range_bounds rb
    CROSS JOIN LATERAL generate_series(rb.start_day, rb.today, interval '1 day') AS d
  ),
  purchase_days AS (
    SELECT
      to_char((p.submitted_at AT TIME ZONE 'America/Santo_Domingo')::date, 'YYYY-MM-DD') AS day,
      coalesce(sum(p.quantity) FILTER (WHERE p.status = 'confirmed'), 0)::integer AS confirmed,
      coalesce(sum(p.quantity) FILTER (WHERE p.status = 'pending'), 0)::integer AS pending,
      coalesce(sum(p.total_amount) FILTER (WHERE p.status = 'confirmed'), 0)::numeric AS revenue
    FROM public.purchases p
    CROSS JOIN range_bounds rb
    WHERE p.submitted_at >= rb.range_start
      AND p.submitted_at < rb.range_end
      AND p.status IN ('pending', 'confirmed')
    GROUP BY 1
  ),
  month_purchases AS (
    SELECT
      count(*) FILTER (WHERE p.status = 'pending')::integer AS pending_count,
      count(*) FILTER (WHERE p.status = 'confirmed')::integer AS confirmed_count,
      count(*) FILTER (WHERE p.status = 'rejected')::integer AS rejected_count,
      coalesce(sum(p.quantity) FILTER (WHERE p.status IN ('pending', 'confirmed')), 0)::integer AS tickets,
      coalesce(sum(p.quantity) FILTER (WHERE p.status = 'confirmed'), 0)::integer AS confirmed_tickets,
      coalesce(sum(p.total_amount) FILTER (WHERE p.status = 'confirmed'), 0)::numeric AS revenue
    FROM public.purchases p
    CROSS JOIN range_bounds rb
    WHERE p.submitted_at >= rb.month_start
      AND p.submitted_at < rb.month_end
  ),
  raffle_counts AS (
    SELECT
      count(*)::integer AS total,
      count(*) FILTER (WHERE status = 'active')::integer AS active,
      count(*) FILTER (WHERE status = 'draft')::integer AS draft,
      count(*) FILTER (WHERE status = 'ended')::integer AS ended,
      count(*) FILTER (WHERE status = 'cancelled')::integer AS cancelled,
      count(*) FILTER (WHERE verification_status = 'pending')::integer AS verification_pending
    FROM public.raffles
  ),
  ticket_counts AS (
    SELECT
      count(*) FILTER (WHERE status = 'reserved')::integer AS reserved,
      count(*) FILTER (WHERE status = 'sold')::integer AS sold
    FROM public.tickets
  ),
  pending_purchases AS (
    SELECT count(*)::integer AS pending
    FROM public.purchases
    WHERE status = 'pending'
  ),
  top_orgs AS (
    SELECT
      o.id,
      o.name,
      o.slug,
      coalesce(sum(p.quantity) FILTER (WHERE p.status IN ('pending', 'confirmed')), 0)::integer AS tickets,
      coalesce(sum(p.total_amount) FILTER (WHERE p.status = 'confirmed'), 0)::numeric AS revenue,
      count(*) FILTER (WHERE p.status = 'pending')::integer AS pending
    FROM public.purchases p
    JOIN public.organizations o ON o.id = p.org_id
    CROSS JOIN range_bounds rb
    WHERE p.submitted_at >= rb.month_start
      AND p.submitted_at < rb.month_end
      AND p.status IN ('pending', 'confirmed')
    GROUP BY o.id, o.name, o.slug
    ORDER BY tickets DESC, revenue DESC
    LIMIT 6
  )
  SELECT jsonb_build_object(
    'raffles', (
      SELECT jsonb_build_object(
        'total', total,
        'active', active,
        'draft', draft,
        'ended', ended,
        'cancelled', cancelled,
        'verificationPending', verification_pending
      )
      FROM raffle_counts
    ),
    'purchases', (
      SELECT jsonb_build_object(
        'pending', (SELECT pending FROM pending_purchases),
        'pendingMonth', mp.pending_count,
        'confirmedMonth', mp.confirmed_count,
        'rejectedMonth', mp.rejected_count,
        'ticketsMonth', mp.tickets,
        'confirmedTicketsMonth', mp.confirmed_tickets,
        'revenueMonth', mp.revenue
      )
      FROM month_purchases mp
    ),
    'tickets', (
      SELECT jsonb_build_object('reserved', reserved, 'sold', sold)
      FROM ticket_counts
    ),
    'series', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'day', d.day,
          'confirmed', coalesce(pd.confirmed, 0),
          'pending', coalesce(pd.pending, 0),
          'tickets', coalesce(pd.confirmed, 0) + coalesce(pd.pending, 0),
          'revenue', coalesce(pd.revenue, 0)
        )
        ORDER BY d.day
      )
      FROM days d
      LEFT JOIN purchase_days pd ON pd.day = d.day
    ), '[]'::jsonb),
    'topOrgs', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', t.id,
          'name', t.name,
          'slug', t.slug,
          'tickets', t.tickets,
          'revenue', t.revenue,
          'pending', t.pending
        )
        ORDER BY t.tickets DESC, t.revenue DESC
      )
      FROM top_orgs t
    ), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.superadmin_dashboard_stats() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.superadmin_dashboard_stats() TO service_role;
