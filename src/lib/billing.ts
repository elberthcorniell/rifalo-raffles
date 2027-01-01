import type { OrgPlan } from '@/lib/constants'
import { PLAN_LIMITS } from '@/lib/constants'

export type { OrgPlan }

export interface TicketQuota {
  plan: OrgPlan
  used: number
  limit: number | null
  remaining: number | null
}

export function normalizeOrgPlan(value: unknown): OrgPlan {
  if (value === 'plus' || value === 'unlimited') return value
  return 'free'
}

export function parseOrgPlanOverride(value: unknown): OrgPlan | null {
  if (value === 'free' || value === 'plus' || value === 'unlimited') return value
  return null
}

export function purchasedOrgPlan(org: { plan?: unknown }): OrgPlan {
  return normalizeOrgPlan(org.plan)
}

export function effectiveOrgPlan(org: {
  plan?: unknown
  plan_override?: unknown
}): OrgPlan {
  return parseOrgPlanOverride(org.plan_override) ?? purchasedOrgPlan(org)
}

/** Plus and Unlimited are the paid plans. Free is the only unpaid plan. */
export function isPaidOrgPlan(plan: OrgPlan): boolean {
  return plan === 'plus' || plan === 'unlimited'
}

export type PaidOrgPlan = Exclude<OrgPlan, 'free'>

export function parsePaidOrgPlan(value: unknown): PaidOrgPlan | null {
  if (value === 'plus' || value === 'unlimited') return value
  return null
}

/** Free orgs see the post-share plan screen. A paid plan_override hides it. */
export function shouldShowPlanUpsell(org: {
  plan?: unknown
  plan_override?: unknown
}): boolean {
  return !isPaidOrgPlan(effectiveOrgPlan(org))
}

export function adminBillingUpgradePath(plan: PaidOrgPlan): string {
  return `/admin/billing?upgrade=${plan}`
}

const PLAN_RANK: Record<OrgPlan, number> = {
  free: 0,
  plus: 1,
  unlimited: 2,
}

/** True when `plan` is the required plan or a higher one. Pass effectiveOrgPlan. */
export function planIncludes(plan: OrgPlan, required: OrgPlan): boolean {
  return PLAN_RANK[plan] >= PLAN_RANK[required]
}

export function planTicketLimit(plan: OrgPlan): number | null {
  return PLAN_LIMITS[plan]
}

export function parseQuotaRow(raw: unknown): TicketQuota {
  const row = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const plan = normalizeOrgPlan(row.plan)
  const used = Number(row.used) || 0
  const limit =
    row.limit === null || row.limit === undefined ? null : Number(row.limit)
  const remaining =
    row.remaining === null || row.remaining === undefined
      ? limit === null
        ? null
        : Math.max(limit - used, 0)
      : Number(row.remaining)
  return { plan, used, limit, remaining }
}

export function isQuotaExceededError(message: string | undefined | null): boolean {
  return !!message && message.includes('TICKET_QUOTA_EXCEEDED')
}

export function isFailedPaymentStatus(status: unknown): boolean {
  return status === 'past_due' || status === 'unpaid'
}

/** Day and month in Spanish, e.g. "5 de enero". */
export function formatPaymentRetryDate(unixSeconds: unknown): string | null {
  const seconds = typeof unixSeconds === 'number' ? unixSeconds : Number(unixSeconds)
  if (!Number.isFinite(seconds) || seconds <= 0) return null
  const date = new Date(seconds * 1000)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString('es-DO', {
    day: 'numeric',
    month: 'long',
    timeZone: 'America/Santo_Domingo',
  })
}
