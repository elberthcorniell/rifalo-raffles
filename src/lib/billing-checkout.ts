import { headers } from 'next/headers'
import type { Organization } from '@/types/org'
import { getPlatformUrl, getTenantUrl, type OrgPlan } from '@/lib/constants'
import { createAdminClient } from '@/lib/supabase/admin'
import { getStripe, priceIdForPlan } from '@/lib/stripe'
import { cookieFromHeader } from '@/lib/meta-host'
import { checkoutAttributionMetadata } from '@/lib/meta-plan-purchase'
import { orgTrialEligible, TRIAL_PERIOD_DAYS } from '@/lib/publish-access'
import { captureServerEvent } from '@/lib/posthog-server'
import { logTrialFunnel } from '@/lib/trial-funnel'

const CHECKOUT_BRAND_LOGO_URL = 'https://www.rifalo.do/rifalo_logo_clear_dark.png'

export type PaidCheckoutPlan = Exclude<OrgPlan, 'free'>

export async function ensureStripeCustomer(input: {
  admin: ReturnType<typeof createAdminClient>
  org: Organization
  email?: string | null
}): Promise<string> {
  if (input.org.stripe_customer_id) return input.org.stripe_customer_id

  const stripe = getStripe()
  const customer = await stripe.customers.create({
    email: input.email || input.org.admin_email || input.org.email || undefined,
    name: input.org.name,
    metadata: {
      org_id: input.org.id,
      org_slug: input.org.slug,
    },
  })

  await input.admin
    .from('organizations')
    .update({ stripe_customer_id: customer.id })
    .eq('id', input.org.id)

  return customer.id
}

export async function createPlanCheckoutSession(input: {
  admin: ReturnType<typeof createAdminClient>
  org: Organization
  userId: string
  email?: string | null
  plan: PaidCheckoutPlan
  fbp?: unknown
  fbc?: unknown
  successUrl: string
  cancelUrl: string
  publishRaffleId?: string | null
  startTrial?: boolean
}): Promise<{ url: string; trial: boolean }> {
  const stripe = getStripe()
  const customerId = await ensureStripeCustomer({
    admin: input.admin,
    org: input.org,
    email: input.email,
  })

  const headerList = await headers()
  const cookieHeader = headerList.get('cookie')
  const attribution = checkoutAttributionMetadata({
    fbp: input.fbp || cookieFromHeader(cookieHeader, '_fbp'),
    fbc: input.fbc || cookieFromHeader(cookieHeader, '_fbc'),
    clientIp: headerList.get('x-forwarded-for') || headerList.get('x-real-ip'),
    userAgent: headerList.get('user-agent'),
    eventSourceUrl: input.successUrl.replace('{CHECKOUT_SESSION_ID}', ''),
  })

  let trial = input.startTrial ?? orgTrialEligible(input.org)
  if (trial) {
    const { data: memberships } = await input.admin
      .from('org_members')
      .select('org_id')
      .eq('user_id', input.userId)
    const orgIds = (memberships || []).map((row) => row.org_id).filter(Boolean)
    if (orgIds.length) {
      const { data: used } = await input.admin
        .from('organizations')
        .select('id')
        .in('id', orgIds)
        .not('trial_used_at', 'is', null)
        .limit(1)
      if (used?.length) trial = false
    }
  }
  const metadata = {
    org_id: input.org.id,
    org_slug: input.org.slug,
    plan: input.plan,
    publish_raffle_id: input.publishRaffleId || '',
    trial: trial ? '1' : '0',
    ...attribution,
  }

  if (input.publishRaffleId) {
    await input.admin
      .from('organizations')
      .update({ pending_publish_raffle_id: input.publishRaffleId })
      .eq('id', input.org.id)
  }

  let session
  try {
    session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    customer: customerId,
    line_items: [{ price: priceIdForPlan(input.plan), quantity: 1 }],
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    allow_promotion_codes: true,
    payment_method_collection: 'always',
    branding_settings: {
      display_name: 'Rifalo',
      logo: { type: 'url', url: CHECKOUT_BRAND_LOGO_URL },
      background_color: '#FFFFFF',
      button_color: '#1976D2',
      border_style: 'rounded',
      font_family: 'montserrat',
    },
    metadata,
    subscription_data: {
      metadata,
      ...(trial ? { trial_period_days: TRIAL_PERIOD_DAYS } : {}),
    },
    integration_identifier: `rifalo_plan_checkout_${Math.random().toString(36).slice(2, 10)}`,
    })
  } catch (error) {
    await logTrialFunnel('checkout_error', {
      distinctId: input.userId,
      orgId: input.org.id,
      userId: input.userId,
      raffleId: input.publishRaffleId,
      plan: input.plan,
      trial,
      result: 'error',
      reason: error instanceof Error ? error.message : 'stripe_checkout_failed',
    })
    throw error
  }

  if (!session.url) {
    await logTrialFunnel('checkout_error', {
      distinctId: input.userId,
      orgId: input.org.id,
      userId: input.userId,
      raffleId: input.publishRaffleId,
      plan: input.plan,
      trial,
      result: 'error',
      reason: 'missing_checkout_url',
    })
    throw new Error('No se pudo crear la sesión de Stripe')
  }

  await captureServerEvent(input.userId, 'billing_checkout_started', {
    organization_id: input.org.id,
    requested_plan: input.plan,
    current_plan: input.org.plan || 'free',
    trial,
  })

  await logTrialFunnel('checkout_created', {
    distinctId: input.userId,
    orgId: input.org.id,
    userId: input.userId,
    raffleId: input.publishRaffleId,
    plan: input.plan,
    sessionId: session.id,
    trial,
    result: 'ok',
  })

  return { url: session.url, trial }
}

export function platformTrialSuccessUrl(): string {
  return `${getPlatformUrl('/signup')}?trial=success&session_id={CHECKOUT_SESSION_ID}`
}

export function platformTrialCancelUrl(): string {
  return `${getPlatformUrl('/signup')}?trial=cancel`
}

export function tenantBillingSuccessUrl(slug: string): string {
  return getTenantUrl(
    slug,
    '/admin/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}'
  )
}

export function tenantBillingCancelUrl(slug: string): string {
  return getTenantUrl(slug, '/admin/billing?checkout=cancel')
}

export function tenantPublishSuccessUrl(slug: string): string {
  return getTenantUrl(
    slug,
    '/admin/onboarding?trial=success&session_id={CHECKOUT_SESSION_ID}'
  )
}

export function tenantPublishCancelUrl(slug: string): string {
  return getTenantUrl(slug, '/admin/onboarding?trial=cancel')
}
