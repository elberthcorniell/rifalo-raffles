import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { requireOrgAdmin } from '@/lib/supabase/require-admin'
import { getTenantUrl, type OrgPlan } from '@/lib/constants'
import { normalizeOrgPlan } from '@/lib/billing'
import {
  getStripe,
  isStripeConfigured,
  priceIdForPlan,
} from '@/lib/stripe'
import { captureServerEvent } from '@/lib/posthog-server'
import { cookieFromHeader } from '@/lib/meta-host'
import { checkoutAttributionMetadata } from '@/lib/meta-plan-purchase'

/** Dark wordmark on a transparent background, for Checkout's white header. */
const CHECKOUT_BRAND_LOGO_URL =
  'https://www.rifalo.do/rifalo_logo_clear_dark.png'

export async function POST(request: Request) {
  const auth = await requireOrgAdmin()
  if ('error' in auth) return auth.error

  if (!isStripeConfigured()) {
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

  if (plan !== 'plus' && plan !== 'unlimited') {
    return NextResponse.json(
      { success: false, error: 'Plan inválido. Elige plus o unlimited.' },
      { status: 400 }
    )
  }

  const currentPlan = normalizeOrgPlan(org.plan)
  if (currentPlan === plan && org.stripe_subscription_status === 'active') {
    return NextResponse.json(
      { success: false, error: 'Ya tienes este plan activo.' },
      { status: 400 }
    )
  }

  try {
    const stripe = getStripe()
    let customerId = org.stripe_customer_id || null

    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email || org.admin_email || org.email || undefined,
        name: org.name,
        metadata: {
          org_id: org.id,
          org_slug: org.slug,
        },
      })
      customerId = customer.id
      await admin
        .from('organizations')
        .update({ stripe_customer_id: customerId })
        .eq('id', org.id)
    }

    const headerList = await headers()
    const cookieHeader = headerList.get('cookie')
    const successPath = '/admin/billing?checkout=success'
    const attribution = checkoutAttributionMetadata({
      fbp: body.fbp || cookieFromHeader(cookieHeader, '_fbp'),
      fbc: body.fbc || cookieFromHeader(cookieHeader, '_fbc'),
      clientIp: headerList.get('x-forwarded-for') || headerList.get('x-real-ip'),
      userAgent: headerList.get('user-agent'),
      eventSourceUrl: getTenantUrl(org.slug, successPath),
    })
    const metadata = {
      org_id: org.id,
      org_slug: org.slug,
      plan,
      ...attribution,
    }

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      line_items: [{ price: priceIdForPlan(plan), quantity: 1 }],
      success_url: getTenantUrl(
        org.slug,
        '/admin/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}'
      ),
      cancel_url: getTenantUrl(org.slug, '/admin/billing?checkout=cancel'),
      allow_promotion_codes: true,
      branding_settings: {
        display_name: 'Rifalo',
        logo: { type: 'url', url: CHECKOUT_BRAND_LOGO_URL },
        // The shared account defaults to a black page, which hides this dark
        // wordmark. The app canvas is white (--background).
        background_color: '#FFFFFF',
        button_color: '#1976D2',
        border_style: 'rounded',
        font_family: 'montserrat',
      },
      metadata,
      subscription_data: {
        metadata,
      },
    })

    if (!session.url) {
      return NextResponse.json(
        { success: false, error: 'No se pudo crear la sesión de Stripe' },
        { status: 500 }
      )
    }

    await captureServerEvent(user.id, 'billing_checkout_started', {
      organization_id: org.id,
      requested_plan: plan,
      current_plan: currentPlan,
    })

    return NextResponse.json({ success: true, data: { url: session.url } })
  } catch (error) {
    console.error('Stripe checkout error:', error)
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
