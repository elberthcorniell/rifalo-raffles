import { parseOrgPlanOverride } from '@/lib/billing'

export const TRIAL_PERIOD_DAYS = 7

export const PUBLISH_CARD_COPY =
  'Pon tu tarjeta para publicar tu rifa. No te cobramos nada hasta el día 8 y cancelas cuando quieras desde tu panel.'

export const PUBLISH_CARD_TRIAL_COPY =
  'Plus e Ilimitado incluyen 7 días de prueba. Pides la tarjeta ahora y el cobro empieza el día 8.'

export const PUBLISH_CARD_DEBIT_COPY = 'Aceptamos tarjetas de débito y crédito.'

export const PUBLISH_CARD_BUTTON = 'Publicar mi rifa'

export const SALES_PAUSED_BUYER_COPY =
  'Esta rifa no está aceptando compras en este momento. Intenta más tarde.'

export const PLAN_REQUIRED_ORGANIZER_COPY =
  'Tu rifa dejó de aceptar compras nuevas. Activa o renueva tu plan para seguir vendiendo. Los datos de tus compradores se quedan en tu panel.'

export type PublishOrg = {
  billing_legacy?: unknown
  plan_override?: unknown
  stripe_subscription_status?: unknown
  trial_used_at?: unknown
}

export type PublishRaffle = {
  sales_grandfathered?: unknown
  status?: unknown
  tickets_status?: unknown
}

export function hasLiveSubscription(status: unknown): boolean {
  return status === 'active' || status === 'trialing'
}

/**
 * Existing orgs and plan_override orgs keep today's publish and free-plan rules.
 * A missing billing_legacy value is treated as grandfathered so a deploy that
 * lands before the migration does not pause current raffles.
 */
export function orgIsGrandfathered(org: PublishOrg): boolean {
  if (org.billing_legacy !== false) return true
  return parseOrgPlanOverride(org.plan_override) != null
}

export function orgCanPublishRaffle(org: PublishOrg): boolean {
  if (orgIsGrandfathered(org)) return true
  return hasLiveSubscription(org.stripe_subscription_status)
}

export function orgTrialEligible(org: PublishOrg): boolean {
  if (orgIsGrandfathered(org)) return false
  if (org.trial_used_at) return false
  if (hasLiveSubscription(org.stripe_subscription_status)) return false
  return true
}

export function raffleCanAcceptPurchases(org: PublishOrg, raffle: PublishRaffle): boolean {
  if (raffle.tickets_status === 'generating' || raffle.tickets_status === 'failed') return false
  if (raffle.sales_grandfathered === true) return true
  return orgCanPublishRaffle(org)
}

export function organizerNeedsPlan(org: PublishOrg): boolean {
  return !orgCanPublishRaffle(org)
}
