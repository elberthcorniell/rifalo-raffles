import { NextResponse } from 'next/server'
import { requireOrgAdmin } from '@/lib/supabase/require-admin'
import {
  AVAILABLE_NUMBERS_PAGE_SIZE,
  isTicketTaken,
  mapLookupPurchase,
  pageBounds,
  pageCount,
  parseNumbersPage,
  parseTicketQuery,
  type NumberLookupStatus,
} from '@/lib/available-numbers'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireOrgAdmin()
  if ('error' in auth) return auth.error

  const { id } = await params
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ success: false, error: 'ID inválido' }, { status: 400 })
  }

  const { admin, org } = auth
  const { data: raffle } = await admin
    .from('raffles')
    .select('id')
    .eq('id', id)
    .eq('org_id', org.id)
    .maybeSingle()

  if (!raffle) {
    return NextResponse.json({ success: false, error: 'Rifa no encontrada' }, { status: 404 })
  }

  const url = new URL(request.url)
  const page = parseNumbersPage(url.searchParams.get('page'))
  const { from, to } = pageBounds(page)
  const query = url.searchParams.get('q')
  const searchNumber = query ? parseTicketQuery(query) : null

  const countStatus = (status: string) =>
    admin
      .from('tickets')
      .select('id', { count: 'exact', head: true })
      .eq('raffle_id', id)
      .eq('status', status)

  const [list, reserved, sold, lookup] = await Promise.all([
    admin
      .from('tickets')
      .select('number, display_number', { count: 'exact' })
      .eq('raffle_id', id)
      .eq('status', 'available')
      .order('number', { ascending: true })
      .range(from, to),
    countStatus('reserved'),
    countStatus('sold'),
    searchNumber == null
      ? Promise.resolve(null)
      : admin
          .from('tickets')
          .select('display_number, status, purchase_id')
          .eq('raffle_id', id)
          .eq('number', searchNumber)
          .maybeSingle(),
  ])

  const error = list.error || reserved.error || sold.error || lookup?.error
  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }

  const available = list.count ?? 0
  const reservedCount = reserved.count ?? 0
  const soldCount = sold.count ?? 0
  const ticketStatus = ((lookup?.data?.status as string | undefined) ?? 'missing') as NumberLookupStatus
  const purchaseId = lookup?.data?.purchase_id as string | null | undefined

  let purchase = null
  if (searchNumber != null && purchaseId && isTicketTaken(ticketStatus)) {
    const purchaseResult = await admin
      .from('purchases')
      .select('id, status, submitted_at, notes, voucher_path, quantity, customers ( name, whatsapp )')
      .eq('id', purchaseId)
      .eq('org_id', org.id)
      .eq('raffle_id', id)
      .maybeSingle()
    if (purchaseResult.error) {
      return NextResponse.json({ success: false, error: purchaseResult.error.message }, { status: 500 })
    }
    purchase = mapLookupPurchase(purchaseResult.data)
  }

  return NextResponse.json({
    success: true,
    data: {
      numbers: (list.data || []).map((t) => t.display_number as string),
      page,
      pageSize: AVAILABLE_NUMBERS_PAGE_SIZE,
      pages: pageCount(available),
      counts: {
        available,
        reserved: reservedCount,
        sold: soldCount,
        total: available + reservedCount + soldCount,
      },
      lookup:
        searchNumber == null
          ? null
          : {
              number: (lookup?.data?.display_number as string | undefined) ?? String(searchNumber),
              status: ticketStatus,
              purchase,
            },
    },
  })
}
