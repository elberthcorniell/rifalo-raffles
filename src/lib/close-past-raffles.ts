import type { SupabaseClient } from '@supabase/supabase-js'
import type { RaffleStatus } from '@/types/raffle'

/** Public sales stop. Winner picks and purchase review do not require `active`. */
const CLOSED_STATUS: RaffleStatus = 'ended'

export type RaffleDrawCandidate = {
  id: string
  status: string
  end_date: string | null
}

export type ClosePastRafflesResult = {
  ok: true
  closed: number
}

/**
 * Active raffle whose draw date (`end_date`) is strictly before now.
 * Draft, ended, and cancelled raffles stay as they are. No date is not a past draw.
 */
export function isPastDrawRaffle(
  raffle: Pick<RaffleDrawCandidate, 'status' | 'end_date'>,
  now: Date,
): boolean {
  if (raffle.status !== 'active') return false
  if (!raffle.end_date) return false
  const end = Date.parse(raffle.end_date)
  if (!Number.isFinite(end)) return false
  return end < now.getTime()
}

/**
 * Sets `ended` on active raffles whose draw date has passed.
 * The query uses the same rule as `isPastDrawRaffle`.
 */
export async function closePastDrawRaffles(
  admin: SupabaseClient,
  now = new Date(),
): Promise<ClosePastRafflesResult> {
  const cutoff = now.toISOString()
  const { data, error } = await admin
    .from('raffles')
    .select('id, status, end_date')
    .eq('status', 'active')
    .lt('end_date', cutoff)

  if (error) throw error

  const ids = ((data ?? []) as RaffleDrawCandidate[])
    .filter((raffle) => isPastDrawRaffle(raffle, now))
    .map((raffle) => raffle.id)
  if (ids.length === 0) return { ok: true, closed: 0 }

  const { data: updated, error: updateError } = await admin
    .from('raffles')
    .update({ status: CLOSED_STATUS })
    .in('id', ids)
    .eq('status', 'active')
    .select('id')

  if (updateError) throw updateError
  return { ok: true, closed: updated?.length ?? 0 }
}
