import { NextResponse } from 'next/server'
import { deleteRaffleWinner, findOrgRaffle, updateRaffleWinner } from '@/lib/raffle-winners-store'
import { parseWinnerPatch } from '@/lib/raffle-winners'
import { requireOrgAdmin } from '@/lib/supabase/require-admin'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; winnerId: string }> }
) {
  const auth = await requireOrgAdmin()
  if ('error' in auth) return auth.error

  const { id, winnerId } = await params
  if (!UUID_RE.test(id) || !UUID_RE.test(winnerId)) {
    return NextResponse.json({ success: false, error: 'ID inválido' }, { status: 400 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ success: false, error: 'No pudimos leer la solicitud.' }, { status: 400 })
  }

  const parsed = parseWinnerPatch(body)
  if ('error' in parsed) {
    return NextResponse.json({ success: false, error: parsed.error }, { status: 400 })
  }

  const { admin, org } = auth
  try {
    const raffle = await findOrgRaffle(admin, id, org.id)
    if (!raffle) {
      return NextResponse.json({ success: false, error: 'Rifa no encontrada' }, { status: 404 })
    }
    const winner = await updateRaffleWinner(admin, {
      orgId: org.id,
      raffleId: id,
      winnerId,
      ...parsed.updates,
    })
    if (!winner) {
      return NextResponse.json({ success: false, error: 'Ganador no encontrado' }, { status: 404 })
    }
    return NextResponse.json({ success: true, data: winner })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'No se pudo guardar el ganador.'
    return NextResponse.json({ success: false, error: message }, { status: 400 })
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; winnerId: string }> }
) {
  const auth = await requireOrgAdmin()
  if ('error' in auth) return auth.error

  const { id, winnerId } = await params
  if (!UUID_RE.test(id) || !UUID_RE.test(winnerId)) {
    return NextResponse.json({ success: false, error: 'ID inválido' }, { status: 400 })
  }

  const { admin, org } = auth
  try {
    const raffle = await findOrgRaffle(admin, id, org.id)
    if (!raffle) {
      return NextResponse.json({ success: false, error: 'Rifa no encontrada' }, { status: 404 })
    }
    const removed = await deleteRaffleWinner(admin, org.id, id, winnerId)
    if (!removed) {
      return NextResponse.json({ success: false, error: 'Ganador no encontrado' }, { status: 404 })
    }
    return NextResponse.json({ success: true })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'No se pudo quitar el ganador.'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
