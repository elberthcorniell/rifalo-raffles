import { NextResponse } from 'next/server'
import { requireOrgAdmin } from '@/lib/supabase/require-admin'
import { type OrgPlan } from '@/lib/constants'
import { normalizeOrgPlan } from '@/lib/billing'
import { isStripeConfigured } from '@/lib/stripe'
import {
  createPlanCheckoutSession,
  tenantBillingCancelUrl,
  tenantBillingSuccessUrl,
  tenantPublishCancelUrl,
  tenantPublishSuccessUrl,
} from '@/lib/billing-checkout'
import { orgCanPublishRaffle, orgTrialEligible } from '@/lib/publish-access'
import { logTrialFunnel } from '@/lib/trial-funnel'

export async function POST(request: Request) {
  const auth = await requireOrgAdmin()
  if ('error' in auth) return auth.error

  if (!isStripeConfigured()) {
    await logTrialFunnel('checkout_error', {
      orgId: auth.org.id,
      userId: auth.user.id,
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

  const { admin, org, user } = auth
  const body = await request.json().catch(() => ({}))
  const plan = String(body.plan || '') as Exclude<OrgPlan, 'free'>
  const publish = body.publish === true
  const raffleId = typeof body.raffleId === 'string' ? body.raffleId : null

  if (plan !== 'plus' && plan !== 'unlimited') {
    await logTrialFunnel('checkout_error', {
      orgId: org.id,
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

  const currentPlan = normalizeOrgPlan(org.plan)
  if (
    currentPlan === plan &&
    org.stripe_subscription_status === 'active' &&
    !publish
  ) {
    return NextResponse.json(
      { success: false, error: 'Ya tienes este plan activo.' },
      { status: 400 }
    )
  }

  if (publish && orgCanPublishRaffle(org) && raffleId) {
    return NextResponse.json(
      { success: false, error: 'Tu rifa ya se puede publicar.' },
      { status: 400 }
    )
  }

  try {
    const startTrial = orgTrialEligible(org)
    const session = await createPlanCheckoutSession({
      admin,
      org,
      userId: user.id,
      email: user.email,
      plan,
      fbp: body.fbp,
      fbc: body.fbc,
      successUrl: publish
        ? tenantPublishSuccessUrl(org.slug)
        : tenantBillingSuccessUrl(org.slug),
      cancelUrl: publish
        ? tenantPublishCancelUrl(org.slug)
        : tenantBillingCancelUrl(org.slug),
      publishRaffleId: publish ? raffleId : null,
      startTrial,
    })

    return NextResponse.json({ success: true, data: { url: session.url, trial: session.trial } })
  } catch (error) {
    console.error('Stripe checkout error:', error)
    await logTrialFunnel('checkout_error', {
      orgId: org.id,
      userId: user.id,
      raffleId,
      plan,
      result: 'error',
      reason: error instanceof Error ? error.message : 'checkout_failed',
    })
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error ? error.message : 'Error al iniciar el checkout',
      },
      { status: 500 }
    )
  }
}
