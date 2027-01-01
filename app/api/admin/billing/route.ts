import { NextResponse } from 'next/server'
import { requireOrgAdmin } from '@/lib/supabase/require-admin'
import {
  effectiveOrgPlan,
  isFailedPaymentStatus,
  parseOrgPlanOverride,
  parseQuotaRow,
  purchasedOrgPlan,
} from '@/lib/billing'
import { orgCanPublishRaffle, orgIsGrandfathered, orgTrialEligible, organizerNeedsPlan } from '@/lib/publish-access'
import { PLAN_LIMITS, PLAN_PRICES } from '@/lib/constants'
import { PLAN_OFFER_LIST } from '@/lib/plan-offers'
import { getStripe } from '@/lib/stripe'

async function nextPaymentAttemptForSubscription(
  subscriptionId: string | null | undefined
): Promise<number | null> {
  if (!subscriptionId || !process.env.STRIPE_SECRET_KEY) return null
  try {
    const subscription = await getStripe().subscriptions.retrieve(subscriptionId, {
      expand: ['latest_invoice'],
    })
    const invoice = subscription.latest_invoice
    if (!invoice || typeof invoice === 'string') return null
    return invoice.next_payment_attempt ?? null
  } catch (error) {
    console.error('Stripe next payment attempt lookup failed:', error)
    return null
  }
}

export async function GET() {
  const auth = await requireOrgAdmin()
  if ('error' in auth) return auth.error

  const { admin, org } = auth

  const { data: quotaRaw, error: quotaError } = await admin.rpc('org_ticket_quota', {
    p_org_id: org.id,
  })

  if (quotaError) {
    return NextResponse.json(
      { success: false, error: quotaError.message },
      { status: 500 }
    )
  }

  const quota = parseQuotaRow(quotaRaw)
  const plan = effectiveOrgPlan(org)
  const purchasedPlan = purchasedOrgPlan(org)
  const planOverride = parseOrgPlanOverride(org.plan_override)
  const nextPaymentAttempt = isFailedPaymentStatus(org.stripe_subscription_status)
    ? await nextPaymentAttemptForSubscription(org.stripe_subscription_id)
    : null

  return NextResponse.json({
    success: true,
    data: {
      plan,
      purchasedPlan,
      planOverride,
      quota,
      limits: PLAN_LIMITS,
      prices: PLAN_PRICES,
      stripeCustomerId: org.stripe_customer_id ?? null,
      stripeSubscriptionId: org.stripe_subscription_id ?? null,
      stripeSubscriptionStatus: org.stripe_subscription_status ?? null,
      nextPaymentAttempt,
      billingLegacy: org.billing_legacy === true,
      trialEligible: orgTrialEligible(org),
      canPublish: orgCanPublishRaffle(org),
      needsPlan: organizerNeedsPlan(org),
      grandfathered: orgIsGrandfathered(org),
      customDomain: org.custom_domain ?? null,
      plans: PLAN_OFFER_LIST.map((plan) => ({
        id: plan.id,
        name: plan.name,
        price: plan.price,
        ticketLimit: plan.ticketLimit,
        features: [...plan.features],
      })),
    },
  })
}
