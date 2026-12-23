import { NextResponse } from 'next/server'
import type Stripe from 'stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  getStripe,
  planFromPriceId,
  planFromSubscription,
} from '@/lib/stripe'
import { getTenantUrl, type OrgPlan } from '@/lib/constants'
import {
  invoicePriceId,
  reportCheckoutPlanPurchase,
  reportInvoicePlanPurchase,
  resolvePaidPlan,
} from '@/lib/meta-plan-purchase'
import { reportStartTrial } from '@/lib/meta-trial'
import { markTrialUsed, publishRaffleForOrg } from '@/lib/publish-raffle'
import { hasLiveSubscription } from '@/lib/publish-access'
import { logTrialFunnel } from '@/lib/trial-funnel'

export const runtime = 'nodejs'

async function applySubscriptionToOrg(
  orgId: string,
  subscription: Stripe.Subscription,
  fallbackPlan?: OrgPlan
) {
  const admin = createAdminClient()
  const status = subscription.status
  const active = status === 'active' || status === 'trialing'
  let plan: OrgPlan = active ? planFromSubscription(subscription) : 'free'

  if (active && plan === 'free') {
    const priceId = subscription.items.data[0]?.price?.id
    plan = planFromPriceId(priceId)
    if (plan === 'free' && (fallbackPlan === 'plus' || fallbackPlan === 'unlimited')) {
      plan = fallbackPlan
    }
  }

  const customerId =
    typeof subscription.customer === 'string'
      ? subscription.customer
      : subscription.customer?.id

  await admin
    .from('organizations')
    .update({
      plan: active ? plan : 'free',
      stripe_customer_id: customerId ?? undefined,
      stripe_subscription_id: subscription.id,
      stripe_subscription_status: status,
    })
    .eq('id', orgId)
}

async function findOrgIdFromSubscription(
  subscription: Stripe.Subscription
): Promise<string | null> {
  if (subscription.metadata?.org_id) return subscription.metadata.org_id

  const admin = createAdminClient()
  const customerId =
    typeof subscription.customer === 'string'
      ? subscription.customer
      : subscription.customer?.id

  if (customerId) {
    const { data } = await admin
      .from('organizations')
      .select('id')
      .eq('stripe_customer_id', customerId)
      .maybeSingle()
    if (data?.id) return data.id
  }

  const { data } = await admin
    .from('organizations')
    .select('id')
    .eq('stripe_subscription_id', subscription.id)
    .maybeSingle()

  return data?.id ?? null
}

function invoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  const subscription = invoice.parent?.subscription_details?.subscription
  if (!subscription) return null
  return typeof subscription === 'string' ? subscription : subscription.id
}

function billingReturnUrl(slug: string | null | undefined): string | null {
  if (!slug) return null
  return getTenantUrl(slug, '/admin/billing?checkout=success')
}

