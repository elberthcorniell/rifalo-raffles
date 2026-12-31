import type { SupabaseClient } from '@supabase/supabase-js'
import { isQuotaExceededError } from '@/lib/billing'
import { normalizePhone, phoneDigits } from '@/lib/phone'
import { parseTicketQuery } from '@/lib/available-numbers'

/** Stored on purchases.notes so a panel sale can be told apart from a voucher checkout. */
export const MANUAL_PURCHASE_NOTE = 'manual'

/** Paid purchases still need a voucher_path; this sentinel is not a stored file. */
export const MANUAL_VOUCHER_PATH = 'manual'

export const MANUAL_PURCHASE_MAX_NUMBERS = 200

type AdminClient = SupabaseClient

export function isManualPurchase(purchase: {
  notes?: string | null
  voucher_path?: string | null
}): boolean {
  return purchase.notes === MANUAL_PURCHASE_NOTE || purchase.voucher_path === MANUAL_VOUCHER_PATH
}

/** Accepts "0042, 15 88" or ["0042","15"]. Unique, in the order given. */
export function parseManualNumbers(raw: unknown): number[] | null {
  const parts = Array.isArray(raw)
    ? raw.map((value) => String(value ?? '').trim()).filter(Boolean)
    : String(raw ?? '')
        .split(/[\s,;]+/)
        .map((value) => value.trim())
        .filter(Boolean)

  if (parts.length === 0) return null

  const numbers: number[] = []
  const seen = new Set<number>()
  for (const part of parts) {
    const parsed = parseTicketQuery(part)
    if (parsed == null) return null
    if (seen.has(parsed)) continue
    seen.add(parsed)
    numbers.push(parsed)
  }
  return numbers.length > 0 ? numbers : null
}

export function parseOptionalBuyerName(raw: unknown): string | null {
  if (raw == null) return null
  const name = String(raw).trim()
  if (!name) return null
  return name.slice(0, 80)
}

export function parseOptionalBuyerPhone(raw: unknown): { phone: string | null; error?: string } {
  if (raw == null) return { phone: null }
  const trimmed = String(raw).trim()
  if (!trimmed) return { phone: null }
  const phone = normalizePhone(trimmed)
  if (phoneDigits(phone).length < 10) {
    return { phone: null, error: 'El teléfono debe tener al menos 10 dígitos' }
  }
  return { phone }
}

export type ManualPurchaseResult =
  | { ok: true; purchaseId: string; ticketNumbers: string[] }
  | { ok: false; status: number; error: string }

