import type { SupabaseClient } from '@supabase/supabase-js'
import { effectiveOrgPlan } from '@/lib/billing'
import type { OrgPlan } from '@/lib/constants'
import {
  aggregatePurchaseActivity,
  dashboardWindow,
  summarizeOrgs,
  type DayPoint,
  type OrgRef,
  type PurchaseRow,
  type TopOrg,
} from '@/lib/superadmin-dashboard-math'

export interface DashboardStats {
  users: number
  orgs: number
  orgsNewMonth: number
  orgsOnboardingOpen: number
  customDomains: number
  plans: Record<OrgPlan, number>
  raffles: {
    total: number
    active: number
    draft: number
    ended: number
    cancelled: number
    verificationPending: number
  }
  purchases: {
    pending: number
    pendingMonth: number
    confirmedMonth: number
    rejectedMonth: number
    ticketsMonth: number
    confirmedTicketsMonth: number
    revenueMonth: number
  }
  tickets: {
    reserved: number
    sold: number
  }
  series: DayPoint[]
  topOrgs: TopOrg[]
  truncated: boolean
}

type Admin = SupabaseClient

const PAGE_SIZE = 1000
const MAX_PAGES = 100

function num(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : 0
}

function isMissingDashboardRpc(error: { message?: string; code?: string }) {
  if (error.code === 'PGRST202' || error.code === '42883') return true
  const message = (error.message || '').toLowerCase()
  return (
    message.includes('superadmin_dashboard_stats') &&
    (message.includes('schema cache') ||
      message.includes('does not exist') ||
      message.includes('could not find'))
  )
}

async function fetchAll<T>(
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<{ rows: T[]; truncated: boolean }> {
  const rows: T[] = []
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1)
    if (error) throw new Error(error.message)
    const batch = data ?? []
    rows.push(...batch)
    if (batch.length < PAGE_SIZE) return { rows, truncated: false }
  }
  return { rows, truncated: true }
}

async function exactCount(
  query: PromiseLike<{ count: number | null; error: { message: string } | null }>
): Promise<number> {
  const { count, error } = await query
  if (error) throw new Error(error.message)
  return count ?? 0
}

async function countAuthUsers(admin: Admin) {
  let total = 0
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 })
    if (error) throw error
    total += data.users.length
    if (data.users.length < 200) break
  }
  return total
}

type OrgRow = {
  id: string
  name: string
  slug: string
  plan: string | null
  plan_override: string | null
  created_at: string
  custom_domain: string | null
  onboarding_completed_at: string | null
}

function toOrgRef(row: OrgRow): OrgRef {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    createdAt: row.created_at,
    customDomain: row.custom_domain,
    onboardingCompletedAt: row.onboarding_completed_at,
  }
}

async function loadOrgs(admin: Admin): Promise<OrgRow[]> {
  const { rows } = await fetchAll<OrgRow>((from, to) =>
    admin
      .from('organizations')
      .select('id, name, slug, plan, plan_override, created_at, custom_domain, onboarding_completed_at')
      .order('id', { ascending: true })
      .range(from, to)
  )
  return rows
}

function emptySeriesFromRpc(raw: unknown, fallback: DayPoint[]): DayPoint[] {
  if (!Array.isArray(raw)) return fallback
  const byDay = new Map(fallback.map((point) => [point.day, { ...point }]))
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const day = typeof row.day === 'string' ? row.day : ''
    const point = byDay.get(day)
    if (!point) continue
    point.confirmed = num(row.confirmed)
    point.pending = num(row.pending)
    point.tickets = num(row.tickets)
    point.revenue = num(row.revenue)
  }
  return fallback.map((point) => byDay.get(point.day) ?? point)
}

function normalizeRpc(raw: unknown, fallbackSeries: DayPoint[]): Omit<DashboardStats, 'users' | 'orgs' | 'orgsNewMonth' | 'orgsOnboardingOpen' | 'customDomains' | 'plans' | 'series'> & { series: DayPoint[] } {
  const data =
    typeof raw === 'string'
      ? (JSON.parse(raw) as Record<string, unknown>)
      : (raw as Record<string, unknown> | null)
  if (!data || typeof data !== 'object') {
    throw new Error('Respuesta inválida del resumen')
  }

  const raffles = (data.raffles ?? {}) as Record<string, unknown>
  const purchases = (data.purchases ?? {}) as Record<string, unknown>
  const tickets = (data.tickets ?? {}) as Record<string, unknown>
  const topOrgs = Array.isArray(data.topOrgs) ? data.topOrgs : []

  return {
    raffles: {
      total: num(raffles.total),
      active: num(raffles.active),
      draft: num(raffles.draft),
      ended: num(raffles.ended),
      cancelled: num(raffles.cancelled),
      verificationPending: num(raffles.verificationPending),
    },
    purchases: {
      pending: num(purchases.pending),
      pendingMonth: num(purchases.pendingMonth),
      confirmedMonth: num(purchases.confirmedMonth),
      rejectedMonth: num(purchases.rejectedMonth),
      ticketsMonth: num(purchases.ticketsMonth),
      confirmedTicketsMonth: num(purchases.confirmedTicketsMonth),
      revenueMonth: num(purchases.revenueMonth),
    },
    tickets: {
      reserved: num(tickets.reserved),
      sold: num(tickets.sold),
    },
    series: emptySeriesFromRpc(data.series, fallbackSeries),
    topOrgs: topOrgs.map((item) => {
      const row = (item ?? {}) as Record<string, unknown>
      return {
        id: String(row.id ?? ''),
        name: String(row.name ?? 'Sin nombre'),
        slug: String(row.slug ?? ''),
        tickets: num(row.tickets),
        revenue: num(row.revenue),
        pending: num(row.pending),
      }
    }),
    truncated: false,
  }
}

