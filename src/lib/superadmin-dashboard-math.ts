/**
 * Santo Domingo calendar math for the superadmin resumen.
 * Keep in sync with superadmin_dashboard_stats() — Dominican Republic is UTC−4 year-round.
 */

const SD_OFFSET = '-04:00'

export interface DayPoint {
  day: string
  tickets: number
  confirmed: number
  pending: number
  revenue: number
  signups: number
}

export interface TopOrg {
  id: string
  name: string
  slug: string
  tickets: number
  revenue: number
  pending: number
}

export interface PurchaseRow {
  orgId: string
  quantity: number
  totalAmount: number
  status: string
  submittedAt: string
}

export interface OrgRef {
  id: string
  name: string
  slug: string
  createdAt?: string | null
  customDomain?: string | null
  onboardingCompletedAt?: string | null
}

export interface DashboardWindow {
  today: string
  startDay: string
  monthStart: Date
  monthEnd: Date
  fetchStart: Date
  series: DayPoint[]
}

export interface PurchaseActivity {
  confirmedMonth: number
  rejectedMonth: number
  pendingMonth: number
  ticketsMonth: number
  confirmedTicketsMonth: number
  revenueMonth: number
  series: DayPoint[]
  topOrgs: TopOrg[]
}

export function formatSdDay(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Santo_Domingo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

export function sdStartOfDay(day: string): Date {
  return new Date(`${day}T00:00:00${SD_OFFSET}`)
}

export function addSdDays(day: string, delta: number): string {
  const date = sdStartOfDay(day)
  date.setUTCDate(date.getUTCDate() + delta)
  return formatSdDay(date)
}

function nextMonthStart(monthStartDay: string): string {
  const [year, month] = monthStartDay.split('-').map(Number)
  if (month === 12) return `${year + 1}-01-01`
  return `${year}-${String(month + 1).padStart(2, '0')}-01`
}

function emptyPoint(day: string): DayPoint {
  return { day, tickets: 0, confirmed: 0, pending: 0, revenue: 0, signups: 0 }
}

export function dashboardWindow(now = new Date()): DashboardWindow {
  const today = formatSdDay(now)
  const startDay = addSdDays(today, -29)
  const monthStartDay = `${today.slice(0, 7)}-01`
  const monthEndDay = nextMonthStart(monthStartDay)
  const fetchStartDay = startDay < monthStartDay ? startDay : monthStartDay
  const series = Array.from({ length: 30 }, (_, index) => emptyPoint(addSdDays(startDay, index)))

  return {
    today,
    startDay,
    monthStart: sdStartOfDay(monthStartDay),
    monthEnd: sdStartOfDay(monthEndDay),
    fetchStart: sdStartOfDay(fetchStartDay),
    series,
  }
}

export function aggregatePurchaseActivity(
  rows: PurchaseRow[],
  orgs: OrgRef[],
  window: DashboardWindow
): PurchaseActivity {
  const series = window.series.map((point) => ({ ...point }))
  const byDay = new Map(series.map((point) => [point.day, point]))
  const orgById = new Map(orgs.map((org) => [org.id, org]))
  const totals = new Map<string, { tickets: number; revenue: number; pending: number }>()

  let confirmedMonth = 0
  let rejectedMonth = 0
  let pendingMonth = 0
  let ticketsMonth = 0
  let confirmedTicketsMonth = 0
  let revenueMonth = 0

  for (const row of rows) {
    const submitted = new Date(row.submittedAt)
    if (Number.isNaN(submitted.getTime())) continue

    const quantity = Number(row.quantity) || 0
    const amount = Number(row.totalAmount) || 0
    const inMonth = submitted >= window.monthStart && submitted < window.monthEnd
    const point = byDay.get(formatSdDay(submitted))

    if (row.status === 'rejected') {
      if (inMonth) rejectedMonth += 1
      continue
    }

    if (row.status !== 'pending' && row.status !== 'confirmed') continue

    if (inMonth) {
      ticketsMonth += quantity
      const orgTotals = totals.get(row.orgId) ?? { tickets: 0, revenue: 0, pending: 0 }
      orgTotals.tickets += quantity
      if (row.status === 'pending') {
        pendingMonth += 1
        orgTotals.pending += 1
      } else {
        confirmedMonth += 1
        confirmedTicketsMonth += quantity
        revenueMonth += amount
        orgTotals.revenue += amount
      }
      totals.set(row.orgId, orgTotals)
    }

    if (!point) continue
    point.tickets += quantity
    if (row.status === 'pending') point.pending += quantity
    else {
      point.confirmed += quantity
      point.revenue += amount
    }
  }

  const topOrgs = Array.from(totals.entries())
    .filter(([, totalsForOrg]) => totalsForOrg.tickets > 0)
    .sort((a, b) => b[1].tickets - a[1].tickets || b[1].revenue - a[1].revenue)
    .slice(0, 6)
    .map(([id, totalsForOrg]) => {
      const org = orgById.get(id)
      return {
        id,
        name: org?.name || 'Sin nombre',
        slug: org?.slug || '',
        tickets: totalsForOrg.tickets,
        revenue: totalsForOrg.revenue,
        pending: totalsForOrg.pending,
      }
    })

  return {
    confirmedMonth,
    rejectedMonth,
    pendingMonth,
    ticketsMonth,
    confirmedTicketsMonth,
    revenueMonth,
    series,
    topOrgs,
  }
}

export function summarizeOrgs(orgs: OrgRef[], window: DashboardWindow, series: DayPoint[]) {
  const next = series.map((point) => ({ ...point, signups: 0 }))
  const byDay = new Map(next.map((point) => [point.day, point]))
  let orgsNewMonth = 0
  let orgsOnboardingOpen = 0
  let customDomains = 0

  for (const org of orgs) {
    if (!org.onboardingCompletedAt) orgsOnboardingOpen += 1
    if (org.customDomain?.trim()) customDomains += 1
    if (!org.createdAt) continue

    const created = new Date(org.createdAt)
    if (Number.isNaN(created.getTime())) continue
    if (created >= window.monthStart && created < window.monthEnd) orgsNewMonth += 1

    const point = byDay.get(formatSdDay(created))
    if (point) point.signups += 1
  }

  return { series: next, orgsNewMonth, orgsOnboardingOpen, customDomains }
}