export async function createManualPurchase(
  admin: AdminClient,
  input: {
    orgId: string
    raffleId: string
    reviewedBy: string
    numbers: number[]
    name: string | null
    phone: string | null
  }
): Promise<ManualPurchaseResult> {
  const { data: raffle, error: raffleError } = await admin
    .from('raffles')
    .select('id, ticket_price, status')
    .eq('id', input.raffleId)
    .eq('org_id', input.orgId)
    .maybeSingle()

  if (raffleError) return { ok: false, status: 500, error: raffleError.message }
  if (!raffle) return { ok: false, status: 404, error: 'Rifa no encontrada' }

  const { error: quotaError } = await admin.rpc('assert_org_ticket_quota', {
    p_org_id: input.orgId,
    p_quantity: input.numbers.length,
  })
  if (quotaError) {
    if (isQuotaExceededError(quotaError.message)) {
      return { ok: false, status: 402, error: 'El plan no tiene boletos disponibles este mes.' }
    }
    return { ok: false, status: 500, error: quotaError.message }
  }

  const { data: tickets, error: ticketsError } = await admin
    .from('tickets')
    .select('id, number, display_number, status')
    .eq('raffle_id', input.raffleId)
    .in('number', input.numbers)

  if (ticketsError) return { ok: false, status: 500, error: ticketsError.message }

  const byNumber = new Map((tickets || []).map((ticket) => [ticket.number as number, ticket]))
  const missing = input.numbers.filter((number) => !byNumber.has(number))
  if (missing.length > 0) {
    return {
      ok: false,
      status: 400,
      error: `Estos números no están en la rifa: ${missing.join(', ')}`,
    }
  }

  const taken = input.numbers
    .map((number) => byNumber.get(number)!)
    .filter((ticket) => ticket.status !== 'available')
  if (taken.length > 0) {
    return {
      ok: false,
      status: 409,
      error: `Estos números ya no están disponibles: ${taken
        .map((ticket) => ticket.display_number)
        .join(', ')}`,
    }
  }

  const { data: account, error: accountError } = await admin
    .from('bank_accounts')
    .select('id')
    .eq('org_id', input.orgId)
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .limit(1)
    .maybeSingle()

  if (accountError) return { ok: false, status: 500, error: accountError.message }
  if (!account) {
    return { ok: false, status: 400, error: 'Agrega una cuenta bancaria para registrar la compra.' }
  }

  let customerId: string
  if (input.phone) {
    const { data: existing } = await admin
      .from('customers')
      .select('id')
      .eq('org_id', input.orgId)
      .eq('whatsapp', input.phone)
      .maybeSingle()
    if (existing) {
      customerId = existing.id
      if (input.name) {
        await admin.from('customers').update({ name: input.name }).eq('id', customerId)
      }
    } else {
      const created = await insertCustomer(admin, input.orgId, input.name, input.phone)
      if ('error' in created) return created
      customerId = created.id
    }
  } else {
    const created = await insertCustomer(admin, input.orgId, input.name, null)
    if ('error' in created) return created
    customerId = created.id
  }

  const quantity = input.numbers.length
  const totalAmount = Number(raffle.ticket_price) * quantity
  const now = new Date().toISOString()

  const { data: purchase, error: purchaseError } = await admin
    .from('purchases')
    .insert({
      org_id: input.orgId,
      customer_id: customerId,
      raffle_id: input.raffleId,
      bank_account_id: account.id,
      quantity,
      total_amount: totalAmount,
      status: 'confirmed',
      kind: 'paid',
      voucher_path: MANUAL_VOUCHER_PATH,
      notes: MANUAL_PURCHASE_NOTE,
      reviewed_at: now,
      reviewed_by: input.reviewedBy,
    })
    .select('id')
    .single()

  if (purchaseError || !purchase) {
    return { ok: false, status: 500, error: purchaseError?.message || 'No se pudo guardar la compra' }
  }

  const { data: sold, error: sellError } = await admin
    .from('tickets')
    .update({ status: 'sold', purchase_id: purchase.id })
    .eq('raffle_id', input.raffleId)
    .eq('status', 'available')
    .in('number', input.numbers)
    .select('id, display_number, number')

  if (sellError || !sold || sold.length !== quantity) {
    await admin
      .from('tickets')
      .update({ status: 'available', purchase_id: null })
      .eq('purchase_id', purchase.id)
    await admin.from('purchases').delete().eq('id', purchase.id)
    if (sellError) return { ok: false, status: 500, error: sellError.message }
    return {
      ok: false,
      status: 409,
      error: 'Algunos números ya no están disponibles. Revisa e inténtalo de nuevo.',
    }
  }

  const ticketIds = sold
    .slice()
    .sort((a, b) => (a.number as number) - (b.number as number))
    .map((ticket) => ticket.id as string)

  await admin.from('purchases').update({ held_ticket_ids: ticketIds }).eq('id', purchase.id)

  return {
    ok: true,
    purchaseId: purchase.id,
    ticketNumbers: sold
      .slice()
      .sort((a, b) => (a.number as number) - (b.number as number))
      .map((ticket) => ticket.display_number as string),
  }
}

async function insertCustomer(
  admin: AdminClient,
  orgId: string,
  name: string | null,
  phone: string | null
): Promise<{ id: string } | { ok: false; status: number; error: string }> {
  const { data, error } = await admin
    .from('customers')
    .insert({
      org_id: orgId,
      name,
      whatsapp: phone,
      email: null,
    })
    .select('id')
    .single()

  if (error || !data) {
    return { ok: false, status: 500, error: error?.message || 'No se pudo guardar el cliente' }
  }
  return { id: data.id }
}
