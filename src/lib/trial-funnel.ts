import {
  sanitizeTrialFunnelFields,
  trialFunnelDistinctId,
  trialFunnelEventName,
  TRIAL_FUNNEL_PREFIX,
  type TrialFunnelFields,
  type TrialFunnelStep,
} from '@/lib/trial-funnel-shared'

export {
  isTrialFunnelStep,
  sanitizeTrialFunnelFields,
  trialFunnelEventName,
  TRIAL_FUNNEL_PREFIX,
  TRIAL_FUNNEL_STEPS,
} from '@/lib/trial-funnel-shared'
export type { TrialFunnelFields, TrialFunnelStep } from '@/lib/trial-funnel-shared'

/** Structured server log + PostHog event. Never throws. No secrets or card data. */
export async function logTrialFunnel(step: TrialFunnelStep, input: TrialFunnelFields = {}): Promise<void> {
  const fields = sanitizeTrialFunnelFields(input)
  const distinctId = trialFunnelDistinctId(input)

  try {
    console.info(TRIAL_FUNNEL_PREFIX, JSON.stringify({ step, distinct_id: distinctId, ...fields }))
  } catch {
    console.info(TRIAL_FUNNEL_PREFIX, step)
  }

  try {
    const { captureServerEvent } = await import('@/lib/posthog-server')
    await captureServerEvent(distinctId, trialFunnelEventName(step), fields)
  } catch (error) {
    console.error(
      TRIAL_FUNNEL_PREFIX,
      JSON.stringify({
        step: 'posthog_error',
        reason: error instanceof Error ? error.message : 'unknown',
      })
    )
  }
}
