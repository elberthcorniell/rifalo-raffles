import { effectiveOrgPlan } from '@/lib/billing'
import { raffleCanAcceptPurchases } from '@/lib/publish-access'
import { listPublicBlessedNumbers } from '@/lib/blessed-numbers-store'
import { createAdminClient, hasSupabaseConfig } from '@/lib/supabase/admin'
import type { BundlePrice } from '@/lib/ticket-bundles'
import type { DbRaffle, Raffle, TicketBundle } from '@/types/raffle'
import type { OrgPlan } from '@/lib/constants'

export function getPublicImageUrl(path: string | null | undefined): string {
  if (!path) return '/placeholder.svg'
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('/')) {
    return path
  }
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!base) return '/placeholder.svg'
  return `${base}/storage/v1/object/public/raffle-images/${path}`
}

export function computeTimeLeft(endDate: string | null | undefined): string {
  if (!endDate) return 'Sin fecha'
  const end = new Date(endDate)
  const now = new Date()
  const diffTime = end.getTime() - now.getTime()
  if (diffTime <= 0) return 'Finalizada'
  const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24))
  const diffHours = Math.floor((diffTime % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))
  return `${diffDays}d ${diffHours}h`
}

export async function getTicketCounts(raffleIds: string[]): Promise<
  Record<string, { total: number; taken: number; available: number }>
> {
  const result: Record<string, { total: number; taken: number; available: number }> = {}
  for (const id of raffleIds) {
    result[id] = { total: 0, taken: 0, available: 0 }
  }
  if (raffleIds.length === 0) return result
  if (!hasSupabaseConfig()) return result

  const supabase = createAdminClient()
  // Count in SQL. Selecting ticket rows is capped at max_rows (1000), so a
  // 10,000-ticket raffle would otherwise display as 1,000.
  const { data, error } = await supabase.rpc('superadmin_raffle_ticket_counts', {
    p_raffle_ids: raffleIds,
  })

  if (error) {
    console.error('Error fetching ticket counts:', error)
    return result
  }

  for (const row of data || []) {
    const bucket = result[row.raffle_id]
    if (!bucket) continue
    const total = Number(row.total) || 0
    const taken = Number(row.taken) || 0
    bucket.total = total
    bucket.taken = taken
    bucket.available = Math.max(0, total - taken)
  }

  return result
}

export async function listRaffleBundles(
  admin: AdminClient,
  raffleIds: string[]
): Promise<Record<string, TicketBundle[]>> {
  const result: Record<string, TicketBundle[]> = {}
  for (const id of raffleIds) result[id] = []
  if (raffleIds.length === 0) return result

  const { data, error } = await admin
    .from('ticket_bundles')
    .select('id, raffle_id, quantity, price, label, badge')
    .in('raffle_id', raffleIds)
    .order('quantity', { ascending: true })

  if (error) {
    console.error('Error fetching ticket bundles:', error.message)
    return result
  }

  for (const row of data || []) {
    const list = result[row.raffle_id]
    if (!list) continue
    const badge = row.badge === 'best' || row.badge === 'vip' ? row.badge : ''
    list.push({
      id: row.id,
      quantity: Number(row.quantity),
      price: Number(row.price),
      label: row.label || '',
      badge,
    })
  }

  return result
}

export async function replaceRaffleBundles(
  admin: AdminClient,
  raffleId: string,
  bundles: BundlePrice[]
) {
  const { error: deleteError } = await admin
    .from('ticket_bundles')
    .delete()
    .eq('raffle_id', raffleId)

  if (deleteError) throw new Error(deleteError.message)
  if (bundles.length === 0) return

  const { error } = await admin.from('ticket_bundles').insert(
    bundles.map((bundle, index) => ({
      raffle_id: raffleId,
      quantity: bundle.quantity,
      price: bundle.price,
      label: bundle.label || '',
      badge: bundle.badge || '',
      sort_order: index,
    }))
  )

  if (error) throw new Error(error.message)
}

