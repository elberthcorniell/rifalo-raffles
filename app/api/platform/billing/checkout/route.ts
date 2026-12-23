import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getUserOrgs } from '@/lib/tenant'
import { isStripeConfigured } from '@/lib/stripe'
import {
  createPlanCheckoutSession,
  platformTrialCancelUrl,
  platformTrialSuccessUrl,
} from '@/lib/billing-checkout'
import { orgCanPublishRaffle, orgTrialEligible } from '@/lib/publish-access'
import { logTrialFunnel } from '@/lib/trial-funnel'
import type { OrgPlan } from '@/lib/constants'

export async function POST(request: Request) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    await logTrialFunnel('checkout_error', { result: 'error', reason: 'unauthenticated' })
    return NextResponse.json({ success: false, error: 'No autenticado' }, { status: 401 })
  }

  if (!isStripeConfigured()) {
    await logTrialFunnel('checkout_error', {
      userId: user.id,
      result: 'error',
      reason: 'stripe_not_configured',
    })
    return NextResponse.json(
      {
        success: false,
        error:
          'Stripe no está configurado. Agrega STRIPE_SECRET_KEY y los price IDs en el entorno.',
      },
      { status: 503 }
    )
  }

  const body = await request.json().catch(() => ({}))
  const plan = String(body.plan || 'plus') as Exclude<OrgPlan, 'free'>
  if (plan !== 'plus' && plan !== 'unlimited') {
    await logTrialFunnel('checkout_error', {
      userId: user.id,
      plan,
      result: 'error',
      reason: 'invalid_plan',
    })
    return NextResponse.json(
      { success: false, error: 'Plan inválido. Elige plus o unlimited.' },
      { status: 400 }
    )
  }

  const orgs = await getUserOrgs(user.id)
  const org = orgs[0]
  if (!org) {
    await logTrialFunnel('checkout_error', {
      userId: user.id,
      plan,
      result: 'error',
      reason: 'org_missing',
    })
    return NextResponse.json(
      { success: false, error: 'Primero arma tu rifa para publicarla.' },
      { status: 400 }
    )
  }

  if (orgCanPublishRaffle(org)) {
    await logTrialFunnel('checkout_error', {
      userId: user.id,
      orgId: org.id,
      plan,
      result: 'error',
      reason: 'already_can_publish',
    })
    return NextResponse.json(
      { success: false, error: 'Tu rifa ya se puede publicar.' },
      { status: 400 }
    )
  }

  const admin = createAdminClient()
  const raffleId =
    typeof body.raffleId === 'string' && body.raffleId
      ? body.raffleId
      : org.pending_publish_raffle_id || null

  try {
    const session = await createPlanCheckoutSession({
      admin,
      org,
      userId: user.id,
      email: user.email,
      plan,
      fbp: body.fbp,
      fbc: body.fbc,
      successUrl: platformTrialSuccessUrl(),
      cancelUrl: platformTrialCancelUrl(),
      publishRaffleId: raffleId,
      startTrial: orgTrialEligible(org),
    })
    return NextResponse.json({ success: true, data: { url: session.url, trial: session.trial } })
  } catch (error) {
    console.error('Platform checkout error:', error)
    await logTrialFunnel('checkout_error', {
      userId: user.id,
      orgId: org.id,
      raffleId,
      plan,
      result: 'error',
      reason: error instanceof Error ? error.message : 'checkout_failed',
    })
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Error al iniciar el checkout',
      },
      { status: 500 }
    )
  }
}
