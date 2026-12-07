import { createAdminClient, hasSupabaseConfig } from '@/lib/supabase/admin'
import { firstRelation } from '@/lib/raffle-winners'

export type PublishedWinner = {
  id: string
  raffleId: string
  name: string
  raffleTitle: string
  ticketLabel: string | null
  announcedAt: string | null
  place: number
  prize: string
}

type PublishedWinnerSource = {
  id: string
  raffleId: string
  buyerName: string
  displayNumber: string | null
  pickedAt: string | null
  place: number
  prize: string
  raffleTitle: string
  raffleStatus: string
}

/**
 * A recorded winner is public when the raffle is active or ended.
 * Buyer contact is never part of this shape.
 */
export function publishedWinnerFromRow(row: PublishedWinnerSource): PublishedWinner | null {
  if (row.raffleStatus !== 'active' && row.raffleStatus !== 'ended') return null
  if (!row.id || !row.raffleId || !row.buyerName) return null
  return {
    id: row.id,
    raffleId: row.raffleId,
    name: row.buyerName,
    raffleTitle: row.raffleTitle,
    ticketLabel: row.displayNumber,
    announcedAt: row.pickedAt,
    place: row.place,
    prize: row.prize,
  }
}

/**
 * Published draw results for one organizer.
 * Buyer contact stays in the admin. Purchasers who did not win are not listed.
 */
export async function listPublishedWinners(orgId: string): Promise<PublishedWinner[]> {
  if (!orgId || !hasSupabaseConfig()) return []
  try {
    const admin = createAdminClient()
    const { data, error } = await admin
      .from('raffle_winners')
      .select('id, raffle_id, buyer_name, display_number, picked_at, place, prize, raffles!inner(title, status)')
      .eq('org_id', orgId)
      .order('picked_at', { ascending: false })
      .limit(200)

    if (error || !data) return []

    const winners = data.flatMap((row) => {
      const raffle = firstRelation(row.raffles as { title?: string; status?: string } | { title?: string; status?: string }[] | null)
      const winner = publishedWinnerFromRow({
        id: row.id,
        raffleId: row.raffle_id,
        buyerName: row.buyer_name,
        displayNumber: row.display_number,
        pickedAt: row.picked_at,
        place: row.place,
        prize: row.prize,
        raffleTitle: raffle?.title || '',
        raffleStatus: raffle?.status || '',
      })
      return winner ? [winner] : []
    })
    return orderPublishedWinners(winners)
  } catch {
    return []
  }
}

function drawTime(iso: string | null): number {
  if (!iso) return 0
  const time = Date.parse(iso)
  return Number.isNaN(time) ? 0 : time
}

/** Newest raffle draw first. Within a raffle, 1º comes before 2º. Same titles stay apart. */
export function orderPublishedWinners(winners: PublishedWinner[]): PublishedWinner[] {
  const latest = new Map<string, number>()
  for (const winner of winners) {
    const stamp = drawTime(winner.announcedAt)
    if (stamp > (latest.get(winner.raffleId) ?? 0)) latest.set(winner.raffleId, stamp)
  }
  return winners.slice().sort((a, b) => {
    const byDate = (latest.get(b.raffleId) ?? 0) - (latest.get(a.raffleId) ?? 0)
    if (byDate !== 0) return byDate
    if (a.raffleId !== b.raffleId) return a.raffleId < b.raffleId ? -1 : 1
    return a.place - b.place
  })
}

export function formatWinnerDate(iso: string | null | undefined): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString('es-DO', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'America/Santo_Domingo',
  })
}
