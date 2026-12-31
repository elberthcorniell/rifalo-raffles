import type { SupabaseClient } from '@supabase/supabase-js'
import { BLOG_ORIGIN } from '@/lib/blog'
import { BLOG_EMAIL_EXCLUDED_ORG_SLUGS } from '@/lib/blog-audience'
import { listUnsubscribeHeaders } from '@/lib/blog-email'
import { blogUnsubscribeSecret, signBlogUnsubscribeToken } from '@/lib/blog-unsubscribe'
import {
  LOW_VISITS_BATCH_LIMIT,
  lowVisitsPublishedWindow,
  runLowVisitsReminders,
  selectLowVisitsRecipients,
  type LowVisitsCandidate,
  type LowVisitsRecipient,
  type LowVisitsRunResult,
} from '@/lib/emails/low-visits-reminder'
import { normalizeRecipient } from '@/lib/emails/recipients'
import { sendResendEmail } from '@/lib/emails/resend'
import { captureServerEvent } from '@/lib/posthog-server'
import { organizerGivenName } from '@/lib/raffle-share'

const EXCLUDED = new Set<string>(BLOG_EMAIL_EXCLUDED_ORG_SLUGS)

type OrgEmbed = {
  slug: string | null
  custom_domain: string | null
  admin_email: string | null
  email: string | null
}

type RaffleRow = {
  id: string
  org_id: string
  title: string | null
  status: string | null
  created_at: string
  organizations: OrgEmbed | OrgEmbed[] | null
}

/**
 * Daily low-visits reminder. Publish time is raffles.created_at: the schema
 * has no published_at, and onboarding inserts the raffle already active.
 * A draft that is activated later is still dated from when the row was created.
 *
 * Visitor counts are not loaded. There is no Supabase page-view table, and
 * PostHog is capture-only on the server. A null visitors count does not qualify,
 * so this cron does not email until a real count is supplied.
 */
export async function runLowVisitsReminderCron(
  admin: SupabaseClient,
  now = new Date(),
): Promise<LowVisitsRunResult> {
  const apiKey = process.env.RESEND_API_KEY
  return runLowVisitsReminders({
    now,
    apiKey,
    from: process.env.EMAIL_FROM,
    replyTo: process.env.EMAIL_REPLY_TO,
    loadCandidates: () => loadLowVisitsCandidates(admin, now),
    claim: (raffleId, sentAt) => claimLowVisitsReminder(admin, raffleId, sentAt),
    release: (raffleId) => releaseLowVisitsReminder(admin, raffleId),
    send: (message) => sendResendEmail(message, { apiKey, logLabel: 'Low-visits reminder' }),
    capture: captureLowVisitsSent,
    unsubscribeFor: unsubscribeForEmail,
  })
}

async function loadLowVisitsCandidates(
  admin: SupabaseClient,
  now: Date,
): Promise<LowVisitsCandidate[]> {
  const window = lowVisitsPublishedWindow(now)
  const { data, error } = await admin
    .from('raffles')
    .select(
      'id, org_id, title, status, created_at, organizations(slug, custom_domain, admin_email, email)',
    )
    .eq('status', 'active')
    .is('low_visits_reminder_sent_at', null)
    .gte('created_at', window.from)
    .lte('created_at', window.to)
    .order('created_at', { ascending: true })
    .limit(LOW_VISITS_BATCH_LIMIT)

  if (error) throw error

  const candidates: LowVisitsCandidate[] = []
  for (const row of (data ?? []) as RaffleRow[]) {
    const org = embeddedOrg(row.organizations)
    const slug = org?.slug?.trim() || ''
    if (!row.id || !row.org_id || !slug || EXCLUDED.has(slug)) continue
    const recipients = await loadRecipients(admin, row.org_id, [org?.admin_email, org?.email])
    candidates.push({
      raffleId: row.id,
      orgId: row.org_id,
      slug,
      title: row.title || '',
      status: 'active',
      publishedAt: row.created_at,
      customDomain: org?.custom_domain ?? null,
      visitors: null,
      alreadySent: false,
      recipients,
    })
  }
  return candidates
}

