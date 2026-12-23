import { NextResponse } from 'next/server'
import { requireOrgAdmin } from '@/lib/supabase/require-admin'
import { effectiveOrgPlan, isPaidOrgPlan } from '@/lib/billing'
import { orgCanPublishRaffle } from '@/lib/publish-access'
import { logTrialFunnel } from '@/lib/trial-funnel'
import { getTicketCounts, listRaffleBundles, mapRaffle, replaceRaffleBundles, syncRaffleTicketTotal } from '@/lib/raffles'
import {
  BLESSED_NUMBERS_PLAN_ERROR,
  parseBlessedNumberInputs,
  type BlessedNumberRecord,
} from '@/lib/blessed-numbers'
import { loadDecoratedBlessedNumbers, replaceBlessedNumbers } from '@/lib/blessed-numbers-store'
import { parseBundleInputs } from '@/lib/ticket-bundles'
import { pastEndDateError } from '@/lib/raffle-end-date'
import { parseReferralRewardTickets } from '@/lib/referrals'
import type { DbRaffle } from '@/types/raffle'
import { captureServerEvent } from '@/lib/posthog-server'
import { resumeTicketGenerationIfStale } from '@/lib/ticket-generation'

export const maxDuration = 300

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireOrgAdmin()
  if ('error' in auth) return auth.error

  const { id } = await params
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ success: false, error: 'ID inválido' }, { status: 400 })
  }

  const { admin, org } = auth
  const { data: raffle, error } = await admin
    .from('raffles')
    .select('*')
    .eq('id', id)
    .eq('org_id', org.id)
    .maybeSingle()

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
  if (!raffle) {
    return NextResponse.json({ success: false, error: 'Rifa no encontrada' }, { status: 404 })
  }

  await resumeTicketGenerationIfStale(admin, id, raffle)

  const { data: ranges } = await admin
    .from('ticket_ranges')
    .select('*')
    .eq('raffle_id', id)
    .order('start_number', { ascending: true })

  const [counts, bundles, rewardRows, blessedNumbers] = await Promise.all([
    getTicketCounts([id]),
    listRaffleBundles(admin, [id]),
    admin
      .from('purchases')
      .select('quantity')
      .eq('raffle_id', id)
      .eq('org_id', org.id)
      .eq('kind', 'referral_reward')
      .in('status', ['pending', 'confirmed']),
    loadDecoratedBlessedNumbers(admin, id),
  ])

  const rewardTickets = (rewardRows.data || []).reduce(
    (sum, row) => sum + (Number(row.quantity) || 0),
    0
  )

  return NextResponse.json({
    success: true,
    data: {
      raffle: mapRaffle(raffle as DbRaffle, counts[id]),
      ranges: ranges || [],
      counts: { ...counts[id], rewardTickets },
      bundles: bundles[id] || [],
      blessedNumbers,
    },
  })
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireOrgAdmin()
  if ('error' in auth) return auth.error

  const { user, admin, org } = auth
  const { id } = await params
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ success: false, error: 'ID inválido' }, { status: 400 })
  }

  const body = await request.json()
  const parsedBundles =
    body.bundles === undefined ? null : parseBundleInputs(body.bundles)
  if (parsedBundles && 'error' in parsedBundles) {
    return NextResponse.json({ success: false, error: parsedBundles.error }, { status: 400 })
  }

  const plan = effectiveOrgPlan(org)
  let blessedRecords: BlessedNumberRecord[] | null = null
  if (body.blessedNumbers !== undefined) {
    if (!isPaidOrgPlan(plan)) {
      return NextResponse.json(
        { success: false, error: BLESSED_NUMBERS_PLAN_ERROR },
        { status: 403 }
      )
    }
    const parsedBlessed = parseBlessedNumberInputs(body.blessedNumbers, null)
    if ('error' in parsedBlessed) {
      return NextResponse.json({ success: false, error: parsedBlessed.error }, { status: 400 })
    }
    blessedRecords = parsedBlessed.numbers
  }

  const updates: Record<string, unknown> = {}

  if (body.title != null) updates.title = String(body.title).trim()
  if (body.description != null) updates.description = String(body.description)
  if (body.ticketPrice != null) updates.ticket_price = Number(body.ticketPrice)
  if (body.minTickets != null) updates.min_tickets = Math.max(1, parseInt(String(body.minTickets), 10) || 1)
  if (body.endDate !== undefined) {
    const endDateError = pastEndDateError(body.endDate)
    if (endDateError) {
      return NextResponse.json({ success: false, error: endDateError }, { status: 400 })
    }
    updates.end_date = body.endDate || null
  }
  if (body.featured != null) updates.featured = Boolean(body.featured)
  if (body.status != null) {
    if (body.status === 'active' && !orgCanPublishRaffle(org)) {
      await logTrialFunnel('publish_blocked', {
        userId: user.id,
        orgId: org.id,
        raffleId: id,
        result: 'blocked',
        reason: 'subscription_required',
      })
      return NextResponse.json(
        {
          success: false,
          code: 'PLAN_REQUIRED',
          error: 'Pon tu tarjeta para publicar tu rifa. No te cobramos nada hasta el día 8.',
        },
        { status: 402 }
      )
    }
    updates.status = body.status
  }
  if (body.imagePath !== undefined) updates.image_path = body.imagePath || null
  if (body.referralEnabled != null) updates.referral_enabled = Boolean(body.referralEnabled)
  if (body.referralRewardTickets != null) {
    const parsedReferralTickets = parseReferralRewardTickets(body.referralRewardTickets)
    if (typeof parsedReferralTickets !== 'number') {
      return NextResponse.json(
        { success: false, error: parsedReferralTickets.error },
        { status: 400 }
      )
    }
    updates.referral_reward_tickets = parsedReferralTickets
  }

  const { data: existing } = await admin
    .from('raffles')
    .select('id, title, description, image_path, verification_status')
    .eq('id', id)
    .eq('org_id', org.id)
    .maybeSingle()

  if (!existing) {
    return NextResponse.json({ success: false, error: 'Rifa no encontrada' }, { status: 404 })
  }

  // Prize edits send a verified raffle back to pending review.
  if (existing.verification_status === 'verified') {
    const prizeChanged =
      (updates.title != null && updates.title !== existing.title) ||
      (updates.description != null && updates.description !== existing.description) ||
      (updates.image_path !== undefined && updates.image_path !== existing.image_path)

    if (prizeChanged) {
      updates.verification_status = 'pending'
      updates.verification_requested_at = new Date().toISOString()
      updates.verification_reviewed_at = null
      updates.verification_note = null
    }
  }

  if (body.totalTickets != null) {
    try {
      await syncRaffleTicketTotal(admin, id, Number(body.totalTickets))
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'No se pudo actualizar el total de boletos'
      return NextResponse.json({ success: false, error: message }, { status: 400 })
    }
  }

  let data: DbRaffle
  if (Object.keys(updates).length > 0) {
    const { data: updated, error } = await admin
      .from('raffles')
      .update(updates)
      .eq('id', id)
      .eq('org_id', org.id)
      .select('*')
      .single()

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 })
    }
    data = updated as DbRaffle
  } else {
    const { data: current, error } = await admin
      .from('raffles')
      .select('*')
      .eq('id', id)
      .eq('org_id', org.id)
      .single()

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 })
    }
    data = current as DbRaffle
  }

  if (parsedBundles && 'bundles' in parsedBundles) {
    try {
      await replaceRaffleBundles(admin, id, parsedBundles.bundles)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudieron guardar los paquetes'
      return NextResponse.json({ success: false, error: message }, { status: 400 })
    }
  }

  if (blessedRecords) {
    try {
      await replaceBlessedNumbers(admin, id, org.id, blessedRecords)
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'No se pudieron guardar los números bendecidos'
      return NextResponse.json({ success: false, error: message }, { status: 400 })
    }
  }

  const counts = await getTicketCounts([id])
  await captureServerEvent(user.id, 'raffle_updated', {
    raffle_id: id,
    organization_id: org.id,
    ticket_total: counts[id]?.total ?? 0,
    raffle_status: data.status,
    is_featured: Boolean(data.featured),
  })

  return NextResponse.json({
    success: true,
    data: mapRaffle(data, counts[id]),
  })
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireOrgAdmin()
  if ('error' in auth) return auth.error

  const { id } = await params
  const { user, admin, org } = auth

  const { error } = await admin.from('raffles').delete().eq('id', id).eq('org_id', org.id)
  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }

  await captureServerEvent(user.id, 'raffle_deleted', {
    raffle_id: id,
    organization_id: org.id,
  })

  return NextResponse.json({ success: true })
}
