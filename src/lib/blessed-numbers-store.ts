import type { OrgPlan } from '@/lib/billing'
import { isPaidOrgPlan } from '@/lib/billing'
import {
  decorateBlessedNumberRows,
  parseBlessedNumberInputs,
  toPublicBlessedNumbers,
  type BlessedNumberRecord,
  type BlessedNumberRow,
  type TicketSpan,
} from '@/lib/blessed-numbers'
import { createAdminClient } from '@/lib/supabase/admin'
import type { BlessedNumber } from '@/types/raffle'

type AdminClient = ReturnType<typeof createAdminClient>

export async function listBlessedNumberRows(
  admin: AdminClient,
  raffleId: string
): Promise<BlessedNumberRow[]> {
  const { data, error } = await admin
    .from('blessed_numbers')
    .select('id, number, prize_kind, prize_amount, prize_text, sort_order')
    .eq('raffle_id', raffleId)
    .order('sort_order', { ascending: true })
    .order('number', { ascending: true })

  if (error) throw new Error(error.message)
  return (data || []) as BlessedNumberRow[]
}

export async function listBlessedNumberRowsForRaffles(
  admin: AdminClient,
  raffleIds: string[]
): Promise<Map<string, BlessedNumberRow[]>> {
  const ids = [...new Set(raffleIds.filter(Boolean))]
  const byRaffle = new Map<string, BlessedNumberRow[]>()
  if (ids.length === 0) return byRaffle

  const { data, error } = await admin
    .from('blessed_numbers')
    .select('id, raffle_id, number, prize_kind, prize_amount, prize_text')
    .in('raffle_id', ids)
    .limit(5000)

  if (error) throw new Error(error.message)

  for (const row of (data || []) as (BlessedNumberRow & { raffle_id: string })[]) {
    const list = byRaffle.get(row.raffle_id) || []
    list.push(row)
    byRaffle.set(row.raffle_id, list)
  }
  return byRaffle
}

async function loadDecoration(
  admin: AdminClient,
  raffleId: string,
  rows: BlessedNumberRow[]
) {
  if (rows.length === 0) return []

  const wanted = rows.map((row) => Number(row.number))
  const [rangesResult, ticketsResult] = await Promise.all([
    admin.from('ticket_ranges').select('start_number, end_number').eq('raffle_id', raffleId),
    admin
      .from('tickets')
      .select('number, status, display_number')
      .eq('raffle_id', raffleId)
      .in('number', wanted),
  ])

  if (rangesResult.error) throw new Error(rangesResult.error.message)
  if (ticketsResult.error) throw new Error(ticketsResult.error.message)

  const spans: TicketSpan[] = (rangesResult.data || []).map((range) => ({
    start: Number(range.start_number),
    end: Number(range.end_number),
  }))
  const tickets = (ticketsResult.data || []).map((ticket) => ({
    number: Number(ticket.number),
    status: String(ticket.status),
    displayNumber: String(ticket.display_number),
  }))

  return decorateBlessedNumberRows(rows, spans, tickets)
}

export async function loadDecoratedBlessedNumbers(admin: AdminClient, raffleId: string) {
  const rows = await listBlessedNumberRows(admin, raffleId)
  return loadDecoration(admin, raffleId, rows)
}

/** Public page payload. Empty on the free plan. Buyer columns are never selected. */
export async function listPublicBlessedNumbers(
  admin: AdminClient,
  raffleId: string,
  plan: OrgPlan
): Promise<BlessedNumber[]> {
  if (!isPaidOrgPlan(plan)) return []
  try {
    const rows = await listBlessedNumberRows(admin, raffleId)
    if (rows.length === 0) return []
    return toPublicBlessedNumbers(plan, await loadDecoration(admin, raffleId, rows))
  } catch (error) {
    console.error(
      'Error fetching blessed numbers:',
      error instanceof Error ? error.message : error
    )
    return []
  }
}

/** One RPC. Postgres deletes and inserts in the same transaction. */
export async function replaceBlessedNumbers(
  admin: AdminClient,
  raffleId: string,
  orgId: string,
  records: BlessedNumberRecord[]
) {
  const { data: ranges, error: rangesError } = await admin
    .from('ticket_ranges')
    .select('start_number, end_number')
    .eq('raffle_id', raffleId)

  if (rangesError) throw new Error(rangesError.message)

  const spans: TicketSpan[] = (ranges || []).map((range) => ({
    start: Number(range.start_number),
    end: Number(range.end_number),
  }))
  const parsed = parseBlessedNumberInputs(records, spans)
  if ('error' in parsed) throw new Error(parsed.error)

  const { error } = await admin.rpc('replace_blessed_numbers', {
    p_raffle_id: raffleId,
    p_org_id: orgId,
    p_numbers: parsed.numbers.map((number) => ({
      number: number.number,
      prize_kind: number.prizeKind,
      prize_amount: number.prizeKind === 'amount' ? number.prizeAmount : null,
      prize_text: number.prizeKind === 'text' ? number.prizeText : null,
    })),
  })

  if (error) throw new Error(error.message)
}
