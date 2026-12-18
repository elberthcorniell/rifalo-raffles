import { NextResponse } from 'next/server'
import { blessedNumbersOnTickets } from '@/lib/blessed-numbers'
import { listBlessedNumberRowsForRaffles } from '@/lib/blessed-numbers-store'
import { requireOrgAdmin } from '@/lib/supabase/require-admin'

type PurchaseTicket = { display_number: string; number: number; status?: string | null }

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function GET(request: Request) {
  const auth = await requireOrgAdmin()
  if ('error' in auth) return auth.error

  const { admin, org } = auth
  const { searchParams } = new URL(request.url)
  const status = searchParams.get('status')
  const accountId = searchParams.get('account')

  if (accountId && !UUID_RE.test(accountId)) {
    return NextResponse.json({ success: false, error: 'Cuenta inválida' }, { status: 400 })
  }

  let query = admin
    .from('purchases')
    .select(`
      *,
      customers ( id, name, whatsapp, email ),
      raffles ( id, title, ticket_price ),
      bank_accounts ( id, bank, account_number, holder_name ),
      tickets ( display_number, number, status ),
      referrals ( phone )
    `)
    .eq('org_id', org.id)
    .order('submitted_at', { ascending: false })

  if (status && ['pending', 'confirmed', 'rejected'].includes(status)) {
    query = query.eq('status', status)
  }

  if (accountId) {
    query = query.eq('bank_account_id', accountId)
  }

  const { data, error } = await query

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }

  const rows = data || []
  const raffleIds = rows.map((p) => {
    const raffle = Array.isArray(p.raffles) ? p.raffles[0] : p.raffles
    return raffle?.id as string | undefined
  })
  let blessedByRaffle
  try {
    blessedByRaffle = await listBlessedNumberRowsForRaffles(
      admin,
      raffleIds.filter((id): id is string => Boolean(id))
    )
  } catch (err) {
    const message = err instanceof Error ? err.message : 'No se pudieron cargar los números bendecidos'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }

  const purchases = rows.map((p) => {
    const customer = Array.isArray(p.customers) ? p.customers[0] : p.customers
    const raffle = Array.isArray(p.raffles) ? p.raffles[0] : p.raffles
    const bank = Array.isArray(p.bank_accounts) ? p.bank_accounts[0] : p.bank_accounts
    const ticketRows = ((p.tickets || []) as PurchaseTicket[])
      .slice()
      .sort((a, b) => a.number - b.number)
    const referral = Array.isArray(p.referrals) ? p.referrals[0] : p.referrals
    const kind = p.kind === 'referral_reward' ? 'referral_reward' : 'paid'
    const blessedNumbers = blessedNumbersOnTickets(
      ticketRows.map((ticket) => ({
        number: ticket.number,
        displayNumber: ticket.display_number,
        status: ticket.status,
      })),
      raffle?.id ? blessedByRaffle.get(raffle.id) || [] : []
    )

    return {
      id: p.id,
      status: p.status,
      kind,
      quantity: p.quantity,
      totalAmount: Number(p.total_amount),
      voucherPath: p.voucher_path,
      submittedAt: p.submitted_at,
      reviewedAt: p.reviewed_at,
      notes: p.notes,
      customer,
      raffle,
      bankAccount: bank,
      ticketNumbers: ticketRows.map((ticket) => ticket.display_number),
      blessedNumbers,
      referrerPhone: kind === 'paid' ? referral?.phone || null : null,
    }
  })

  return NextResponse.json({ success: true, data: purchases })
}