export async function POST(request: Request) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET
  if (!webhookSecret) {
    await logTrialFunnel('webhook_handled', {
      result: 'error',
      reason: 'webhook_secret_missing',
    })
    return NextResponse.json(
      { success: false, error: 'STRIPE_WEBHOOK_SECRET no configurado' },
      { status: 503 }
    )
  }

  const signature = request.headers.get('stripe-signature')
  if (!signature) {
    await logTrialFunnel('webhook_handled', {
      result: 'error',
      reason: 'signature_missing',
    })
    return NextResponse.json({ success: false, error: 'Firma ausente' }, { status: 400 })
  }

  const body = await request.text()
  let event: Stripe.Event

  try {
    event = getStripe().webhooks.constructEvent(body, signature, webhookSecret)
  } catch (error) {
    console.error('Stripe webhook signature error:', error)
    await logTrialFunnel('webhook_handled', {
      result: 'error',
      reason: 'signature_invalid',
    })
    return NextResponse.json({ success: false, error: 'Firma inválida' }, { status: 400 })
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed':
      case 'checkout.session.async_payment_succeeded': {
        const session = event.data.object as Stripe.Checkout.Session
        if (session.mode !== 'subscription') {
          await logTrialFunnel('webhook_handled', {
            stripeEvent: event.type,
            sessionId: session.id,
            result: 'skipped',
            reason: 'not_subscription_mode',
          })
          break
        }

        const orgId = session.metadata?.org_id
        const planMeta = session.metadata?.plan as OrgPlan | undefined
        const subscriptionId =
          typeof session.subscription === 'string'
            ? session.subscription
            : session.subscription?.id

        if (!orgId || !subscriptionId) {
          await logTrialFunnel('webhook_handled', {
            stripeEvent: event.type,
            sessionId: session.id,
            orgId,
            subscriptionId,
            plan: planMeta,
            result: 'skipped',
            reason: 'missing_org_or_subscription',
          })
          break
        }

        const subscription = await getStripe().subscriptions.retrieve(subscriptionId)
        await applySubscriptionToOrg(
          orgId,
          subscription,
          planMeta === 'plus' || planMeta === 'unlimited' ? planMeta : undefined
        )
        if (hasLiveSubscription(subscription.status)) {
          await publishRaffleForOrg(orgId, session.metadata?.publish_raffle_id)
        }
        if (subscription.status === 'trialing') {
          const firstTrial = await markTrialUsed(orgId)
          if (firstTrial) {
            const paidPlan = resolvePaidPlan(
              session.metadata?.plan,
              subscription.items.data[0]?.price?.id
            )
            if (paidPlan) {
              const admin = createAdminClient()
              const { data: org } = await admin
                .from('organizations')
                .select('created_by, admin_email, email, name')
                .eq('id', orgId)
                .maybeSingle()
              await reportStartTrial({
                userId: org?.created_by || orgId,
                orgId,
                subscriptionId: subscription.id,
                plan: paidPlan,
                metadata: session.metadata,
                email: session.customer_details?.email || session.customer_email || org?.admin_email,
                name: session.customer_details?.name || org?.name,
                phone: session.customer_details?.phone,
                fallbackEventSourceUrl: billingReturnUrl(session.metadata?.org_slug),
              })
            }
          }
        }
        try {
          await reportCheckoutPlanPurchase(
            session,
            billingReturnUrl(session.metadata?.org_slug)
          )
        } catch (error) {
          console.error(
            'Meta plan Purchase skipped:',
            error instanceof Error ? error.message : 'unknown'
          )
        }
        await logTrialFunnel('webhook_handled', {
          stripeEvent: event.type,
          orgId,
          sessionId: session.id,
          subscriptionId,
          plan: planMeta,
          trial: subscription.status === 'trialing',
          result: subscription.status,
        })
        break
      }
      case 'invoice.paid': {
        const invoice = event.data.object as Stripe.Invoice
        const renewing =
          invoice.billing_reason === 'subscription_cycle' ||
          invoice.billing_reason === 'subscription_update'
        const paidSubscriptionId = invoiceSubscriptionId(invoice)
        let paidOrgId: string | null = null
        if (renewing && paidSubscriptionId) {
          const subscription = await getStripe().subscriptions.retrieve(paidSubscriptionId)
          paidOrgId = await findOrgIdFromSubscription(subscription)
          if (paidOrgId) await applySubscriptionToOrg(paidOrgId, subscription)
        } else if (paidSubscriptionId) {
          const subscription = await getStripe().subscriptions.retrieve(paidSubscriptionId)
          paidOrgId = await findOrgIdFromSubscription(subscription)
        }
        const metadata = invoice.parent?.subscription_details?.metadata
        try {
          await reportInvoicePlanPurchase({
            id: invoice.id,
            billingReason: invoice.billing_reason,
            amountPaid: invoice.amount_paid,
            currency: invoice.currency,
            status: invoice.status,
            email: invoice.customer_email,
            name: invoice.customer_name,
            phone: invoice.customer_phone,
            metadata,
            priceId: invoicePriceId(invoice),
            fallbackEventSourceUrl: billingReturnUrl(metadata?.org_slug),
          })
        } catch (error) {
          console.error(
            'Meta plan Purchase skipped:',
            error instanceof Error ? error.message : 'unknown'
          )
        }
        await logTrialFunnel('webhook_handled', {
          stripeEvent: event.type,
          orgId: paidOrgId,
          subscriptionId: paidSubscriptionId,
          plan: metadata?.plan,
          amountPaid: invoice.amount_paid,
          result: invoice.amount_paid === 0 ? 'trial_invoice_paid' : 'paid',
          reason: invoice.billing_reason,
        })
        break
      }
      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice
        const failedSubscriptionId = invoiceSubscriptionId(invoice)
        let failedOrgId: string | null = null
        if (failedSubscriptionId) {
          const subscription = await getStripe().subscriptions.retrieve(failedSubscriptionId)
          failedOrgId = await findOrgIdFromSubscription(subscription)
          if (failedOrgId) await applySubscriptionToOrg(failedOrgId, subscription)
        }
        await logTrialFunnel('webhook_handled', {
          stripeEvent: event.type,
          orgId: failedOrgId,
          subscriptionId: failedSubscriptionId,
          amountPaid: invoice.amount_paid,
          result: 'payment_failed',
          reason: invoice.billing_reason || 'invoice_payment_failed',
        })
        if (failedOrgId) {
          await logTrialFunnel('publish_blocked', {
            orgId: failedOrgId,
            subscriptionId: failedSubscriptionId,
            result: 'blocked',
            reason: 'invoice_payment_failed',
          })
        }
        break
      }
      case 'customer.subscription.trial_will_end': {
        const subscription = event.data.object as Stripe.Subscription
        const orgId = await findOrgIdFromSubscription(subscription)
        await logTrialFunnel('webhook_handled', {
          stripeEvent: event.type,
          orgId,
          subscriptionId: subscription.id,
          plan: subscription.metadata?.plan,
          trial: true,
          result: orgId ? 'noted' : 'org_missing',
          reason: orgId ? null : 'org_not_found',
        })
        break
      }
      case 'customer.subscription.updated':
      case 'customer.subscription.created': {
        const subscription = event.data.object as Stripe.Subscription
        const orgId = await findOrgIdFromSubscription(subscription)
        if (!orgId) {
          await logTrialFunnel('webhook_handled', {
            stripeEvent: event.type,
            subscriptionId: subscription.id,
            plan: subscription.metadata?.plan,
            result: 'skipped',
            reason: 'org_not_found',
          })
          break
        }
        await applySubscriptionToOrg(orgId, subscription)
        if (hasLiveSubscription(subscription.status)) {
          await publishRaffleForOrg(orgId, subscription.metadata?.publish_raffle_id)
        }
        if (subscription.status === 'trialing') {
          const firstTrial = await markTrialUsed(orgId)
          if (firstTrial) {
            const paidPlan = resolvePaidPlan(
              subscription.metadata?.plan,
              subscription.items.data[0]?.price?.id
            )
            if (paidPlan) {
              await reportStartTrial({
                userId: orgId,
                orgId,
                subscriptionId: subscription.id,
                plan: paidPlan,
                metadata: subscription.metadata,
                fallbackEventSourceUrl: billingReturnUrl(subscription.metadata?.org_slug),
              })
            }
          }
        }
        await logTrialFunnel('webhook_handled', {
          stripeEvent: event.type,
          orgId,
          subscriptionId: subscription.id,
          plan: subscription.metadata?.plan,
          trial: subscription.status === 'trialing',
          result: subscription.status,
        })
        if (!hasLiveSubscription(subscription.status)) {
          await logTrialFunnel('publish_blocked', {
            orgId,
            subscriptionId: subscription.id,
            plan: subscription.metadata?.plan,
            result: 'blocked',
            reason: `subscription_${subscription.status}`,
          })
        }
        break
      }
      case 'customer.subscription.deleted': {
        const subscription = event.data.object as Stripe.Subscription
        const orgId = await findOrgIdFromSubscription(subscription)
        if (!orgId) {
          await logTrialFunnel('webhook_handled', {
            stripeEvent: event.type,
            subscriptionId: subscription.id,
            result: 'skipped',
            reason: 'org_not_found',
          })
          break
        }
        await createAdminClient()
          .from('organizations')
          .update({
            plan: 'free',
            stripe_subscription_id: subscription.id,
            stripe_subscription_status: 'canceled',
          })
          .eq('id', orgId)
        await logTrialFunnel('webhook_handled', {
          stripeEvent: event.type,
          orgId,
          subscriptionId: subscription.id,
          plan: subscription.metadata?.plan,
          result: 'canceled',
        })
        await logTrialFunnel('publish_blocked', {
          orgId,
          subscriptionId: subscription.id,
          result: 'blocked',
          reason: 'subscription_canceled',
        })
        break
      }
      default:
        await logTrialFunnel('webhook_handled', {
          stripeEvent: event.type,
          result: 'ignored',
          reason: 'unhandled_event',
        })
        break
    }
  } catch (error) {
    console.error('Stripe webhook handler error:', error)
    await logTrialFunnel('webhook_handled', {
      stripeEvent: event.type,
      result: 'error',
      reason: error instanceof Error ? error.message : 'handler_failed',
    })
    return NextResponse.json(
      { success: false, error: 'Error al procesar el webhook' },
      { status: 500 }
    )
  }

  return NextResponse.json({ received: true })
}
