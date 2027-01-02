import { NextResponse } from 'next/server'
import { effectiveOrgPlan, isPaidOrgPlan } from '@/lib/billing'
import { loadRaffleAnalytics } from '@/lib/posthog-query'
import { RAFFLE_STATS_PLAN_ERROR, UUID_RE } from '@/lib/raffle-stats'
import { countRafflePaymentsSent } from '@/lib/raffle-stats-store'
import { requireOrgAdmin } from '@/lib/supabase/require-admin'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireOrgAdmin()
  if ('error' in auth) return auth.error

  const { id } = await params
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ success: false, error: 'ID inválido' }, { status: 400 })
  }

  const { admin, org } = auth
  if (!isPaidOrgPlan(effectiveOrgPlan(org))) {
    return NextResponse.json(
      { success: false, error: RAFFLE_STATS_PLAN_ERROR, code: 'PLAN_REQUIRED' },
      { status: 403 }
    )
  }

  const { data: raffle, error } = await admin
    .from('raffles')
    .select('id, created_at')
    .eq('id', id)
    .eq('org_id', org.id)
    .maybeSingle()

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
  if (!raffle) {
    return NextResponse.json({ success: false, error: 'Rifa no encontrada' }, { status: 404 })
  }

  try {
    const sinceIso =
      typeof raffle.created_at === 'string' && raffle.created_at
        ? raffle.created_at
        : new Date(Date.now() - 2 * 365 * 24 * 60 * 60 * 1000).toISOString()

    const [paymentsSent, analytics] = await Promise.all([
      countRafflePaymentsSent(admin, org.id, id),
      loadRaffleAnalytics({ raffleId: id, sinceIso }),
    ])

    return NextResponse.json({
      success: true,
      data: {
        views: analytics.views,
        paymentsStarted: analytics.paymentsStarted,
        paymentsSent,
        analyticsAvailable: analytics.analyticsAvailable,
      },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'No se pudieron cargar las estadísticas'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
