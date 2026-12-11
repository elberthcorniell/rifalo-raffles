import type { OrgPlan } from '@/lib/billing'
import { PLAN_OFFERS } from '@/lib/plan-offers'

export const PLAN_LABEL: Record<OrgPlan, string> = {
  free: PLAN_OFFERS.free.name,
  plus: PLAN_OFFERS.plus.name,
  unlimited: PLAN_OFFERS.unlimited.name,
}

/** Elbert's line. Do not paraphrase. */
export const UNLIMITED_UPGRADE_PROOF =
  'Las rifas con plan Ilimitado venden 80 veces más que las rifas en plan gratis.'

export const PLUS_UPGRADE_PROOF = 'Tu rifa no se frena a los 250 boletos.'

export function upgradeProof(plan: 'plus' | 'unlimited'): string {
  return plan === 'unlimited' ? UNLIMITED_UPGRADE_PROOF : PLUS_UPGRADE_PROOF
}
