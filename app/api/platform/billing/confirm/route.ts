import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getUserOrgs } from '@/lib/tenant'
import { getStripe, isStripeConfigured, planFromSubscription } from '@/lib/stripe'
import { getTenantUrl } from '@/lib/constants'
import { orgAdminPath } from '@/lib/onboarding'
import { publishRaffleForOrg } from '@/lib/publish-raffle'
import { hasLiveSubscription } from '@/lib/publish-access'
import { trialEventId } from '@/lib/meta-trial'
import { PLAN_PRICES } from '@/lib/constants'
import { effectiveOrgPlan, parseOrgPlanOverride } from '@/lib/billing'
import { logTrialFunnel } from '@/lib/trial-funnel'

const SESSION_ID_RE = /^cs_[A-Za-z0-9_]{10,200}$/

export async function GET(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) {
    await logTrialFunnel('confirm_result', { result: 'error', reason: 'unauthenticated' })
    return NextResponse.json({ success: false, error: 'No autenticado' }, { status: 401 })
  }

  if (!isStripeConfigured()) {
    return NextResponse.json({ success: false, error: 'Stripe no está configurado' }, { status: 503 })
  }

  const sessionId = new URL(request.url).searchParams.get('session_id') || ''
  if (!SESSION_ID_RE.test(sessionId)) {
    await logTrialFunnel('confirm_result', {
      userId: user.id,
      result: 'error',
      reason: 'invalid_session',
    })
    return NextResponse.json({ success: false, error: 'Sesión inválida' }, { status: 400 })
  }

  const orgs = await getUserOrgs(user.id)
  const org = orgs[0]
  if (!org) {
    return NextResponse.json({ success: false, error: 'Organización no encontrada' }, { status: 404 })
  }

  try {
    const session = await getStripe().checkout.sessions.retrieve(sessionId)
    if (session.metadata?.org_id !== org.id) {
      await logTrialFunnel('confirm_result', {
        userId: user.id,
        orgId: org.id,
        sessionId,
        result: 'error',
        reason: 'session_org_mismatch',
      })
      return NextResponse.json({ success: false, error: 'Sesión inválida' }, { status: 403 })
    }

    const subscriptionId =
      typeof session.subscription === 'string'
        ? session.subscription
        : session.subscription?.id
    if (!subscriptionId) {
      await logTrialFunnel('confirm_result', {
        userId: user.id,
        orgId: org.id,
        sessionId,
        result: 'pending',
        reason: 'subscription_missing',
      })
      return NextResponse.json({ success: true, data: { ready: false } })
    }

    const subscription = await getStripe().subscriptions.retrieve(subscriptionId)
    if (!hasLiveSubscription(subscription.status)) {
      await logTrialFunnel('confirm_result', {
        userId: user.id,
        orgId: org.id,
        sessionId,
        subscriptionId,
        plan: session.metadata?.plan,
        result: 'pending',
        reason: `subscription_${subscription.status}`,
      })
      return NextResponse.json({ success: true, data: { ready: false } })
    }

    const admin = createAdminClient()
    const plan = planFromSubscription(subscription)
    await admin
      .from('organizations')
      .update({
        plan: plan === 'free' ? 'plus' : plan,
        stripe_subscription_id: subscription.id,
        stripe_subscription_status: subscription.status,
      })
      .eq('id', org.id)

    const published = await publishRaffleForOrg(
      org.id,
      session.metadata?.publish_raffle_id || org.pending_publish_raffle_id
    )

    const { data: refreshed } = await admin
      .from('organizations')
      .select('*')
      .eq('id', org.id)
      .single()

    const raffleId = published?.raffleId
    const eventId = subscription.status === 'trialing' ? trialEventId(subscription.id) : null
    const paidPlan = plan === 'unlimited' ? 'unlimited' : 'plus'

    await logTrialFunnel('confirm_result', {
      userId: user.id,
      orgId: org.id,
      raffleId,
      sessionId,
      subscriptionId,
      plan: paidPlan,
      trial: subscription.status === 'trialing',
      result: raffleId ? 'ready' : 'published_missing',
      reason: raffleId ? null : 'raffle_not_published',
    })

    return NextResponse.json({
      success: true,
      data: {
        ready: Boolean(raffleId),
        slug: org.slug,
        name: org.name,
        adminUrl: getTenantUrl(
          org.slug,
          orgAdminPath({
            onboarding_completed_at:
              refreshed?.onboarding_completed_at || new Date().toISOString(),
          })
        ),
        siteUrl: getTenantUrl(org.slug),
        raffleUrl: raffleId ? getTenantUrl(org.slug, `/raffles/${raffleId}`) : null,
        raffleId,
        orgId: org.id,
        raffleTitle: published?.title || '',
        plan: refreshed ? effectiveOrgPlan(refreshed) : paidPlan,
        planOverride: refreshed ? parseOrgPlanOverride(refreshed.plan_override) : null,
        trial:
          subscription.status === 'trialing' && eventId
            ? {
                eventId,
                value: paidPlan === 'unlimited' ? PLAN_PRICES.unlimited : PLAN_PRICES.plus,
                contentIds: [paidPlan],
                contentName: paidPlan === 'unlimited' ? 'Ilimitado' : 'Plus',
              }
            : null,
      },
    })
  } catch (error) {
    console.error('Trial confirm error:', error)
    await logTrialFunnel('confirm_result', {
      userId: user.id,
      orgId: org.id,
      sessionId,
      result: 'error',
      reason: error instanceof Error ? error.message : 'confirm_failed',
    })
    return NextResponse.json(
      { success: false, error: 'No se pudo confirmar la prueba' },
      { status: 500 }
    )
  }
}
