import { NextResponse } from 'next/server'
import { requireOrgAdmin } from '@/lib/supabase/require-admin'
import {
  MANUAL_PURCHASE_MAX_NUMBERS,
  createManualPurchase,
  parseManualNumbers,
  parseOptionalBuyerName,
  parseOptionalBuyerPhone,
} from '@/lib/manual-purchase'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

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

  const body = await request.json().catch(() => null)
  const numbers = parseManualNumbers(body?.numbers)
  if (!numbers) {
    return NextResponse.json(
      { success: false, error: 'Escribe al menos un número, por ejemplo 0042' },
      { status: 400 }
    )
  }
  if (numbers.length > MANUAL_PURCHASE_MAX_NUMBERS) {
    return NextResponse.json(
      { success: false, error: `Máximo ${MANUAL_PURCHASE_MAX_NUMBERS} números por compra` },
      { status: 400 }
    )
  }

  const phone = parseOptionalBuyerPhone(body?.phone)
  if (phone.error) {
    return NextResponse.json({ success: false, error: phone.error }, { status: 400 })
  }

  const result = await createManualPurchase(auth.admin, {
    orgId: auth.org.id,
    raffleId: id,
    reviewedBy: auth.user.id,
    numbers,
    name: parseOptionalBuyerName(body?.name),
    phone: phone.phone,
  })

  if ('error' in result) {
    return NextResponse.json({ success: false, error: result.error }, { status: result.status })
  }

  return NextResponse.json({
    success: true,
    data: {
      purchaseId: result.purchaseId,
      ticketNumbers: result.ticketNumbers,
    },
  })
}