async function loadRecipients(
  admin: SupabaseClient,
  orgId: string,
  fallbacks: Array<string | null | undefined>,
): Promise<LowVisitsRecipient[]> {
  const { data, error } = await admin
    .from('org_members')
    .select('user_id')
    .eq('org_id', orgId)
    .eq('role', 'owner')
  if (error) throw error

  const userIds = (data ?? [])
    .map((member) => member.user_id as string | null)
    .filter((userId): userId is string => Boolean(userId))
  const names = await displayNames(admin, userIds)
  const owners: LowVisitsRecipient[] = []

  for (const userId of userIds) {
    try {
      const { data: userData, error: userError } = await admin.auth.admin.getUserById(userId)
      if (userError || !userData.user?.email) continue
      const meta = (userData.user.user_metadata || {}) as Record<string, unknown>
      owners.push({
        email: userData.user.email,
        userId,
        firstName: organizerGivenName(
          text(meta.first_name),
          text(meta.full_name),
          text(meta.name),
          names.get(userId) ?? null,
        ),
      })
    } catch {
      // One unreadable account should not block the others.
    }
  }

  const unsubscribed = await loadUnsubscribed(admin, [
    ...owners.map((owner) => owner.email),
    ...fallbacks,
  ])
  return selectLowVisitsRecipients(
    owners,
    fallbacks.map((email) => ({ email: email || '', firstName: null })),
    unsubscribed,
  )
}

async function displayNames(admin: SupabaseClient, userIds: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>()
  if (!userIds.length) return names
  const { data, error } = await admin.from('profiles').select('id, display_name').in('id', userIds)
  if (error || !data) return names
  for (const row of data) {
    if (typeof row.display_name === 'string' && row.display_name.trim()) {
      names.set(row.id as string, row.display_name)
    }
  }
  return names
}

async function loadUnsubscribed(
  admin: SupabaseClient,
  emails: Array<string | null | undefined>,
): Promise<Set<string>> {
  const normalized = [
    ...new Set(emails.map((email) => normalizeRecipient(email)).filter((email): email is string => Boolean(email))),
  ]
  if (!normalized.length) return new Set()
  const { data, error } = await admin
    .from('blog_email_unsubscribes')
    .select('email')
    .in('email', normalized)
  if (error) throw error
  return new Set(
    (data ?? [])
      .map((row) => normalizeRecipient(row.email as string | null))
      .filter((email): email is string => Boolean(email)),
  )
}

async function claimLowVisitsReminder(
  admin: SupabaseClient,
  raffleId: string,
  sentAt: string,
): Promise<boolean> {
  const { data, error } = await admin
    .from('raffles')
    .update({ low_visits_reminder_sent_at: sentAt })
    .eq('id', raffleId)
    .is('low_visits_reminder_sent_at', null)
    .select('id')
  if (error) throw error
  return Array.isArray(data) && data.length === 1
}

async function releaseLowVisitsReminder(admin: SupabaseClient, raffleId: string): Promise<void> {
  const { error } = await admin
    .from('raffles')
    .update({ low_visits_reminder_sent_at: null })
    .eq('id', raffleId)
  if (error) throw error
}

function unsubscribeForEmail(email: string): { pageUrl: string | null; headers?: Record<string, string> } {
  const secret = blogUnsubscribeSecret()
  if (!secret) return { pageUrl: null }
  const token = signBlogUnsubscribeToken(email, secret)
  const pageUrl = `${BLOG_ORIGIN}/baja?token=${encodeURIComponent(token)}`
  const apiUrl = `${BLOG_ORIGIN}/api/blog/unsubscribe?token=${encodeURIComponent(token)}`
  return { pageUrl, headers: listUnsubscribeHeaders(apiUrl) }
}

async function captureLowVisitsSent(event: {
  distinctId: string
  raffleId: string
  orgId: string
  visitors: number | null
}): Promise<void> {
  const properties: Record<string, string | number | boolean> = {
    raffle_id: event.raffleId,
    org_id: event.orgId,
  }
  if (typeof event.visitors === 'number') properties.visitors = event.visitors
  await captureServerEvent(event.distinctId, 'low_visits_reminder_sent', properties)
}

function embeddedOrg(value: OrgEmbed | OrgEmbed[] | null): OrgEmbed | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}