const MAX_RAFFLE_TICKETS = 100000
const TICKET_MUTATION_CHUNK = 200
/** Stay well under the 8s authenticator statement_timeout (2,000–5,000 tickets ≈ 3–6s). */
export const TICKET_RANGE_BATCH_SIZE = 2000

type AdminClient = ReturnType<typeof createAdminClient>
type TicketRow = { id: string; number: number; status: string }

async function applyInChunks<T>(
  items: T[],
  apply: (chunk: T[]) => Promise<{ error: { message: string } | null }>
) {
  for (let i = 0; i < items.length; i += TICKET_MUTATION_CHUNK) {
    const { error } = await apply(items.slice(i, i + TICKET_MUTATION_CHUNK))
    if (error) throw new Error(error.message)
  }
}

const TICKET_PAGE_SIZE = 1000

/** Page through tickets. A single select is capped at max_rows (1000). */
async function fetchAllTickets(admin: AdminClient, raffleId: string): Promise<TicketRow[]> {
  const rows: TicketRow[] = []
  for (let from = 0; ; from += TICKET_PAGE_SIZE) {
    const { data, error } = await admin
      .from('tickets')
      .select('id, number, status')
      .eq('raffle_id', raffleId)
      .order('number', { ascending: true })
      .range(from, from + TICKET_PAGE_SIZE - 1)

    if (error) throw new Error(error.message)
    const page = (data ?? []) as TicketRow[]
    rows.push(...page)
    if (page.length < TICKET_PAGE_SIZE) break
  }
  return rows
}

async function rebuildTicketRanges(admin: AdminClient, raffleId: string) {
  const remaining = await fetchAllTickets(admin, raffleId)

  const { error: deleteRangesError } = await admin
    .from('ticket_ranges')
    .delete()
    .eq('raffle_id', raffleId)

  if (deleteRangesError) throw new Error(deleteRangesError.message)

  const tickets = remaining
  if (tickets.length === 0) return

  const groups: { start: number; end: number; ids: string[] }[] = []
  for (const ticket of tickets) {
    const last = groups[groups.length - 1]
    if (last && ticket.number === last.end + 1) {
      last.end = ticket.number
      last.ids.push(ticket.id)
    } else {
      groups.push({ start: ticket.number, end: ticket.number, ids: [ticket.id] })
    }
  }

  for (const group of groups) {
    const { data: range, error: insertError } = await admin
      .from('ticket_ranges')
      .insert({
        raffle_id: raffleId,
        start_number: group.start,
        end_number: group.end,
      })
      .select('id')
      .single()

    if (insertError || !range) {
      throw new Error(insertError?.message || 'No se pudo reconstruir el rango')
    }

    await applyInChunks(group.ids, async (chunk) => {
      const { error } = await admin
        .from('tickets')
        .update({ range_id: range.id })
        .in('id', chunk)
      return { error }
    })
  }
}

async function mergeAdjacentRanges(admin: AdminClient, raffleId: string) {
  const { data: ranges, error } = await admin
    .from('ticket_ranges')
    .select('id, start_number, end_number')
    .eq('raffle_id', raffleId)
    .order('start_number', { ascending: true })

  if (error) throw new Error(error.message)
  if (!ranges || ranges.length < 2) return

  for (let i = 0; i < ranges.length - 1; i++) {
    const current = ranges[i]
    const next = ranges[i + 1]
    if (current.end_number + 1 !== next.start_number) continue

    const { error: moveError } = await admin
      .from('tickets')
      .update({ range_id: current.id })
      .eq('range_id', next.id)
    if (moveError) throw new Error(moveError.message)

    const { error: updateError } = await admin
      .from('ticket_ranges')
      .update({ end_number: next.end_number })
      .eq('id', current.id)
    if (updateError) throw new Error(updateError.message)

    const { error: deleteError } = await admin.from('ticket_ranges').delete().eq('id', next.id)
    if (deleteError) throw new Error(deleteError.message)

    current.end_number = next.end_number
    ranges.splice(i + 1, 1)
    i -= 1
  }
}

/**
 * Insert tickets for `[start, end]` in batches. Each PostgREST RPC is one
 * statement under the 8s timeout. Highest numbers go first so padding can
 * follow the full range once those tickets exist.
 */
