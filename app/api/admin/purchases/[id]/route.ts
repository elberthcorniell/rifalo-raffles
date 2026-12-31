import { NextResponse } from 'next/server'
import { blessedNumbersOnTickets } from '@/lib/blessed-numbers'
import { listBlessedNumberRows } from '@/lib/blessed-numbers-store'
import { requireOrgAdmin } from '@/lib/supabase/require-admin'
import { isManualPurchase } from '@/lib/manual-purchase'
import { sendPaymentApprovedEmail, sendPaymentApprovedAdminEmail } from '@/lib/email'
import { getOrgBrand } from '@/lib/tenant'
import { captureServerEvent } from '@/lib/posthog-server'
import { scheduleMetaCapiEvent } from '@/lib/meta-server'
import { buildOwnerPurchaseDecision, type OwnerPurchaseBrowser } from '@/lib/owner-meta'
import { loadOwnerCapiTargetForOrg } from '@/lib/owner-meta-server'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireOrgAdmin()
  if ('error' in auth) return auth.error

  const { id } = await params
  const { admin, org } = auth

  const { data: p, error } = await admin
    .from('purchases')
    .select(`
      *,
      customers ( id, name, whatsapp, email ),
      raffles ( id, title, ticket_price, referral_reward_tickets ),
      bank_accounts ( id, bank, account_number, holder_name, account_type ),
      tickets ( display_number, number, status ),
      referrals ( phone )
    `)
    .eq('id', id)
    .eq('org_id', org.id)
    .maybeSingle()

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
  if (!p) {
    return NextResponse.json({ success: false, error: 'Compra no encontrada' }, { status: 404 })
  }

  const customer = Array.isArray(p.customers) ? p.customers[0] : p.customers
  const raffle = Array.isArray(p.raffles) ? p.raffles[0] : p.raffles
  const bank = Array.isArray(p.bank_accounts) ? p.bank_accounts[0] : p.bank_accounts
  const ticketRows = ((p.tickets || []) as { display_number: string; number: number; status?: string | null }[])
    .slice()
    .sort((a, b) => a.number - b.number)
  const ticketNumbers = ticketRows.map((t) => t.display_number)
  let blessedNumbers: ReturnType<typeof blessedNumbersOnTickets> = []
  if (raffle?.id) {
    try {
      const rows = await listBlessedNumberRows(admin, raffle.id)
      blessedNumbers = blessedNumbersOnTickets(
        ticketRows.map((ticket) => ({
          number: ticket.number,
          displayNumber: ticket.display_number,
          status: ticket.status,
        })),
        rows
      )
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudieron cargar los números bendecidos'
      return NextResponse.json({ success: false, error: message }, { status: 500 })
    }
  }
  const referral = Array.isArray(p.referrals) ? p.referrals[0] : p.referrals
  const kind = p.kind === 'referral_reward' ? 'referral_reward' : 'paid'
  const heldTicketIds = Array.isArray(p.held_ticket_ids) ? p.held_ticket_ids : []

  let voucherUrl: string | null = null
  if (p.voucher_path) {
    const { data: signed } = await admin.storage
      .from('vouchers')
      .createSignedUrl(p.voucher_path, 60 * 60)
    voucherUrl = signed?.signedUrl || null
  }

  return NextResponse.json({
    success: true,
    data: {
      id: p.id,
      status: p.status,
      kind,
      quantity: p.quantity,
      totalAmount: Number(p.total_amount),
      voucherPath: p.voucher_path,
      voucherUrl,
      submittedAt: p.submitted_at,
      reviewedAt: p.reviewed_at,
      notes: p.notes,
      customer,
      raffle: raffle
        ? {
            id: raffle.id,
            title: raffle.title,
            referralRewardTickets: Number(raffle.referral_reward_tickets) || 1,
          }
        : null,
      bankAccount: bank,
      ticketNumbers,
      blessedNumbers,
      referrerPhone: kind === 'paid' ? referral?.phone || null : null,
      canRestoreTickets: heldTicketIds.length === p.quantity,
    },
  })
}

