import { randomInt } from 'node:crypto'

export const MAX_WINNER_PLACE = 100
export const MAX_WINNER_PRIZE = 200
export const MAX_WINNER_NOTE = 500

export const NO_PAID_TICKETS_ERROR = 'No hay boletos pagados disponibles para sortear.'

export type PickMethod = 'random' | 'manual'

export type PaidTicketRecord = {
  ticketId: string
  raffleId: string
  number: number
  displayNumber: string
  status: string
  purchaseId: string | null
  purchaseRaffleId: string | null
  purchaseStatus: string | null
  purchaseKind: string | null
  buyerName: string
  buyerContact: string
}

export type TicketEligibilityInput = {
  raffleId: string
  ticketRaffleId: string | null
  ticketStatus: string | null
  purchaseId: string | null
  purchaseRaffleId: string | null
  purchaseStatus: string | null
  purchaseKind: string | null
  alreadyWon: boolean
}

type Relation<T> = T | T[] | null | undefined

export type RaffleWinner = {
  id: string
  ticketId: string
  place: number
  ticketNumber: number
  displayNumber: string
  buyerName: string
  buyerContact: string
  prize: string
  delivered: boolean
  deliveredAt: string | null
  note: string | null
  pickMethod: PickMethod
  pickedAt: string
  createdAt: string
}

export function firstRelation<T>(value: Relation<T>): T | null {
  if (value == null) return null
  return Array.isArray(value) ? value[0] ?? null : value
}

export function buyerNameFromCustomer(customer: { name?: string | null } | null | undefined): string {
  const name = customer?.name?.trim() || ''
  return name || 'Sin nombre'
}

export function buyerContactFromCustomer(
  customer: { whatsapp?: string | null; email?: string | null } | null | undefined
): string {
  const phone = customer?.whatsapp?.trim() || ''
  if (phone) return phone
  return customer?.email?.trim() || ''
}

export function ticketRecordFromRow(row: {
  id: string
  raffle_id?: string | null
  number?: number | null
  display_number?: string | null
  status?: string | null
  purchase_id?: string | null
  purchases?: Relation<{
    id?: string | null
    raffle_id?: string | null
    status?: string | null
    kind?: string | null
    customers?: Relation<{ name?: string | null; whatsapp?: string | null; email?: string | null }>
  }>
}): PaidTicketRecord {
  const purchase = firstRelation(row.purchases)
  const customer = firstRelation(purchase?.customers)
  const purchaseId = row.purchase_id || purchase?.id || null
  const purchaseMismatch = Boolean(purchase?.id && row.purchase_id && purchase.id !== row.purchase_id)
  const number = Number(row.number)

  return {
    ticketId: row.id,
    raffleId: row.raffle_id || '',
    number: Number.isFinite(number) ? number : -1,
    displayNumber: row.display_number || (Number.isFinite(number) ? String(number) : ''),
    status: row.status || '',
    purchaseId: purchaseMismatch ? null : purchaseId,
    purchaseRaffleId: purchaseMismatch ? null : purchase?.raffle_id || null,
    purchaseStatus: purchaseMismatch ? null : purchase?.status || null,
    purchaseKind: purchaseMismatch ? null : purchase?.kind || null,
    buyerName: buyerNameFromCustomer(customer),
    buyerContact: buyerContactFromCustomer(customer),
  }
}

/**
 * A ticket can win only when it belongs to this raffle and its purchase was
 * paid: purchase kind `paid` and status `confirmed`, ticket status `sold`.
 * Pending, rejected, and referral rewards are not paid.
 */
export function paidTicketError(input: TicketEligibilityInput): string | null {
  if (!input.ticketRaffleId || input.ticketRaffleId !== input.raffleId) {
    return 'Ese boleto no pertenece a esta rifa.'
  }
  if (input.alreadyWon) {
    return 'Ese boleto ya ganó un lugar en esta rifa.'
  }
  if (!input.purchaseId) {
    return 'Ese boleto no fue comprado.'
  }
  if (input.purchaseRaffleId !== input.raffleId) {
    return 'Ese boleto no pertenece a una compra de esta rifa.'
  }
  if (input.purchaseStatus === 'rejected') {
    return 'Ese boleto no está pagado. La compra fue rechazada.'
  }
  if (input.purchaseKind === 'referral_reward') {
    return 'Ese boleto es un premio de referido, no una compra pagada.'
  }
  if (input.purchaseStatus === 'pending' || input.ticketStatus === 'reserved') {
    return 'Ese boleto todavía no está pagado. La compra sigue pendiente.'
  }
  if (
    input.ticketStatus !== 'sold' ||
    input.purchaseStatus !== 'confirmed' ||
    input.purchaseKind !== 'paid'
  ) {
    return 'Ese boleto no está pagado. Solo puedes elegir boletos de compras confirmadas.'
  }
  return null
}

