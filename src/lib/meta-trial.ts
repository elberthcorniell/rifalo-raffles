import { PLAN_PRICES } from '@/lib/constants'
import {
  sanitizeClientIp,
  sanitizeEventSourceUrl,
  sanitizeFbc,
  sanitizeFbp,
  sanitizeMetaEventId,
  sanitizeUserAgent,
} from '@/lib/meta-host'
import { sendMetaCapiEvent, type MetaCapiEvent } from '@/lib/meta-capi'
import type { PaidPlan } from '@/lib/meta-plan-purchase'
import {
  META_FBC_KEY,
  META_FBP_KEY,
  META_IP_KEY,
  META_UA_KEY,
  META_URL_KEY,
} from '@/lib/meta-plan-purchase'

export function trialEventId(subscriptionId: string): string | null {
  const trimmed = subscriptionId.trim()
  if (!trimmed) return null
  return sanitizeMetaEventId(`trial_${trimmed}`)
}

export function buildStartTrialEvent(input: {
  subscriptionId: string
  plan: PaidPlan
  eventSourceUrl?: string | null
  email?: string | null
  name?: string | null
  phone?: string | null
  fbp?: string | null
  fbc?: string | null
  clientIp?: string | null
  userAgent?: string | null
}): MetaCapiEvent | null {
  const eventId = trialEventId(input.subscriptionId)
  const eventSourceUrl = sanitizeEventSourceUrl(input.eventSourceUrl)
  if (!eventId || !eventSourceUrl) return null

  const predictedLtv = input.plan === 'unlimited' ? PLAN_PRICES.unlimited : PLAN_PRICES.plus
  return {
    eventName: 'StartTrial',
    eventId,
    eventSourceUrl,
    clientIpAddress: sanitizeClientIp(input.clientIp),
    clientUserAgent: sanitizeUserAgent(input.userAgent),
    fbp: sanitizeFbp(input.fbp),
    fbc: sanitizeFbc(input.fbc),
    user: {
      email: input.email,
      phone: input.phone,
      name: input.name,
    },
    customData: {
      content_ids: [input.plan],
      content_name: input.plan === 'unlimited' ? 'Ilimitado' : 'Plus',
      content_type: 'product',
      value: 0,
      currency: 'USD',
      predicted_ltv: predictedLtv,
      num_items: 1,
      order_id: input.subscriptionId,
    },
  }
}

export async function reportStartTrial(input: {
  userId: string
  orgId: string
  subscriptionId: string
  plan: PaidPlan
  metadata?: Record<string, string> | null
  email?: string | null
  name?: string | null
  phone?: string | null
  fallbackEventSourceUrl?: string | null
}): Promise<void> {
  const metadata = input.metadata || {}
  try {
    const event = buildStartTrialEvent({
      subscriptionId: input.subscriptionId,
      plan: input.plan,
      eventSourceUrl: metadata[META_URL_KEY] || input.fallbackEventSourceUrl,
      email: input.email,
      name: input.name,
      phone: input.phone,
      fbp: metadata[META_FBP_KEY],
      fbc: metadata[META_FBC_KEY],
      clientIp: metadata[META_IP_KEY],
      userAgent: metadata[META_UA_KEY],
    })
    if (event) await sendMetaCapiEvent(event)
  } catch (error) {
    console.error(
      'Meta StartTrial skipped:',
      error instanceof Error ? error.message : 'unknown'
    )
  }

  try {
    const { captureServerEvent } = await import('@/lib/posthog-server')
    await captureServerEvent(input.userId, 'trial_started', {
      organization_id: input.orgId,
      subscription_id: input.subscriptionId,
      plan: input.plan,
    })
  } catch (error) {
    console.error(
      'PostHog trial_started skipped:',
      error instanceof Error ? error.message : 'unknown'
    )
  }
}
