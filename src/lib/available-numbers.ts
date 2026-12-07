// Números disponibles de una rifa en el admin.
// Misma regla que el checkout (assign_random_tickets): solo un boleto con
// status 'available' se puede vender. 'reserved' (comprobante pendiente) y
// 'sold' (pago aprobado) cuentan como tomados.

export const AVAILABLE_NUMBERS_PAGE_SIZE = 200

export type TicketStatus = 'available' | 'reserved' | 'sold'

export const TAKEN_TICKET_STATUSES: readonly TicketStatus[] = ['reserved', 'sold']

export function isTicketTaken(status: string): boolean {
  return (TAKEN_TICKET_STATUSES as readonly string[]).includes(status)
}

export function parseNumbersPage(raw: string | null | undefined): number {
  const page = parseInt(String(raw ?? ''), 10)
  return Number.isFinite(page) && page >= 1 ? page : 1
}

export function pageBounds(page: number, pageSize = AVAILABLE_NUMBERS_PAGE_SIZE) {
  const from = (page - 1) * pageSize
  return { from, to: from + pageSize - 1 }
}

export function pageCount(total: number, pageSize = AVAILABLE_NUMBERS_PAGE_SIZE): number {
  return Math.max(1, Math.ceil(Math.max(0, total) / pageSize))
}

/** Acepta "0042" o "42". Devuelve null si no es un número entero >= 0. */
export function parseTicketQuery(raw: string | null | undefined): number | null {
  const value = String(raw ?? '').trim()
  if (!/^\d{1,9}$/.test(value)) return null
  return parseInt(value, 10)
}

export type NumberLookupStatus = TicketStatus | 'missing'

export function lookupLabel(status: NumberLookupStatus): string {
  switch (status) {
    case 'available':
      return 'Disponible'
    case 'reserved':
      return 'Reservado (comprobante pendiente)'
    case 'sold':
      return 'Vendido'
    default:
      return 'No está en esta rifa'
  }
}
