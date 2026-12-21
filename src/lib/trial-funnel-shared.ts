export const TRIAL_FUNNEL_PREFIX = '[trial-funnel]'

export const TRIAL_FUNNEL_STEPS = [
  'signup_page_view',
  'account_created',
  'wizard_step_completed',
  'publish_clicked',
  'plan_step_viewed',
  'plan_selected',
  'checkout_created',
  'checkout_error',
  'stripe_returned',
  'confirm_result',
  'webhook_handled',
  'raffle_published',
  'publish_blocked',
] as const

export type TrialFunnelStep = (typeof TRIAL_FUNNEL_STEPS)[number]

export type TrialFunnelFields = {
  distinctId?: string | null
  orgId?: string | null
  userId?: string | null
  raffleId?: string | null
  plan?: string | null
  sessionId?: string | null
  subscriptionId?: string | null
  result?: string | null
  reason?: string | null
  wizardStep?: string | number | null
  stripeEvent?: string | null
  trial?: boolean | null
  amountPaid?: number | null
}

const STEP_SET = new Set<string>(TRIAL_FUNNEL_STEPS)

export function isTrialFunnelStep(value: unknown): value is TrialFunnelStep {
  return typeof value === 'string' && STEP_SET.has(value)
}

function cleanId(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > 128) return null
  if (!/^[A-Za-z0-9_.:-]+$/.test(trimmed)) return null
  return trimmed
}

function cleanText(value: unknown, max = 200): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim().replace(/\s+/g, ' ')
  if (!trimmed) return null
  return trimmed.slice(0, max)
}

export function trialFunnelEventName(step: TrialFunnelStep): string {
  return `trial_funnel_${step}`
}

export function sanitizeTrialFunnelFields(
  input: TrialFunnelFields
): Record<string, string | number | boolean> {
  const fields: Record<string, string | number | boolean> = {}
  const orgId = cleanId(input.orgId)
  const userId = cleanId(input.userId)
  const raffleId = cleanId(input.raffleId)
  const sessionId = cleanId(input.sessionId)
  const subscriptionId = cleanId(input.subscriptionId)
  const plan = cleanText(input.plan, 32)
  const result = cleanText(input.result, 64)
  const reason = cleanText(input.reason, 200)
  const stripeEvent = cleanText(input.stripeEvent, 80)
  if (orgId) fields.org_id = orgId
  if (userId) fields.user_id = userId
  if (raffleId) fields.raffle_id = raffleId
  if (sessionId) fields.session_id = sessionId
  if (subscriptionId) fields.subscription_id = subscriptionId
  if (plan) fields.plan = plan
  if (result) fields.result = result
  if (reason) fields.reason = reason
  if (stripeEvent) fields.stripe_event = stripeEvent
  if (typeof input.wizardStep === 'number' && Number.isFinite(input.wizardStep)) {
    fields.wizard_step = input.wizardStep
  } else {
    const wizardStep = cleanText(
      typeof input.wizardStep === 'number' ? String(input.wizardStep) : input.wizardStep,
      40
    )
    if (wizardStep) fields.wizard_step = wizardStep
  }
  if (typeof input.trial === 'boolean') fields.trial = input.trial
  if (typeof input.amountPaid === 'number' && Number.isFinite(input.amountPaid)) {
    fields.amount_paid = input.amountPaid
  }
  return fields
}

export function trialFunnelDistinctId(input: TrialFunnelFields): string {
  return cleanId(input.distinctId) || cleanId(input.userId) || cleanId(input.orgId) || 'anonymous'
}