export function eligibilityOf(
  ticket: PaidTicketRecord,
  raffleId: string,
  alreadyWon: boolean
): TicketEligibilityInput {
  return {
    raffleId,
    ticketRaffleId: ticket.raffleId,
    ticketStatus: ticket.status,
    purchaseId: ticket.purchaseId,
    purchaseRaffleId: ticket.purchaseRaffleId,
    purchaseStatus: ticket.purchaseStatus,
    purchaseKind: ticket.purchaseKind,
    alreadyWon,
  }
}

export function eligibleDrawPool(
  tickets: readonly PaidTicketRecord[],
  raffleId: string,
  wonTicketIds: ReadonlySet<string>
): PaidTicketRecord[] {
  return tickets.filter(
    (ticket) => paidTicketError(eligibilityOf(ticket, raffleId, wonTicketIds.has(ticket.ticketId))) === null
  )
}

export function pickRandomCandidate<T>(
  candidates: readonly T[],
  randomIndex: (length: number) => number
): T | null {
  if (candidates.length === 0) return null
  const index = randomIndex(candidates.length)
  if (!Number.isInteger(index) || index < 0 || index >= candidates.length) {
    throw new Error('Índice aleatorio inválido')
  }
  return candidates[index]
}

/** Uniform index from Node's CSPRNG. `randomInt(length)` is 0..length-1. */
export function secureRandomIndex(length: number): number {
  if (!Number.isInteger(length) || length <= 0) {
    throw new Error(NO_PAID_TICKETS_ERROR)
  }
  return randomInt(length)
}

export function drawFromPaidTickets(
  tickets: readonly PaidTicketRecord[],
  raffleId: string,
  wonTicketIds: ReadonlySet<string>,
  randomIndex: (length: number) => number
): { ticket: PaidTicketRecord } | { error: string } {
  const pool = eligibleDrawPool(tickets, raffleId, wonTicketIds)
  const ticket = pickRandomCandidate(pool, randomIndex)
  if (!ticket) return { error: NO_PAID_TICKETS_ERROR }
  const error = paidTicketError(eligibilityOf(ticket, raffleId, wonTicketIds.has(ticket.ticketId)))
  if (error) return { error }
  return { ticket }
}

export function manualWinnerTicket(
  ticket: PaidTicketRecord | null,
  raffleId: string,
  wonTicketIds: ReadonlySet<string>
): { ticket: PaidTicketRecord } | { error: string } {
  if (!ticket) return { error: 'Ese boleto no pertenece a esta rifa.' }
  const error = paidTicketError(eligibilityOf(ticket, raffleId, wonTicketIds.has(ticket.ticketId)))
  if (error) return { error }
  return { ticket }
}

export function nextWinnerPlace(places: readonly number[]): number {
  const next = places.reduce((max, place) => Math.max(max, place), 0) + 1
  return next
}

export function parseWinnerPlace(value: unknown): { place: number } | { error: string } {
  const raw = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : ''
  if (!/^\d+$/.test(raw)) return { error: 'El lugar debe ser un número del 1 al 100.' }
  const place = Number(raw)
  if (!Number.isInteger(place) || place < 1 || place > MAX_WINNER_PLACE) {
    return { error: 'El lugar debe ser un número del 1 al 100.' }
  }
  return { place }
}

export function parseWinnerPrize(value: unknown): { prize: string } | { error: string } {
  if (typeof value !== 'string') return { error: 'Escribe el premio de este lugar.' }
  const prize = value.trim()
  if (!prize) return { error: 'Escribe el premio de este lugar.' }
  if (prize.length > MAX_WINNER_PRIZE) return { error: 'El premio es muy largo.' }
  return { prize }
}

export function parseWinnerNote(value: unknown): { note: string | null } | { error: string } {
  if (value == null || value === '') return { note: null }
  if (typeof value !== 'string') return { error: 'La nota no es válida.' }
  const note = value.trim()
  if (!note) return { note: null }
  if (note.length > MAX_WINNER_NOTE) return { error: 'La nota es muy larga.' }
  return { note }
}

export function parseTicketNumberInput(value: unknown): { number: number } | { error: string } {
  const raw = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : ''
  if (!raw) return { error: 'Escribe el número del boleto.' }
  if (!/^\d+$/.test(raw)) return { error: 'El número del boleto no es válido.' }
  const number = Number(raw)
  if (!Number.isSafeInteger(number) || number > 2147483647) {
    return { error: 'El número del boleto no es válido.' }
  }
  return { number }
}