export async function generateTicketRange(
  admin: AdminClient,
  raffleId: string,
  start: number,
  end: number
): Promise<{ data: string | null; error: { message: string } | null }> {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    return { data: null, error: { message: `Invalid range: start=${start} end=${end}` } }
  }
  if (end - start + 1 > MAX_RAFFLE_TICKETS) {
    return { data: null, error: { message: 'Range too large (max 100000 tickets)' } }
  }

  let rangeId: string | null = null
  for (let batchEnd = end; batchEnd >= start; ) {
    const batchStart = Math.max(start, batchEnd - TICKET_RANGE_BATCH_SIZE + 1)
    const { data, error } = await admin.rpc('generate_ticket_range', {
      p_raffle_id: raffleId,
      p_start: batchStart,
      p_end: batchEnd,
    })
    if (error) return { data: rangeId, error }
    rangeId = (data as string | null) ?? rangeId
    batchEnd = batchStart - 1
  }

  try {
    await mergeAdjacentRanges(admin, raffleId)
  } catch (err) {
    return {
      data: rangeId,
      error: { message: err instanceof Error ? err.message : 'No se pudieron unir los rangos' },
    }
  }

  return { data: rangeId, error: null }
}

/**
 * Grow or shrink a raffle's ticket pool to match `desiredTotal`.
 * Adds numbers after the current max; removes highest available tickets.
 */
export async function syncRaffleTicketTotal(
  admin: AdminClient,
  raffleId: string,
  desiredTotal: number
) {
  const desired = Math.floor(Number(desiredTotal))
  if (!Number.isFinite(desired) || desired < 1) {
    throw new Error('El total de boletos debe ser al menos 1')
  }
  if (desired > MAX_RAFFLE_TICKETS) {
    throw new Error(`El total no puede superar ${MAX_RAFFLE_TICKETS.toLocaleString('es-DO')} boletos`)
  }

  const rows = await fetchAllTickets(admin, raffleId)
  const taken = rows.filter((ticket) => ticket.status !== 'available').length
  if (desired < taken) {
    throw new Error(
      `No se puede reducir a ${desired.toLocaleString('es-DO')}. Hay ${taken.toLocaleString('es-DO')} boletos tomados.`
    )
  }
  if (desired === rows.length) return

  if (desired > rows.length) {
    const add = desired - rows.length
    const maxNumber = rows.length ? rows[rows.length - 1].number : 0
    const { error: rangeError } = await generateTicketRange(
      admin,
      raffleId,
      maxNumber + 1,
      maxNumber + add
    )
    if (rangeError) throw new Error(rangeError.message)
    return
  }

  const removable = rows
    .filter((ticket) => ticket.status === 'available')
    .sort((a, b) => b.number - a.number)
    .slice(0, rows.length - desired)
    .map((ticket) => ticket.id)

  await applyInChunks(removable, async (chunk) => {
    const { error } = await admin.from('tickets').delete().in('id', chunk)
    return { error }
  })
  await rebuildTicketRanges(admin, raffleId)
}

export function mapRaffle(
  row: DbRaffle,
  counts?: { total: number; taken: number; available: number }
): Raffle {
  return {
    id: row.id,
    title: row.title || 'Rifa sin título',
    description: row.description || 'Participa en esta increíble rifa y gana premios increíbles.',
    ticketPrice: Number(row.ticket_price) || 0,
    minTickets: Math.max(1, Number(row.min_tickets) || 1),
    totalTickets: counts?.total ?? 0,
    soldTickets: counts?.taken ?? 0,
    timeLeft: computeTimeLeft(row.end_date),
    image: getPublicImageUrl(row.image_path),
    featured: row.featured === true,
    status: row.status,
    endDate: row.end_date,
    verificationStatus: row.verification_status || 'none',
    verificationNote: row.verification_note ?? null,
    verificationRequestedAt: row.verification_requested_at ?? null,
    verificationReviewedAt: row.verification_reviewed_at ?? null,
    referralEnabled: row.referral_enabled === true,
    referralRewardTickets: Math.max(1, Number(row.referral_reward_tickets) || 1),
  }
}

