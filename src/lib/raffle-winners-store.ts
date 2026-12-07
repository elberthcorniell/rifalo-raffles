import { createAdminClient } from '@/lib/supabase/admin'
import {
  mapWinnerDbError,
  mapWinnerRow,
  ticketRecordFromRow,
  winnerConflict,
  type PaidTicketRecord,
  type PickMethod,
  type RaffleWinner,
} from '@/lib/raffle-winners'

type AdminClient = ReturnType<typeof createAdminClient>

const TICKET_COLUMNS = `
  id,
  raffle_id,
  number,
  display_number,
  status,
  purchase_id
`

const PURCHASE_EMBED = `
  purchases (
    id,
    raffle_id,
    status,
    kind,
    customers ( name, whatsapp, email )
  )
`

const TICKET_SELECT = `${TICKET_COLUMNS}, ${PURCHASE_EMBED}`
const PAID_TICKET_SELECT = `${TICKET_COLUMNS}, purchases!inner (
    id,
    raffle_id,
    status,
    kind,
    customers ( name, whatsapp, email )
  )`

const WINNER_SELECT =
  'id, ticket_id, place, ticket_number, display_number, buyer_name, buyer_contact, prize, delivered, delivered_at, note, pick_method, picked_at, created_at'

export type OrgRaffle = { id: string; title: string; status: string }

export async function findOrgRaffle(
  admin: AdminClient,
  raffleId: string,
  orgId: string
): Promise<OrgRaffle | null> {
  const { data, error } = await admin
    .from('raffles')
    .select('id, title, status')
    .eq('id', raffleId)
    .eq('org_id', orgId)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) return null
  return { id: data.id, title: data.title, status: data.status }
}

export async function listRaffleWinners(
  admin: AdminClient,
  raffleId: string,
  orgId: string
): Promise<RaffleWinner[]> {
  const { data, error } = await admin
    .from('raffle_winners')
    .select(WINNER_SELECT)
    .eq('raffle_id', raffleId)
    .eq('org_id', orgId)
    .order('place', { ascending: true })

  if (error) throw new Error(error.message)
  return (data || []).map((row) => mapWinnerRow(row))
}

export async function loadTicketByNumber(
  admin: AdminClient,
  raffleId: string,
  number: number
): Promise<PaidTicketRecord | null> {
  const { data, error } = await admin
    .from('tickets')
    .select(TICKET_SELECT)
    .eq('raffle_id', raffleId)
    .eq('number', number)
    .maybeSingle()

  if (error) throw new Error(error.message)
  if (!data) return null
  return ticketRecordFromRow(data)
}

/** Sold tickets joined to a confirmed paid purchase. Pages past the API row cap. */
export async function listPaidTicketCandidates(
  admin: AdminClient,
  raffleId: string
): Promise<PaidTicketRecord[]> {
  const pageSize = 1000
  const records: PaidTicketRecord[] = []

  for (let from = 0; from < 200000; from += pageSize) {
    const { data, error } = await admin
      .from('tickets')
      .select(PAID_TICKET_SELECT)
      .eq('raffle_id', raffleId)
      .eq('status', 'sold')
      .eq('purchases.status', 'confirmed')
      .eq('purchases.kind', 'paid')
      .eq('purchases.raffle_id', raffleId)
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1)

    if (error) throw new Error(error.message)
    const page = data || []
    for (const row of page) records.push(ticketRecordFromRow(row))
    if (page.length < pageSize) return records
    if (from + pageSize >= 200000) {
      throw new Error('Hay demasiados boletos pagados para sortear.')
    }
  }

  return records
}

export async function insertRaffleWinner(
  admin: AdminClient,
  input: {
    orgId: string
    raffleId: string
    place: number
    prize: string
    note: string | null
    method: PickMethod
    ticket: PaidTicketRecord
  }
): Promise<{ winner: RaffleWinner } | { error: string; conflict: 'place' | 'ticket' | null }> {
  const { data, error } = await admin
    .from('raffle_winners')
    .insert({
      org_id: input.orgId,
      raffle_id: input.raffleId,
      place: input.place,
      ticket_id: input.ticket.ticketId,
      ticket_number: input.ticket.number,
      display_number: input.ticket.displayNumber,
      purchase_id: input.ticket.purchaseId,
      buyer_name: input.ticket.buyerName,
      buyer_contact: input.ticket.buyerContact,
      prize: input.prize,
      note: input.note,
      pick_method: input.method,
      delivered: false,
      delivered_at: null,
    })
    .select(WINNER_SELECT)
    .single()

  if (error) {
    return { error: mapWinnerDbError(error), conflict: winnerConflict(error) }
  }
  return { winner: mapWinnerRow(data) }
}

export async function updateRaffleWinner(
  admin: AdminClient,
  input: {
    orgId: string
    raffleId: string
    winnerId: string
    prize?: string
    note?: string | null
    delivered?: boolean
  }
): Promise<RaffleWinner | null> {
  const patch: Record<string, unknown> = {}
  if (input.prize !== undefined) patch.prize = input.prize
  if (input.note !== undefined) patch.note = input.note
  if (input.delivered === true) {
    patch.delivered = true
    patch.delivered_at = new Date().toISOString()
  } else if (input.delivered === false) {
    patch.delivered = false
    patch.delivered_at = null
  }

  const { data, error } = await admin
    .from('raffle_winners')
    .update(patch)
    .eq('id', input.winnerId)
    .eq('raffle_id', input.raffleId)
    .eq('org_id', input.orgId)
    .select(WINNER_SELECT)
    .maybeSingle()

  if (error) {
    if (error.code === 'PGRST116') return null
    throw new Error(mapWinnerDbError(error))
  }
  if (!data) return null
  return mapWinnerRow(data)
}

export async function deleteRaffleWinner(
  admin: AdminClient,
  orgId: string,
  raffleId: string,
  winnerId: string
): Promise<boolean> {
  const { data, error } = await admin
    .from('raffle_winners')
    .delete()
    .eq('id', winnerId)
    .eq('raffle_id', raffleId)
    .eq('org_id', orgId)
    .select('id')

  if (error) throw new Error(error.message)
  return Boolean(data && data.length > 0)
}
