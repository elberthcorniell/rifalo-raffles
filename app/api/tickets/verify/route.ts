import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getOrgFromHeaders } from '@/lib/tenant'

/**
 * Exact stored forms of a phone number. Prod stores +1XXXXXXXXXX, +XXXXXXXXXX
 * (no country code) and XXXXXXXXXX, so match those instead of a suffix wildcard.
 */
function storedPhoneVariants(digits: string): string[] {
  const variants = new Set([digits, `+${digits}`])
  const national =
    digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits
  if (national.length === 10) {
    for (const v of [national, `+${national}`, `1${national}`, `+1${national}`]) {
      variants.add(v)
    }
  }
  return [...variants]
}

function digitsOnly(phone: string): string {
  return phone.replace(/\D/g, '')
}

const LOOKUP_WINDOW_MS = 10 * 60 * 1000
const lookups = new Map<string, { count: number; resetAt: number }>()

function consumeLookup(key: string, limit: number): boolean {
  const now = Date.now()
  for (const [k, entry] of lookups) {
    if (entry.resetAt > now) break
    lookups.delete(k)
  }
  const entry = lookups.get(key)
  if (!entry) {
    lookups.set(key, { count: 1, resetAt: now + LOOKUP_WINDOW_MS })
    return true
  }
  if (entry.count >= limit) return false
  entry.count++
  return true
}

function tooManyLookups() {
  return NextResponse.json(
    { success: false, error: 'Demasiadas consultas. Intenta de nuevo en unos minutos.' },
    { status: 429 }
  )
}

export async function POST(request: Request) {
  try {
    const ip =
      request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
      request.headers.get('x-real-ip')?.trim() ||
      'unknown'
    if (!consumeLookup(`ip:${ip}`, 10)) return tooManyLookups()

    const org = await getOrgFromHeaders()
    if (!org) {
      return NextResponse.json(
        { success: false, error: 'Organización no encontrada' },
        { status: 404 }
      )
    }

    const { phone } = await request.json()

    if (!phone || typeof phone !== 'string' || phone.trim().length < 5) {
      return NextResponse.json(
        { success: false, error: 'Número de teléfono inválido' },
        { status: 400 }
      )
    }

    const digits = digitsOnly(phone)
    if (digits.length < 7) {
      return NextResponse.json(
        { success: false, error: 'Número de teléfono inválido' },
        { status: 400 }
      )
    }
    if (!consumeLookup(`phone:${digits.slice(-10)}`, 5)) return tooManyLookups()

    await new Promise((resolve) => setTimeout(resolve, 300))

    const supabase = createAdminClient()

    const { data: customers, error: customerError } = await supabase
      .from('customers')
      .select('id, name, whatsapp, email')
      .eq('org_id', org.id)
      .in('whatsapp', storedPhoneVariants(digits))

    if (customerError) throw customerError

    if (!customers || customers.length === 0) {
      return NextResponse.json({
        success: true,
        data: {
          contact: null,
          tickets: [],
        },
        message: 'No se encontraron registros para este número',
      })
    }

    const contact = customers[0]
    const customerIds = customers.map((c) => c.id)

    const { data: purchases, error: purchasesError } = await supabase
      .from('purchases')
      .select(`
        id,
        quantity,
        total_amount,
        status,
        submitted_at,
        kind,
        raffle_id,
        raffles ( id, title, ticket_price ),
        tickets ( display_number, number, status )
      `)
      .eq('org_id', org.id)
      .in('customer_id', customerIds)
      .order('submitted_at', { ascending: false })

    if (purchasesError) throw purchasesError

    const statusMap: Record<string, string> = {
      pending: 'PENDING',
      confirmed: 'COMPLETED',
      rejected: 'CANCELLED',
    }

    const tickets = (purchases || []).map((p) => {
      const raffle = Array.isArray(p.raffles) ? p.raffles[0] : p.raffles
      const ticketRows = (p.tickets || []) as { display_number: string; number: number }[]
      const ticketNumbers = ticketRows
        .slice()
        .sort((a, b) => a.number - b.number)
        .map((t) => t.display_number)
      const title =
        p.kind === 'referral_reward'
          ? `Boletos por referido · ${raffle?.title || 'Rifa'}`
          : raffle?.title || 'Boletos de rifa'

      return {
        id: p.id,
        date: p.submitted_at,
        state: statusMap[p.status] || p.status,
        amount: Number(p.total_amount),
        currency: 'DOP',
        paid: p.status === 'confirmed' ? Number(p.total_amount) : 0,
        dueToPay: p.status === 'pending' ? Number(p.total_amount) : 0,
        description: title,
        elements: [
          {
            description: title,
            quantity: p.quantity,
            price:
              p.kind === 'referral_reward'
                ? 0
                : Number(raffle?.ticket_price) || Number(p.total_amount) / Math.max(p.quantity, 1),
            resourceId: raffle?.id,
          },
        ],
        ticketNumbers,
        metadata: {
          name: contact.name,
          status: p.status,
          submittedAt: p.submitted_at,
        },
      }
    })

    return NextResponse.json({
      success: true,
      data: {
        contact: {
          id: contact.id,
          name: contact.name,
        },
        tickets,
      },
    })
  } catch (error) {
    console.error('Error verifying tickets:', error)
    return NextResponse.json(
      { success: false, error: 'Error al verificar los boletos' },
      { status: 500 }
    )
  }
}
