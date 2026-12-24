import { after } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  MAX_RAFFLE_TICKETS,
  TICKET_RANGE_BATCH_SIZE,
  type TicketGenerationRow,
} from '@/lib/ticket-generation-status'

export {
  MAX_RAFFLE_TICKETS,
  TICKET_RANGE_BATCH_SIZE,
  ticketGenerationMessage,
  ticketGenerationProgress,
  ticketsAreReady,
  ticketsBuyerCopy,
} from '@/lib/ticket-generation-status'

export const TICKET_GEN_MAX_ATTEMPTS = 3
export const TICKET_GEN_STALE_MS = 45_000

type AdminClient = ReturnType<typeof createAdminClient>

function rangeError(start: number, end: number): string | null {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    return `Invalid range: start=${start} end=${end}`
  }
  if (end - start + 1 > MAX_RAFFLE_TICKETS) {
    return 'Range too large (max 100000 tickets)'
  }
  return null
}

export async function enqueueTicketGeneration(
  admin: AdminClient,
  raffleId: string,
  start: number,
  end: number
): Promise<{ error: { message: string } | null }> {
  const invalid = rangeError(start, end)
  if (invalid) return { error: { message: invalid } }

  const { data: raffle, error: readError } = await admin
    .from('raffles')
    .select('id, tickets_status')
    .eq('id', raffleId)
    .maybeSingle()

  if (readError) return { error: { message: readError.message } }
  if (!raffle) return { error: { message: 'Raffle not found' } }
  if (raffle.tickets_status === 'generating') {
    return { error: { message: 'Los boletos de esta rifa todavía se están creando' } }
  }

  const { count } = await admin
    .from('tickets')
    .select('id', { count: 'exact', head: true })
    .eq('raffle_id', raffleId)
    .gte('number', start)
    .lte('number', end)

  if ((count ?? 0) > 0) {
    return { error: { message: 'Ticket numbers overlap an existing range for this raffle' } }
  }

  const { error } = await admin
    .from('raffles')
    .update({
      tickets_status: 'generating',
      tickets_target: end - start + 1,
      tickets_generated: 0,
      tickets_gen_start: start,
      tickets_gen_end: end,
      tickets_gen_next: start,
      tickets_gen_attempts: 0,
      tickets_gen_error: null,
      tickets_gen_heartbeat_at: new Date().toISOString(),
    })
    .eq('id', raffleId)

  if (error) return { error: { message: error.message } }
  return { error: null }
}

export function kickTicketGeneration(raffleId: string) {
  const run = () =>
    runTicketGeneration(raffleId).catch((error) => {
      console.error(
        'Ticket generation failed:',
        raffleId,
        error instanceof Error ? error.message : 'unknown'
      )
    })

  try {
    after(run)
  } catch {
    void run()
  }
}

export async function resumeTicketGenerationIfStale(
  admin: AdminClient,
  raffleId: string,
  row?: TicketGenerationRow | null
) {
  const current =
    row ??
    (
      await admin
        .from('raffles')
        .select(
          'tickets_status, tickets_gen_heartbeat_at, tickets_gen_next, tickets_gen_end'
        )
        .eq('id', raffleId)
        .maybeSingle()
    ).data

  if (!current || current.tickets_status !== 'generating') return

  const heartbeat = current.tickets_gen_heartbeat_at
    ? Date.parse(current.tickets_gen_heartbeat_at)
    : 0
  if (heartbeat && Date.now() - heartbeat < TICKET_GEN_STALE_MS) return

  kickTicketGeneration(raffleId)
}

export async function resumeStuckTicketGenerations(admin: AdminClient) {
  const staleBefore = new Date(Date.now() - TICKET_GEN_STALE_MS).toISOString()
  const { data } = await admin
    .from('raffles')
    .select('id')
    .eq('tickets_status', 'generating')
    .or(`tickets_gen_heartbeat_at.is.null,tickets_gen_heartbeat_at.lt.${staleBefore}`)
    .limit(5)

  for (const row of data || []) {
    await runTicketGeneration(row.id)
  }
}