export function parseWinnerCreate(body: unknown):
  | { error: string }
  | {
      place: number
      prize: string
      note: string | null
      method: PickMethod
      ticketNumber: number | null
    } {
  if (!body || typeof body !== 'object') return { error: 'No pudimos leer la solicitud.' }
  const record = body as Record<string, unknown>
  const place = parseWinnerPlace(record.place)
  if ('error' in place) return place
  const prize = parseWinnerPrize(record.prize)
  if ('error' in prize) return prize
  const note = parseWinnerNote(record.note)
  if ('error' in note) return note
  if (record.method !== 'random' && record.method !== 'manual') {
    return { error: 'Elige si el sorteo es al azar o manual.' }
  }
  if (record.method === 'random') {
    return { place: place.place, prize: prize.prize, note: note.note, method: 'random', ticketNumber: null }
  }
  const ticketNumber = parseTicketNumberInput(record.ticketNumber)
  if ('error' in ticketNumber) return ticketNumber
  return {
    place: place.place,
    prize: prize.prize,
    note: note.note,
    method: 'manual',
    ticketNumber: ticketNumber.number,
  }
}

export function parseWinnerPatch(body: unknown):
  | { error: string }
  | { updates: { prize?: string; note?: string | null; delivered?: boolean } } {
  if (!body || typeof body !== 'object') return { error: 'No pudimos leer la solicitud.' }
  const record = body as Record<string, unknown>
  const updates: { prize?: string; note?: string | null; delivered?: boolean } = {}
  if ('prize' in record) {
    const prize = parseWinnerPrize(record.prize)
    if ('error' in prize) return prize
    updates.prize = prize.prize
  }
  if ('note' in record) {
    const note = parseWinnerNote(record.note)
    if ('error' in note) return note
    updates.note = note.note
  }
  if ('delivered' in record) {
    if (typeof record.delivered !== 'boolean') {
      return { error: 'Indica si el premio ya se entregó.' }
    }
    updates.delivered = record.delivered
  }
  if (updates.prize === undefined && updates.note === undefined && updates.delivered === undefined) {
    return { error: 'Nada que actualizar.' }
  }
  return { updates }
}

export function mapWinnerRow(row: {
  id: string
  ticket_id: string
  place: number
  ticket_number: number
  display_number: string
  buyer_name: string
  buyer_contact: string
  prize: string
  delivered: boolean
  delivered_at: string | null
  note: string | null
  pick_method: string
  picked_at: string
  created_at: string
}): RaffleWinner {
  return {
    id: row.id,
    ticketId: row.ticket_id,
    place: row.place,
    ticketNumber: row.ticket_number,
    displayNumber: row.display_number,
    buyerName: row.buyer_name,
    buyerContact: row.buyer_contact,
    prize: row.prize,
    delivered: row.delivered,
    deliveredAt: row.delivered_at,
    note: row.note,
    pickMethod: row.pick_method === 'random' ? 'random' : 'manual',
    pickedAt: row.picked_at,
    createdAt: row.created_at,
  }
}

const DB_MESSAGES = [
  'Ese boleto no pertenece a esta rifa.',
  'Ese boleto ya ganó un lugar en esta rifa.',
  'Ese boleto no fue comprado.',
  'Ese boleto no pertenece a una compra de esta rifa.',
  'Ese boleto no está pagado. La compra fue rechazada.',
  'Ese boleto es un premio de referido, no una compra pagada.',
  'Ese boleto todavía no está pagado. La compra sigue pendiente.',
  'Ese boleto no está pagado. Solo puedes elegir boletos de compras confirmadas.',
  'No encontramos al comprador de ese boleto.',
  'Escribe el premio de este lugar.',
  'La nota es muy larga.',
  'El lugar debe ser un número del 1 al 100.',
  'Elige si el sorteo es al azar o manual.',
  'No puedes cambiar el boleto ni el comprador de un ganador.',
  'La rifa no pertenece a esta organización.',
]

export function mapWinnerDbError(error: { code?: string; message?: string }): string {
  const message = error.message || ''
  for (const known of DB_MESSAGES) {
    if (message.includes(known)) return known
  }
  if (error.code === '23505' || message.toLowerCase().includes('duplicate key')) {
    if (message.includes('place')) return 'Ese lugar ya tiene un ganador.'
    if (message.includes('ticket')) return 'Ese boleto ya ganó un lugar en esta rifa.'
    return 'Ese ganador ya está registrado.'
  }
  return 'No se pudo guardar el ganador.'
}

export function winnerConflict(error: { code?: string; message?: string }): 'place' | 'ticket' | null {
  const message = error.message || ''
  if (error.code !== '23505' && !message.toLowerCase().includes('duplicate key')) return null
  if (message.includes('place')) return 'place'
  if (message.includes('ticket')) return 'ticket'
  return null
}