function revertErrorMessage(message: string) {
  if (message.includes('TICKET_QUOTA_EXCEEDED')) {
    return 'El plan no tiene boletos disponibles este mes para volver a reservar esta compra.'
  }
  if (message.includes('Not enough available tickets')) {
    return 'No hay suficientes boletos libres para volver a reservar esta compra.'
  }
  return message
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireOrgAdmin()
  if ('error' in auth) return auth.error

  const { id } = await params
  const { user, admin, org } = auth
  const brand = getOrgBrand(org)
  const body = await request.json()
  const action = body.action as 'confirm' | 'reject' | 'revert'
  const notes = body.notes as string | undefined

  if (!['confirm', 'reject', 'revert'].includes(action)) {
    return NextResponse.json({ success: false, error: 'Acción inválida' }, { status: 400 })
  }

  const { data: existing } = await admin
    .from('purchases')
    .select('id, status, notes, voucher_path')
    .eq('id', id)
    .eq('org_id', org.id)
    .maybeSingle()

  if (!existing) {
    return NextResponse.json({ success: false, error: 'Compra no encontrada' }, { status: 404 })
  }

  if (action === 'confirm') {
    const { error } = await admin.rpc('admin_confirm_purchase', {
      p_purchase_id: id,
      p_reviewed_by: user.id,
    })
    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 })
    }
  } else if (action === 'reject') {
    const { error } = await admin.rpc('admin_reject_purchase', {
      p_purchase_id: id,
      p_reviewed_by: user.id,
      p_notes: notes || null,
    })
    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 400 })
    }
  } else {
    const { error } = await admin.rpc('admin_revert_purchase', {
      p_purchase_id: id,
    })
    if (error) {
      return NextResponse.json(
        { success: false, error: revertErrorMessage(error.message) },
        { status: 400 }
      )
    }
  }

  const { data: p } = await admin
    .from('purchases')
    .select(`
      *,
      customers ( name, whatsapp, email ),
      raffles ( id, title, currency ),
      tickets ( display_number, number )
    `)
    .eq('id', id)
    .eq('org_id', org.id)
    .single()

  let ownerPixelPurchase: OwnerPurchaseBrowser | null = null

  if (action === 'confirm' && p && !isManualPurchase(p)) {
    const customer = Array.isArray(p.customers) ? p.customers[0] : p.customers
    const raffle = Array.isArray(p.raffles) ? p.raffles[0] : p.raffles
    const ticketNumbers = ((p.tickets || []) as { display_number: string; number: number }[])
      .slice()
      .sort((a, b) => a.number - b.number)
      .map((t) => t.display_number)

    const emailData = {
      customerName: customer?.name || '',
      customerWhatsapp: customer?.whatsapp || '',
      customerEmail: customer?.email || undefined,
      raffleId: raffle?.id || '',
      raffleName: raffle?.title,
      ticketQuantity: p.quantity,
      totalAmount: Number(p.total_amount),
      purchaseId: p.id,
      ticketNumbers,
      approvedAt: new Date().toISOString(),
      brand,
    }

    if (customer?.email) {
      sendPaymentApprovedEmail(emailData).catch(console.error)
    }
    sendPaymentApprovedAdminEmail(emailData).catch(console.error)

    // Rifalo's pixel still does not get a ticket Purchase. Plan payments stay
    // on the Stripe webhook. The owner's pixel gets Purchase only here.
    try {
      const target = await loadOwnerCapiTargetForOrg(org)
      if (target) {
        const decision = buildOwnerPurchaseDecision({
          action: 'confirm',
          org,
          pixelId: target.pixelId,
          purchase: {
            id: p.id,
            kind: p.kind,
            raffleId: raffle?.id || '',
            quantity: p.quantity,
            totalAmount: Number(p.total_amount),
            currency: raffle?.currency || null,
            eventSourceUrl: p.meta_event_source_url,
            email: customer?.email,
            phone: customer?.whatsapp,
            name: customer?.name,
            clientIp: p.meta_client_ip,
            userAgent: p.meta_client_user_agent,
            fbp: p.meta_fbp,
            fbc: p.meta_fbc,
          },
        })
        if (decision) {
          scheduleMetaCapiEvent(decision.event, target)
          ownerPixelPurchase = decision.browser
        }
      }
    } catch (error) {
      console.error(
        'Owner Meta purchase skipped:',
        error instanceof Error ? error.message : 'unknown'
      )
    }
  }

  await captureServerEvent(
    user.id,
    action === 'confirm'
      ? 'purchase_confirmed'
      : action === 'reject'
        ? 'purchase_rejected'
        : 'purchase_reverted',
    {
      purchase_id: id,
      organization_id: org.id,
      ...(action === 'revert' ? { previous_status: existing.status } : {}),
    }
  )

  return NextResponse.json({
    success: true,
    data: {
      id,
      action,
      ...(ownerPixelPurchase ? { ownerPixelPurchase } : {}),
    },
  })
}