export async function retryTicketGeneration(
  admin: AdminClient,
  raffleId: string
): Promise<{ error: { message: string } | null }> {
  const { data: raffle, error } = await admin
    .from('raffles')
    .select(
      'id, tickets_status, tickets_gen_start, tickets_gen_end, tickets_gen_next'
    )
    .eq('id', raffleId)
    .maybeSingle()

  if (error) return { error: { message: error.message } }
  if (!raffle) return { error: { message: 'Raffle not found' } }
  if (raffle.tickets_status !== 'failed' && raffle.tickets_status !== 'generating') {
    return { error: { message: 'Esta rifa no tiene una generación pendiente' } }
  }
  if (raffle.tickets_gen_start == null || raffle.tickets_gen_end == null) {
    return { error: { message: 'No hay un rango pendiente para reintentar' } }
  }

  const { error: updateError } = await admin
    .from('raffles')
    .update({
      tickets_status: 'generating',
      tickets_gen_attempts: 0,
      tickets_gen_error: null,
      tickets_gen_heartbeat_at: new Date().toISOString(),
    })
    .eq('id', raffleId)

  if (updateError) return { error: { message: updateError.message } }
  kickTicketGeneration(raffleId)
  return { error: null }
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
      .eq('raffle_id', raffleId)
      .gte('number', next.start_number)
      .lte('number', next.end_number)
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

export async function runTicketGeneration(raffleId: string) {
  const admin = createAdminClient()
  const { data: raffle, error } = await admin
    .from('raffles')
    .select(
      'id, tickets_status, tickets_gen_start, tickets_gen_end, tickets_gen_next, tickets_gen_attempts, tickets_generated, tickets_target'
    )
    .eq('id', raffleId)
    .maybeSingle()

  if (error || !raffle) return
  if (raffle.tickets_status !== 'generating') return
  if (raffle.tickets_gen_start == null || raffle.tickets_gen_end == null) return

  const end = raffle.tickets_gen_end
  let next = raffle.tickets_gen_next ?? raffle.tickets_gen_start
  let generated = Math.max(0, Number(raffle.tickets_generated) || 0)

  while (next <= end) {
    const batchEnd = Math.min(end, next + TICKET_RANGE_BATCH_SIZE - 1)
    let lastError: string | null = null

    for (let attempt = 1; attempt <= TICKET_GEN_MAX_ATTEMPTS; attempt++) {
      const { error: batchError } = await admin.rpc('generate_ticket_batch', {
        p_raffle_id: raffleId,
        p_start: next,
        p_end: batchEnd,
      })
      if (!batchError) {
        lastError = null
        break
      }
      lastError = batchError.message
      await admin
        .from('raffles')
        .update({
          tickets_gen_attempts: attempt,
          tickets_gen_heartbeat_at: new Date().toISOString(),
        })
        .eq('id', raffleId)
    }

    if (lastError) {
      await admin
        .from('raffles')
        .update({
          tickets_status: 'failed',
          tickets_gen_error: lastError,
          tickets_gen_next: next,
          tickets_generated: generated,
          tickets_gen_heartbeat_at: new Date().toISOString(),
        })
        .eq('id', raffleId)
      return
    }

    generated += batchEnd - next + 1
    next = batchEnd + 1
    await admin
      .from('raffles')
      .update({
        tickets_gen_next: next,
        tickets_generated: generated,
        tickets_gen_attempts: 0,
        tickets_gen_heartbeat_at: new Date().toISOString(),
      })
      .eq('id', raffleId)
  }

  try {
    await mergeAdjacentRanges(admin, raffleId)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'No se pudieron unir los rangos'
    await admin
      .from('raffles')
      .update({
        tickets_status: 'failed',
        tickets_gen_error: message,
        tickets_gen_heartbeat_at: new Date().toISOString(),
      })
      .eq('id', raffleId)
    return
  }

  await admin
    .from('raffles')
    .update({
      tickets_status: 'ready',
      tickets_generated: generated,
      tickets_gen_next: end + 1,
      tickets_gen_error: null,
      tickets_gen_heartbeat_at: new Date().toISOString(),
    })
    .eq('id', raffleId)
}
