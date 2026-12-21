import { NextResponse } from 'next/server'
import { runOrganizerActivation } from '@/lib/activation-run'
import { closePastDrawRaffles } from '@/lib/close-past-raffles'
import { cronAuthorized } from '@/lib/emails/cron-auth'
import { runLowVisitsReminderCron } from '@/lib/emails/low-visits-reminder-run'
import { runReviewReminderCron } from '@/lib/emails/review-reminder-run'
import { createAdminClient, hasSupabaseConfig } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

/**
 * Daily cron: pending-review reminders, organizer activation, the
 * 24h low-visits reminder, and closing active raffles past their draw date.
 * Vercel Cron calls GET with Authorization: Bearer CRON_SECRET.
 */
export async function GET(request: Request) {
  if (!cronAuthorized(request.headers.get('authorization'), process.env.CRON_SECRET)) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 })
  }

  if (!hasSupabaseConfig()) {
    console.error('Pending review reminders skipped: Supabase is not configured')
    return NextResponse.json({ ok: true, skipped: 'missing_supabase', sent: 0 })
  }

  try {
    const admin = createAdminClient()
    const result = await runReviewReminderCron(admin)
    let activation: { ok: boolean; skipped?: string; sent: number } = {
      ok: true,
      skipped: 'disabled',
      sent: 0,
    }
    try {
      activation = await runOrganizerActivation(admin)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'failed'
      console.error('Organizer activation failed', message.slice(0, 200))
      activation = { ok: false, skipped: 'failed', sent: 0 }
    }
    let lowVisits: { ok: boolean; skipped?: string; examined?: number; sent: number } = {
      ok: true,
      skipped: 'disabled',
      sent: 0,
    }
    try {
      lowVisits = await runLowVisitsReminderCron(admin)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'failed'
      console.error('Low-visits reminder failed', message.slice(0, 200))
      lowVisits = { ok: false, skipped: 'failed', sent: 0 }
    }
    let closedRaffles: { ok: boolean; closed: number; skipped?: string } = {
      ok: true,
      closed: 0,
    }
    try {
      closedRaffles = await closePastDrawRaffles(admin)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'failed'
      console.error('Close past raffles failed', message.slice(0, 200))
      closedRaffles = { ok: false, closed: 0, skipped: 'failed' }
    }
    return NextResponse.json({ ...result, activation, lowVisits, closedRaffles })
  } catch (err) {
    console.error('Pending review reminders failed', err)
    return NextResponse.json({ ok: false, error: 'failed' }, { status: 500 })
  }
}