/**
 * Fetches active raffles for an organization (server-side).
 */
export async function fetchRaffles(options?: {
  page?: number
  limit?: number
  orgId: string
}): Promise<{
  raffles: Raffle[]
  total: number
}> {
  const page = options?.page || 1
  const limit = options?.limit || 50
  const from = (page - 1) * limit
  const to = from + limit - 1
  const orgId = options?.orgId

  try {
    if (!orgId || !hasSupabaseConfig()) {
      return { raffles: [], total: 0 }
    }
    const supabase = createAdminClient()
    const { data, error, count } = await supabase
      .from('raffles')
      .select('*', { count: 'exact' })
      .eq('org_id', orgId)
      .eq('status', 'active')
      .order('featured', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, to)

    if (error) throw error

    const rows = (data || []) as DbRaffle[]
    const ids = rows.map((r) => r.id)
    const [counts, bundles, plan] = await Promise.all([
      getTicketCounts(ids),
      listRaffleBundles(supabase, ids),
      fetchOrgBilling(supabase, orgId).then((row) => row.plan),
    ])
    const blessedNumbers = await Promise.all(
      ids.map((id) => listPublicBlessedNumbers(supabase, id, plan))
    )
    const raffles = rows.map((row, index) => ({
      ...mapRaffle(row, counts[row.id]),
      bundles: bundles[row.id] || [],
      blessedNumbers: blessedNumbers[index] || [],
    }))

    return {
      raffles,
      total: count ?? raffles.length,
    }
  } catch (error) {
    console.error('Error fetching raffles:', error)
    return { raffles: [], total: 0 }
  }
}

export async function fetchFirstRaffle(orgId: string): Promise<Raffle | null> {
  const { raffles } = await fetchRaffles({ page: 1, limit: 1, orgId })
  return raffles[0] || null
}

export async function fetchRaffleById(id: string, orgId: string): Promise<Raffle | null> {
  if (!hasSupabaseConfig() || !orgId) return null
  const supabase = createAdminClient()
  const { data, error } = await supabase
    .from('raffles')
    .select('*')
    .eq('id', id)
    .eq('org_id', orgId)
    .maybeSingle()

  if (error) throw error
  if (!data) return null

  const [counts, bundles, orgRow] = await Promise.all([
    getTicketCounts([id]),
    listRaffleBundles(supabase, [id]),
    fetchOrgBilling(supabase, orgId),
  ])
  const blessedNumbers = await listPublicBlessedNumbers(supabase, id, orgRow.plan)
  return {
    ...mapRaffle(data as DbRaffle, counts[id]),
    bundles: bundles[id] || [],
    blessedNumbers,
    salesOpen: raffleCanAcceptPurchases(orgRow, data as DbRaffle),
  }
}

async function fetchOrgBilling(
  admin: AdminClient,
  orgId: string
): Promise<{
  plan: OrgPlan
  billing_legacy?: boolean | null
  plan_override?: string | null
  stripe_subscription_status?: string | null
}> {
  const { data, error } = await admin
    .from('organizations')
    .select('plan, plan_override, billing_legacy, stripe_subscription_status')
    .eq('id', orgId)
    .maybeSingle()

  if (error) {
    const fallback = await admin
      .from('organizations')
      .select('plan, plan_override, stripe_subscription_status')
      .eq('id', orgId)
      .maybeSingle()
    if (fallback.error) {
      console.error('Error fetching org plan:', error.message)
      return { plan: 'free', billing_legacy: true }
    }
    return {
      plan: effectiveOrgPlan(fallback.data || {}),
      billing_legacy: true,
      plan_override: fallback.data?.plan_override ?? null,
      stripe_subscription_status: fallback.data?.stripe_subscription_status ?? null,
    }
  }
  return {
    plan: effectiveOrgPlan(data || {}),
    billing_legacy: data?.billing_legacy ?? false,
    plan_override: data?.plan_override ?? null,
    stripe_subscription_status: data?.stripe_subscription_status ?? null,
  }
}
