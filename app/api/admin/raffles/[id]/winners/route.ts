import { NextResponse } from 'next/server'
import {
  findOrgRaffle,
  insertRaffleWinner,
  listPaidTicketCandidates,
  listRaffleWinners,
  loadTicketByNumber,
} from '@/lib/raffle-winners-store'
import {
  drawFromPaidTickets,
  manualWinnerTicket,
  nextWinnerPlace,
  parseWinnerCreate,
  secureRandomIndex,
  type PaidTicketRecord,
} from '@/lib/raffle-winners'
import { requireOrgAdmin } from '@/lib/supabase/require-admin'
import type { createAdminClient } from '@/lib/supabase/admin'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

const DRAW_ATTEMPTS = 5

type AdminClient = ReturnType<typeof createAdminClient>

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireOrgAdmin()
  if ('error' in auth) return auth.error

  const { id } = await params
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ success: false, error: 'ID inválido' }, { status: 400 })
  }

  const { admin, org } = auth
  try {
    const [raffle, winners] = await Promise.all([
      findOrgRaffle(admin, id, org.id),
      listRaffleWinners(admin, id, org.id),
    ])
    if (!raffle) {
      return NextResponse.json({ success: false, error: 'Rifa no encontrada' }, { status: 404 })
    }
    return NextResponse.json({
      success: true,
      data: {
        raffleTitle: raffle.title,
        raffleStatus: raffle.status,
        winners,
        nextPlace: nextWinnerPlace(winners.map((winner) => winner.place)),
      },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'No se pudieron cargar los ganadores'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireOrgAdmin()
  if ('error' in auth) return auth.error

  const { id } = await params
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ success: false, error: 'ID inválido' }, { status: 400 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ success: false, error: 'No pudimos leer la solicitud.' }, { status: 400 })
  }

  const parsed = parseWinnerCreate(body)
  if ('error' in parsed) {
    return NextResponse.json({ success: false, error: parsed.error }, { status: 400 })
  }

  const { admin, org } = auth
  try {
    const [raffle, existing] = await Promise.all([
      findOrgRaffle(admin, id, org.id),
      listRaffleWinners(admin, id, org.id),
    ])
    if (!raffle) {
      return NextResponse.json({ success: false, error: 'Rifa no encontrada' }, { status: 404 })
    }

    if (existing.some((winner) => winner.place === parsed.place)) {
      return NextResponse.json(
        { success: false, error: 'Ese lugar ya tiene un ganador.' },
        { status: 409 }
      )
    }

    const wonTicketIds = new Set(existing.map((winner) => winner.ticketId))
    const paidTickets: { current: PaidTicketRecord[] | null } = { current: null }
    let chosen = await chooseTicket(
      admin,
      id,
      parsed.method,
      parsed.ticketNumber,
      wonTicketIds,
      paidTickets
    )
    if ('error' in chosen) {
      return NextResponse.json({ success: false, error: chosen.error }, { status: 400 })
    }

    for (let attempt = 0; attempt < DRAW_ATTEMPTS; attempt++) {
      const inserted = await insertRaffleWinner(admin, {
        orgId: org.id,
        raffleId: id,
        place: parsed.place,
        prize: parsed.prize,
        note: parsed.note,
        method: parsed.method,
        ticket: chosen.ticket,
      })
      if ('winner' in inserted) {
        return NextResponse.json({ success: true, data: inserted.winner })
      }
      if (parsed.method === 'random' && inserted.conflict === 'ticket' && attempt < DRAW_ATTEMPTS - 1) {
        wonTicketIds.add(chosen.ticket.ticketId)
        const again = await chooseTicket(admin, id, 'random', null, wonTicketIds, paidTickets)
        if ('error' in again) {
          return NextResponse.json({ success: false, error: again.error }, { status: 400 })
        }
        chosen = again
        continue
      }
      return NextResponse.json(
        { success: false, error: inserted.error },
        { status: inserted.conflict ? 409 : 400 }
      )
    }

    return NextResponse.json(
      { success: false, error: 'No se pudo sortear un boleto. Inténtalo de nuevo.' },
      { status: 409 }
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : 'No se pudo guardar el ganador.'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

async function chooseTicket(
  admin: AdminClient,
  raffleId: string,
  method: 'random' | 'manual',
  ticketNumber: number | null,
  wonTicketIds: Set<string>,
  paidTickets: { current: PaidTicketRecord[] | null }
): Promise<{ ticket: PaidTicketRecord } | { error: string }> {
  if (method === 'manual') {
    const loaded = ticketNumber == null ? null : await loadTicketByNumber(admin, raffleId, ticketNumber)
    return manualWinnerTicket(loaded, raffleId, wonTicketIds)
  }

  if (!paidTickets.current) {
    paidTickets.current = await listPaidTicketCandidates(admin, raffleId)
  }
  return drawFromPaidTickets(paidTickets.current, raffleId, wonTicketIds, secureRandomIndex)
}
