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

export type NumberLookupPurchase = {
  id: string
  buyerName: string | null
  buyerPhone: string | null
  submittedAt: string
  status: string
  manual: boolean
  quantity: number
}

type LookupCustomer = { name?: string | null; whatsapp?: string | null }

export type LookupPurchaseRow = {
  id?: string | null
  status?: string | null
  submitted_at?: string | null
  notes?: string | null
  voucher_path?: string | null
  quantity?: number | null
  customers?: LookupCustomer | LookupCustomer[] | null
}

export function purchaseStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case 'confirmed':
      return 'Confirmada'
    case 'pending':
      return 'Pendiente con comprobante'
    case 'rejected':
      return 'Rechazada'
    default:
      return status?.trim() || '—'
  }
}

export function adminPurchasePath(purchaseId: string): string {
  return `/admin/purchases/${purchaseId}`
}

export function mapLookupPurchase(row: LookupPurchaseRow | null | undefined): NumberLookupPurchase | null {
  if (!row?.id || !row.submitted_at) return null
  const customer = Array.isArray(row.customers) ? row.customers[0] : row.customers
  return {
    id: row.id,
    buyerName: customer?.name?.trim() || null,
    buyerPhone: customer?.whatsapp?.trim() || null,
    submittedAt: row.submitted_at,
    status: row.status || '',
    // Same markers as isManualPurchase: notes = 'manual' (PR #94) or voucher_path = 'manual'.
    manual: row.notes === 'manual' || row.voucher_path === 'manual',
    quantity: Number(row.quantity) || 0,
  }
}
