import { NextResponse } from 'next/server'
import { requireOrgAdmin } from '@/lib/supabase/require-admin'
import { getStripe, isStripeConfigured, planFromSubscription } from '@/lib/stripe'
import { hasLiveSubscription } from '@/lib/publish-access'
import { publishRaffleForOrg } from '@/lib/publish-raffle'
import { trialEventId } from '@/lib/meta-trial'
import { PLAN_PRICES } from '@/lib/constants'
import { logTrialFunnel } from '@/lib/trial-funnel'

const SESSION_ID_RE = /^cs_[A-Za-z0-9_]{10,200}$/

export async function GET(request: Request) {
  const auth = await requireOrgAdmin()
  if ('error' in auth) return auth.error

  if (!isStripeConfigured()) {
    return NextResponse.json({ success: true, data: null })
  }

  const sessionId = new URL(request.url).searchParams.get('session_id') || ''
  if (!SESSION_ID_RE.test(sessionId)) {
    await logTrialFunnel('confirm_result', {
      orgId: auth.org.id,
      userId: auth.user.id,
      result: 'error',
      reason: 'invalid_session',
    })
    return NextResponse.json({ success: true, data: null })
  }

  try {
    const session = await getStripe().checkout.sessions.retrieve(sessionId)
    if (session.metadata?.org_id !== auth.org.id) {
      await logTrialFunnel('confirm_result', {
        orgId: auth.org.id,
        userId: auth.user.id,
        sessionId,
        result: 'error',
        reason: 'session_org_mismatch',
      })
      return NextResponse.json({ success: true, data: null })
    }

    const subscriptionId =
      typeof session.subscription === 'string'
        ? session.subscription
        : session.subscription?.id
    if (!subscriptionId) {
      await logTrialFunnel('confirm_result', {
        orgId: auth.org.id,
        userId: auth.user.id,
        sessionId,
        result: 'pending',
        reason: 'subscription_missing',
      })
      return NextResponse.json({ success: true, data: { ready: false } })
    }

    const subscription = await getStripe().subscriptions.retrieve(subscriptionId)
    if (!hasLiveSubscription(subscription.status)) {
      await logTrialFunnel('confirm_result', {
        orgId: auth.org.id,
        userId: auth.user.id,
        sessionId,
        subscriptionId,
        result: 'pending',
        reason: `subscription_${subscription.status}`,
      })
      return NextResponse.json({ success: true, data: { ready: false } })
    }

    const plan = planFromSubscription(subscription)
    await auth.admin
      .from('organizations')
      .update({
        plan: plan === 'free' ? 'plus' : plan,
        stripe_subscription_id: subscription.id,
        stripe_subscription_status: subscription.status,
      })
      .eq('id', auth.org.id)

    const published = await publishRaffleForOrg(
      auth.org.id,
      session.metadata?.publish_raffle_id || auth.org.pending_publish_raffle_id
    )

    const paidPlan = plan === 'unlimited' ? 'unlimited' : 'plus'
    const eventId = subscription.status === 'trialing' ? trialEventId(subscription.id) : null

    await logTrialFunnel('confirm_result', {
      orgId: auth.org.id,
      userId: auth.user.id,
      raffleId: published?.raffleId,
      sessionId,
      subscriptionId,
      plan: paidPlan,
      trial: subscription.status === 'trialing',
      result: published?.raffleId ? 'ready' : 'ok',
    })

    return NextResponse.json({
      success: true,
      data: {
        ready: true,
        raffleId: published?.raffleId || null,
        raffleTitle: published?.title || null,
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
    console.error(
      'Admin trial confirm failed:',
      error instanceof Error ? error.message : 'unknown'
    )
    await logTrialFunnel('confirm_result', {
      orgId: auth.org.id,
      userId: auth.user.id,
      sessionId,
      result: 'error',
      reason: error instanceof Error ? error.message : 'confirm_failed',
    })
    return NextResponse.json({ success: true, data: null })
  }
}
