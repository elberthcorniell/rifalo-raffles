import { captureClientEvent } from '@/lib/explore-analytics'
import {
  isTrialFunnelStep,
  trialFunnelEventName,
  type TrialFunnelFields,
  type TrialFunnelStep,
} from '@/lib/trial-funnel-shared'

/** Browser step: PostHog client event plus a server log. Never throws. */
export function reportTrialFunnel(step: TrialFunnelStep, fields: TrialFunnelFields = {}) {
  try {
    if (!isTrialFunnelStep(step)) return
    const properties: Record<string, string | number | boolean> = {}
    if (fields.orgId) properties.org_id = fields.orgId
    if (fields.userId) properties.user_id = fields.userId
    if (fields.raffleId) properties.raffle_id = fields.raffleId
    if (fields.plan) properties.plan = fields.plan
    if (fields.sessionId) properties.session_id = fields.sessionId
    if (fields.result) properties.result = fields.result
    if (fields.reason) properties.reason = fields.reason
    if (fields.wizardStep != null) properties.wizard_step = fields.wizardStep
    if (typeof fields.trial === 'boolean') properties.trial = fields.trial
    captureClientEvent(trialFunnelEventName(step), properties, true)
    void fetch('/api/trial-funnel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      keepalive: true,
      body: JSON.stringify({ step, ...fields }),
    }).catch(() => {
      // Funnel logging must not block signup or publish.
    })
  } catch {
    // Funnel logging must not block signup or publish.
  }
}
