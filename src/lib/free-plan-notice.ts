import { isPaidOrgPlan } from '@/lib/billing'
import type { OrgPlan } from '@/lib/constants'

/**
 * Free accounts see the upgrade notice once they have used this share of the
 * monthly ticket cap. 80% of the Gratis cap (250) is 200 tickets.
 */
export const FREE_PLAN_TICKET_NOTICE_RATIO = 0.8

/**
 * Pending comprobantes still waiting for the organizer to approve or reject.
 * This is the same count as the admin dashboard's "Compras pendientes" and the
 * review reminder: rows in `purchases` with status `pending`. One row is one
 * receipt. Referral rewards are inserted already confirmed, so they are not
 * in this count.
 *
 * The free plan is meant to show a few pending purchases, and the review
 * email already nudges at 1. Ten is a backlog: enough manual reviews that
 * Ilimitado's team approval saves real time.
 */
export const FREE_PLAN_PENDING_RECEIPT_NOTICE_AT = 10

export const FREE_PLAN_NOTICE_HREF = '/admin/billing'

export type FreePlanNoticeReason = 'tickets' | 'receipts' | 'both'

export type FreePlanNotice = {
  reason: FreePlanNoticeReason
  ticketsUsed: number
  ticketLimit: number | null
  pendingReceipts: number
}

export type FreePlanNoticeCopy = {
  title: string
  body: string
  cta: string
  href: string
}

export function freePlanTicketNoticeAt(limit: number): number {
  if (!Number.isFinite(limit) || limit <= 0) return Number.POSITIVE_INFINITY
  return Math.ceil(limit * FREE_PLAN_TICKET_NOTICE_RATIO)
}

function finiteCount(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0
  return value
}

/** Null for paid plans and for free accounts still under both thresholds. */
export function freePlanUpgradeNotice(input: {
  plan: OrgPlan
  ticketsUsed: number
  ticketLimit: number | null
  pendingReceipts: number
}): FreePlanNotice | null {
  if (isPaidOrgPlan(input.plan)) return null

  const ticketsUsed = finiteCount(input.ticketsUsed)
  const pendingReceipts = finiteCount(input.pendingReceipts)
  const ticketLimit =
    input.ticketLimit != null && Number.isFinite(input.ticketLimit)
      ? input.ticketLimit
      : null
  const tickets =
    ticketLimit != null &&
    ticketLimit > 0 &&
    ticketsUsed >= freePlanTicketNoticeAt(ticketLimit)
  const receipts = pendingReceipts >= FREE_PLAN_PENDING_RECEIPT_NOTICE_AT

  if (!tickets && !receipts) return null

  return {
    reason: tickets && receipts ? 'both' : tickets ? 'tickets' : 'receipts',
    ticketsUsed,
    ticketLimit,
    pendingReceipts,
  }
}

export function freePlanNoticeCopy(notice: FreePlanNotice): FreePlanNoticeCopy {
  const used = notice.ticketsUsed
  const limit = notice.ticketLimit
  const pending = notice.pendingReceipts
  const atLimit = limit != null && used >= limit
  const cta = 'Ver planes'
  const href = FREE_PLAN_NOTICE_HREF

  if (notice.reason === 'receipts') {
    return {
      title: 'Muchos comprobantes por revisar',
      body: `Tienes ${pending} comprobantes pendientes. Con Ilimitado, tu equipo los aprueba contigo y te ahorras ese tiempo.`,
      cta,
      href,
    }
  }

  if (notice.reason === 'tickets') {
    if (atLimit) {
      return {
        title: 'Ya no puedes vender más',
        body: `Llegaste a los ${limit} boletos de este mes. Mejora tu plan y sigues vendiendo.`,
        cta,
        href,
      }
    }
    return {
      title: 'Estás por dejar de vender',
      body: `Llevas ${used} de ${limit} boletos este mes. Al llegar al tope, dejas de vender. Mejora tu plan y sigues vendiendo.`,
      cta,
      href,
    }
  }

  if (atLimit) {
    return {
      title: 'Ya no puedes vender más',
      body: `Llegaste a los ${limit} boletos y tienes ${pending} comprobantes por revisar. Mejora tu plan para seguir vendiendo y revisar más rápido.`,
      cta,
      href,
    }
  }

  return {
    title: 'Estás por dejar de vender',
    body: `Llevas ${used} de ${limit} boletos y tienes ${pending} comprobantes por revisar. Al llegar al tope, dejas de vender. Mejora tu plan para seguir vendiendo y revisar más rápido.`,
    cta,
    href,
  }
}
