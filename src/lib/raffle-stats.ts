import { isManualPurchase } from '@/lib/manual-purchase'

export const RAFFLE_STATS_PLAN_ERROR =
  'Las estadísticas de la rifa están en los planes Plus e Ilimitado.'

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export type PurchaseReceiptRow = {
  customer_id?: string | null
  kind?: string | null
  voucher_path?: string | null
  notes?: string | null
}

export type RaffleAnalyticsCounts = {
  views: number
  paymentsStarted: number
}

export type RaffleStatsPayload = {
  views: number | null
  paymentsStarted: number | null
  paymentsSent: number
  analyticsAvailable: boolean
}

/** Buyer uploaded a comprobante. Manual panel sales and referral rewards do not count. */
export function isUploadedReceiptPurchase(purchase: PurchaseReceiptRow): boolean {
  if (purchase.kind && purchase.kind !== 'paid') return false
  if (isManualPurchase(purchase)) return false
  return Boolean(purchase.voucher_path?.trim())
}

/** Unique buyers who uploaded at least one comprobante for this raffle. */
export function countBuyersWhoSentPayment(purchases: PurchaseReceiptRow[]): number {
  const buyers = new Set<string>()
  for (const purchase of purchases) {
    if (!isUploadedReceiptPurchase(purchase)) continue
    const customerId = purchase.customer_id?.trim()
    if (customerId) buyers.add(customerId)
  }
  return buyers.size
}

export function rafflePublicPathnames(raffleId: string): { tenant: string; explore: string } {
  return {
    tenant: `/raffles/${raffleId}`,
    explore: `/explore/${raffleId}`,
  }
}

/**
 * Lifetime views and unique buyers who opened Comprar Boletos.
 * `$pageview` is the only record of tenant raffle page visits: `raffle_viewed`
 * fires on the explore catalog only. `raffle_purchase_started` is the Comprar
 * Boletos click; checkout does not write a purchase until the receipt arrives.
 */
export function raffleAnalyticsQuery(raffleId: string, sinceIso: string): string {
  if (!UUID_RE.test(raffleId)) {
    throw new Error('ID inválido')
  }
  const since = hogQlDateTime(sinceIso)
  const paths = rafflePublicPathnames(raffleId)
  return `
SELECT
  countIf(
    event = '$pageview'
    AND (
      properties.$pathname = '${paths.tenant}'
      OR properties.$pathname = '${paths.explore}'
    )
  ) AS views,
  uniqIf(
    person_id,
    event = 'raffle_purchase_started'
    AND toString(properties.raffle_id) = '${raffleId}'
  ) AS payments_started
FROM events
WHERE timestamp >= toDateTime('${since}')
  AND event IN ('$pageview', 'raffle_purchase_started')
`.trim()
}

export function hogQlDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    throw new Error('Fecha inválida')
  }
  return date.toISOString().slice(0, 19).replace('T', ' ')
}

export function parseHogQlCount(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.trunc(n)
}

export function parseRaffleAnalyticsResult(payload: unknown): RaffleAnalyticsCounts | null {
  if (!payload || typeof payload !== 'object') return null
  const body = payload as {
    results?: unknown
    columns?: unknown
    error?: unknown
  }
  if (body.error) return null
  if (!Array.isArray(body.results) || body.results.length === 0) return null

  const row = body.results[0]
  if (Array.isArray(row)) {
    const columns = Array.isArray(body.columns) ? body.columns.map(String) : []
    const viewsIndex = columns.indexOf('views')
    const startedIndex = columns.indexOf('payments_started')
    return {
      views: parseHogQlCount(row[viewsIndex >= 0 ? viewsIndex : 0]),
      paymentsStarted: parseHogQlCount(row[startedIndex >= 0 ? startedIndex : 1]),
    }
  }

  if (row && typeof row === 'object') {
    const record = row as Record<string, unknown>
    return {
      views: parseHogQlCount(record.views),
      paymentsStarted: parseHogQlCount(record.payments_started),
    }
  }

  return null
}

export function emptyAnalytics(): Pick<RaffleStatsPayload, 'views' | 'paymentsStarted' | 'analyticsAvailable'> {
  return { views: null, paymentsStarted: null, analyticsAvailable: false }
}
