import type { OrgPlan } from '@/lib/billing'
import { isPaidOrgPlan } from '@/lib/billing'
import { roundMoney } from '@/lib/ticket-bundles'
import type { BlessedNumber, BlessedNumberStatus } from '@/types/raffle'

export type { BlessedNumber, BlessedNumberStatus }

export const MAX_BLESSED_NUMBERS = 30
export const MAX_PRIZE_TEXT = 80
const MAX_TICKET_NUMBER = 100000
const MAX_PRIZE_AMOUNT = 9_999_999_999.99

export const BLESSED_NUMBERS_PLAN_ERROR =
  'Los números bendecidos están en los planes Plus e Ilimitado. Mejora tu plan en Facturación.'

export interface TicketSpan {
  start: number
  end: number
}

export interface BlessedNumberRecord {
  number: number
  prizeKind: 'amount' | 'text'
  prizeAmount: number | null
  prizeText: string
}

export interface BlessedNumberDraft {
  number: string
  prizeKind: 'amount' | 'text'
  prize: string
  status?: BlessedNumberStatus
}

export interface DecoratedBlessedNumber extends BlessedNumberRecord {
  id: string
  displayNumber: string
  prize: string
  status: BlessedNumberStatus
  inRange: boolean
}

export interface BlessedNumberRow {
  id: string
  number: number
  prize_kind: string
  prize_amount: number | string | null
  prize_text: string | null
}

/**
 * Public status of a blessed number. Ganado only after the purchase is
 * approved (`sold`). A pending receipt (`reserved`) is No disponible.
 * Available or a missing ticket stays Disponible. No buyer fields are read.
 */
export function blessedNumberStatus(
  ticketStatus: string | null | undefined
): BlessedNumberStatus {
  if (ticketStatus === 'sold') return 'ganado'
  if (ticketStatus === 'reserved') return 'no_disponible'
  return 'disponible'
}

export function ticketPadWidth(maxNumber: number): number {
  const width = String(Math.max(0, Math.trunc(maxNumber))).length
  return Math.max(4, width)
}

export function padWidthForSpans(spans: TicketSpan[]): number {
  const maxEnd = spans.reduce((max, span) => Math.max(max, span.end), 0)
  return ticketPadWidth(maxEnd)
}

export function formatTicketNumber(number: number, padWidth: number): string {
  const raw = String(Math.trunc(number))
  return raw.padStart(Math.max(padWidth, raw.length), '0')
}

export function numberInSpans(number: number, spans: TicketSpan[]): boolean {
  return spans.some((span) => number >= span.start && number <= span.end)
}

export function formatBlessedPrize(
  record: Pick<BlessedNumberRecord, 'prizeKind' | 'prizeAmount' | 'prizeText'>
): string {
  if (record.prizeKind === 'amount') {
    const amount = Number(record.prizeAmount)
    const formatted = Number.isFinite(amount)
      ? amount.toLocaleString('es-DO', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
      : '0'
    return `RD$${formatted}`
  }
  return record.prizeText.trim()
}

export function toPublicBlessedNumbers(
  plan: OrgPlan,
  numbers: DecoratedBlessedNumber[]
): BlessedNumber[] {
  if (!isPaidOrgPlan(plan)) return []
  const visible: BlessedNumber[] = []
  for (const number of numbers) {
    if (!number.inRange) continue
    visible.push({
      id: number.id,
      number: number.number,
      displayNumber: number.displayNumber,
      prize: number.prize,
      status: number.status,
    })
  }
  return visible
}

export function blessedNumberToDraft(number: DecoratedBlessedNumber): BlessedNumberDraft {
  return {
    number: String(number.number),
    prizeKind: number.prizeKind,
    prize:
      number.prizeKind === 'amount' ? String(number.prizeAmount ?? '') : number.prizeText,
    status: number.status,
  }
}

function parseTicketNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 0) return null
    return value
  }
  const text = String(value ?? '').trim()
  if (!/^\d+$/.test(text)) return null
  const number = Number(text)
  if (!Number.isSafeInteger(number)) return null
  return number
}

function parsePrizeAmount(value: unknown): number | null {
  if (value == null || value === '') return null
  const amount = typeof value === 'number' ? value : Number(String(value).trim())
  if (!Number.isFinite(amount)) return null
  return roundMoney(amount)
}