async function loadFromTables(
  admin: Admin,
  orgs: OrgRef[],
  window: ReturnType<typeof dashboardWindow>
) {
  const countRaffles = (status: string) =>
    exactCount(admin.from('raffles').select('*', { count: 'exact', head: true }).eq('status', status))

  const [
    active,
    draft,
    ended,
    cancelled,
    verificationPending,
    pending,
    reserved,
    sold,
    purchasePage,
  ] = await Promise.all([
    countRaffles('active'),
    countRaffles('draft'),
    countRaffles('ended'),
    countRaffles('cancelled'),
    exactCount(
      admin
        .from('raffles')
        .select('*', { count: 'exact', head: true })
        .eq('verification_status', 'pending')
    ),
    exactCount(
      admin.from('purchases').select('*', { count: 'exact', head: true }).eq('status', 'pending')
    ),
    exactCount(
      admin.from('tickets').select('*', { count: 'exact', head: true }).eq('status', 'reserved')
    ),
    exactCount(admin.from('tickets').select('*', { count: 'exact', head: true }).eq('status', 'sold')),
    fetchAll<{
      org_id: string
      quantity: number
      total_amount: number | string
      status: string
      submitted_at: string
    }>((from, to) =>
      admin
        .from('purchases')
        .select('id, org_id, quantity, total_amount, status, submitted_at')
        .gte('submitted_at', window.fetchStart.toISOString())
        .order('submitted_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to)
    ),
  ])

  const purchaseRows: PurchaseRow[] = purchasePage.rows.map((row) => ({
    orgId: row.org_id,
    quantity: num(row.quantity),
    totalAmount: num(row.total_amount),
    status: row.status,
    submittedAt: row.submitted_at,
  }))
  const activity = aggregatePurchaseActivity(purchaseRows, orgs, window)

  return {
    raffles: {
      total: active + draft + ended + cancelled,
      active,
      draft,
      ended,
      cancelled,
      verificationPending,
    },
    purchases: {
      pending,
      pendingMonth: activity.pendingMonth,
      confirmedMonth: activity.confirmedMonth,
      rejectedMonth: activity.rejectedMonth,
      ticketsMonth: activity.ticketsMonth,
      confirmedTicketsMonth: activity.confirmedTicketsMonth,
      revenueMonth: activity.revenueMonth,
    },
    tickets: { reserved, sold },
    series: activity.series,
    topOrgs: activity.topOrgs,
    truncated: purchasePage.truncated,
  }
}

export async function loadSuperadminDashboard(admin: Admin): Promise<DashboardStats> {
  const window = dashboardWindow()
  const [users, orgRows, rpc] = await Promise.all([
    countAuthUsers(admin),
    loadOrgs(admin),
    admin.rpc('superadmin_dashboard_stats'),
  ])

  const orgs = orgRows.map(toOrgRef)
  const plans: Record<OrgPlan, number> = { free: 0, plus: 0, unlimited: 0 }
  for (const row of orgRows) plans[effectiveOrgPlan(row)] += 1

  let activity: Awaited<ReturnType<typeof loadFromTables>>
  if (rpc.error) {
    if (!isMissingDashboardRpc(rpc.error)) throw new Error(rpc.error.message)
    activity = await loadFromTables(admin, orgs, window)
  } else {
    activity = normalizeRpc(rpc.data, window.series)
  }

  const orgSummary = summarizeOrgs(orgs, window, activity.series)

  return {
    users,
    orgs: orgRows.length,
    orgsNewMonth: orgSummary.orgsNewMonth,
    orgsOnboardingOpen: orgSummary.orgsOnboardingOpen,
    customDomains: orgSummary.customDomains,
    plans,
    raffles: activity.raffles,
    purchases: activity.purchases,
    tickets: activity.tickets,
    series: orgSummary.series,
    topOrgs: activity.topOrgs,
    truncated: activity.truncated,
  }
}