export function parseBlessedNumberInputs(
  input: unknown,
  spans: TicketSpan[] | null
): { numbers: BlessedNumberRecord[] } | { error: string } {
  if (!Array.isArray(input)) return { error: 'Los números bendecidos no son válidos' }
  if (input.length > MAX_BLESSED_NUMBERS) {
    return { error: `Puedes bendecir hasta ${MAX_BLESSED_NUMBERS} números` }
  }

  const numbers: BlessedNumberRecord[] = []
  const seen = new Set<number>()
  const pad = spans ? padWidthForSpans(spans) : 4

  for (const item of input) {
    if (!item || typeof item !== 'object') {
      return { error: 'Hay un número bendecido inválido' }
    }
    const record = item as Record<string, unknown>
    const number = parseTicketNumber(record.number)
    if (number == null || number > MAX_TICKET_NUMBER) {
      return { error: 'Cada número bendecido tiene que ser un boleto de la rifa' }
    }
    const label = formatTicketNumber(number, pad)
    if (seen.has(number)) {
      return { error: `El número ${label} ya está en la lista` }
    }
    if (spans && !numberInSpans(number, spans)) {
      return { error: `El número ${label} no está entre los boletos de esta rifa` }
    }

    const kind = record.prizeKind ?? record.prize_kind
    if (kind !== 'amount' && kind !== 'text') {
      return { error: 'Elige si el premio es un monto o un texto' }
    }

    if (kind === 'amount') {
      const amount = parsePrizeAmount(record.prizeAmount ?? record.prize_amount)
      if (amount == null || amount <= 0 || amount > MAX_PRIZE_AMOUNT) {
        return { error: 'Escribe un premio en RD$ mayor que 0' }
      }
      seen.add(number)
      numbers.push({ number, prizeKind: 'amount', prizeAmount: amount, prizeText: '' })
      continue
    }

    const text = String(record.prizeText ?? record.prize_text ?? '').trim()
    if (!text) return { error: 'Escribe el premio de cada número' }
    if (text.length > MAX_PRIZE_TEXT) {
      return { error: `El premio no puede pasar de ${MAX_PRIZE_TEXT} caracteres` }
    }
    seen.add(number)
    numbers.push({ number, prizeKind: 'text', prizeAmount: null, prizeText: text })
  }

  return { numbers }
}

/** Skips blank rows. A row with only the number or only the prize is an error. */
export function parseBlessedNumberDrafts(
  drafts: BlessedNumberDraft[],
  spans: TicketSpan[] | null
): { numbers: BlessedNumberRecord[] } | { error: string } {
  const filled = drafts.filter(
    (draft) => draft.number.trim() !== '' || draft.prize.trim() !== ''
  )
  return parseBlessedNumberInputs(
    filled.map((draft) => ({
      number: draft.number,
      prizeKind: draft.prizeKind,
      prizeAmount: draft.prizeKind === 'amount' ? draft.prize : null,
      prizeText: draft.prizeKind === 'text' ? draft.prize : null,
    })),
    spans
  )
}

export function decorateBlessedNumberRows(
  rows: BlessedNumberRow[],
  spans: TicketSpan[],
  tickets: { number: number; status: string; displayNumber: string }[]
): DecoratedBlessedNumber[] {
  if (rows.length === 0) return []

  const pad = padWidthForSpans(spans)
  const byNumber = new Map<number, { status: string; displayNumber: string }>()
  for (const ticket of tickets) {
    byNumber.set(ticket.number, ticket)
  }

  return rows.map((row) => {
    const number = Number(row.number)
    const prizeKind = row.prize_kind === 'text' ? 'text' : 'amount'
    const record: BlessedNumberRecord = {
      number,
      prizeKind,
      prizeAmount: row.prize_amount == null ? null : Number(row.prize_amount),
      prizeText: row.prize_text?.trim() || '',
    }
    const ticket = byNumber.get(number)
    return {
      id: String(row.id),
      ...record,
      displayNumber: ticket?.displayNumber || formatTicketNumber(number, pad),
      prize: formatBlessedPrize(record),
      status: blessedNumberStatus(ticket?.status),
      inRange: numberInSpans(number, spans),
    }
  })
}

/** Blessed numbers that appear among a purchase's assigned tickets. */
export function blessedNumbersOnTickets(
  tickets: { number: number; displayNumber: string; status?: string | null }[],
  rows: BlessedNumberRow[]
): BlessedNumber[] {
  if (tickets.length === 0 || rows.length === 0) return []

  const byNumber = new Map<number, { displayNumber: string; status?: string | null }>()
  for (const ticket of tickets) {
    byNumber.set(Number(ticket.number), ticket)
  }

  const matched: BlessedNumber[] = []
  for (const row of rows) {
    const ticket = byNumber.get(Number(row.number))
    if (!ticket) continue
    const prizeKind = row.prize_kind === 'text' ? 'text' : 'amount'
    const record: BlessedNumberRecord = {
      number: Number(row.number),
      prizeKind,
      prizeAmount: row.prize_amount == null ? null : Number(row.prize_amount),
      prizeText: row.prize_text?.trim() || '',
    }
    matched.push({
      id: String(row.id),
      number: record.number,
      displayNumber: ticket.displayNumber,
      prize: formatBlessedPrize(record),
      status: blessedNumberStatus(ticket.status),
    })
  }

  matched.sort((a, b) => a.number - b.number)
  return matched
}
