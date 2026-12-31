import { BLOG_EMAIL_EXCLUDED_ORG_SLUGS } from '@/lib/blog-audience'
import { buildLowVisitsReminderEmail } from '@/lib/emails/low-visits-reminder-template'
import type { OutboundEmail } from '@/lib/emails/resend'
import { normalizeRecipient } from '@/lib/emails/recipients'
import { resolveEmailFrom } from '@/lib/emails/welcome'
import { rafflePublicUrl } from '@/lib/raffle-share'

const HOUR_MS = 60 * 60 * 1000
export const LOW_VISITS_MIN_AGE_MS = 24 * HOUR_MS
export const LOW_VISITS_MAX_AGE_MS = 72 * HOUR_MS
/** Distinct non-owner visitors on the raffle page. */
export const LOW_VISITS_VISITOR_LIMIT = 3
export const LOW_VISITS_BATCH_LIMIT = 50

const MISSING_KEY_WARNING =
  'RESEND_API_KEY is not configured. Skipping low-visits reminders.'

const EXCLUDED = new Set<string>(BLOG_EMAIL_EXCLUDED_ORG_SLUGS)

export type LowVisitsRecipient = {
  email: string
  firstName: string | null
  userId?: string | null
}

export type LowVisitsCandidate = {
  raffleId: string
  orgId: string
  slug: string
  title: string
  status: string
  publishedAt: string
  customDomain?: string | null
  /**
   * Distinct non-owner visitors, or null when the app has no visit source.
   * Null does not qualify. See passesLowVisitsVisitorFilter.
   */
  visitors: number | null
  alreadySent: boolean
  recipients: LowVisitsRecipient[]
}

export type LowVisitsRunResult = {
  ok: true
  skipped?: 'missing_api_key'
  examined: number
  sent: number
  /**
   * Raffles that were otherwise due but had no visitor count.
   * They are not claimed and not emailed.
   */
  skippedUnknownVisitors: number
}

type Log = {
  warn: (message: string) => void
  error: (message: string, error?: unknown) => void
}

export function lowVisitsPublishedWindow(now: Date): { from: string; to: string } {
  return {
    from: new Date(now.getTime() - LOW_VISITS_MAX_AGE_MS).toISOString(),
    to: new Date(now.getTime() - LOW_VISITS_MIN_AGE_MS).toISOString(),
  }
}

/**
 * Fewer than 3 distinct non-owner visitors qualifies.
 * A missing count does not. Supabase has no raffle page-view table, and the
 * server PostHog client is capture-only (NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN /
 * HOST), with no personal API key for the query API. Production passes null.
 * Treating that as low visits emailed every active raffle, including ones
 * already selling. Unknown stays out instead of inventing a visitor count.
 */
export function passesLowVisitsVisitorFilter(visitors: number | null): boolean {
  if (typeof visitors !== 'number' || !Number.isFinite(visitors)) return false
  return visitors < LOW_VISITS_VISITOR_LIMIT
}

export function isLowVisitsReminderDue(
  candidate: Pick<
    LowVisitsCandidate,
    'status' | 'slug' | 'publishedAt' | 'visitors' | 'alreadySent'
  >,
  now: Date,
): boolean {
  if (candidate.alreadySent) return false
  if (candidate.status !== 'active') return false
  if (!candidate.slug || EXCLUDED.has(candidate.slug)) return false
  const published = Date.parse(candidate.publishedAt)
  if (!Number.isFinite(published)) return false
  const age = now.getTime() - published
  if (age < LOW_VISITS_MIN_AGE_MS || age > LOW_VISITS_MAX_AGE_MS) return false
  return passesLowVisitsVisitorFilter(candidate.visitors)
}

export function lowVisitsIdempotencyKey(raffleId: string, email: string): string {
  const safeRaffle = raffleId.toLowerCase().replace(/[^a-z0-9-]/g, '')
  const safeEmail = email.toLowerCase().replace(/[^a-z0-9@._+-]/g, '')
  return `low-visits/${safeRaffle}/${safeEmail}`.slice(0, 256)
}

/**
 * Owner addresses first. Organization contact emails are only a fallback
 * when no owner address could be read. Unsubscribed addresses are dropped.
 */
export function selectLowVisitsRecipients(
  owners: LowVisitsRecipient[],
  fallbacks: LowVisitsRecipient[],
  unsubscribed: Set<string>,
): LowVisitsRecipient[] {
  const ownerAddresses = takeRecipients(owners, new Set())
  const pool = ownerAddresses.length > 0 ? owners : fallbacks
  return takeRecipients(pool, unsubscribed)
}

function takeRecipients(people: LowVisitsRecipient[], unsubscribed: Set<string>): LowVisitsRecipient[] {
  const seen = new Set<string>()
  const selected: LowVisitsRecipient[] = []
  for (const person of people) {
    const email = normalizeRecipient(person.email)
    if (!email || seen.has(email) || unsubscribed.has(email)) continue
    seen.add(email)
    selected.push({ email, firstName: person.firstName, userId: person.userId ?? null })
    if (selected.length >= 10) break
  }
  return selected
}

export function lowVisitsSharePage(candidate: Pick<
  LowVisitsCandidate,
  'slug' | 'raffleId' | 'customDomain'
>): string | null {
  if (!candidate.raffleId || !candidate.slug) return null
  return rafflePublicUrl({
    slug: candidate.slug,
    raffleId: candidate.raffleId,
    customDomain: candidate.customDomain,
  })
}

export async function runLowVisitsReminders(input: {
  now?: Date
  apiKey?: string | null
  from?: string | null
  replyTo?: string | null
  loadCandidates: () => Promise<LowVisitsCandidate[]>
  claim: (raffleId: string, sentAt: string) => Promise<boolean>
  release: (raffleId: string) => Promise<void>
  send: (message: OutboundEmail) => Promise<{ ok: boolean }>
  capture?: (event: {
    distinctId: string
    raffleId: string
    orgId: string
    visitors: number | null
  }) => Promise<void>
  unsubscribeFor?: (email: string) => {
    pageUrl: string | null
    headers?: Record<string, string>
  }
  log?: Log
}): Promise<LowVisitsRunResult> {
  const log = input.log ?? console
  if (!input.apiKey?.trim()) {
    log.warn(MISSING_KEY_WARNING)
    return { ok: true, skipped: 'missing_api_key', examined: 0, sent: 0, skippedUnknownVisitors: 0 }
  }

  const now = input.now ?? new Date()
  const candidates = await input.loadCandidates()
  let sent = 0
  let skippedUnknownVisitors = 0

  for (const candidate of candidates) {
    if (
      candidate.visitors == null &&
      isLowVisitsReminderDue({ ...candidate, visitors: 0 }, now)
    ) {
      skippedUnknownVisitors += 1
    }
    if (!isLowVisitsReminderDue(candidate, now)) continue
    const recipients = candidate.recipients
      .map((person) => ({
        ...person,
        email: normalizeRecipient(person.email) || '',
      }))
      .filter((person) => person.email)
    if (!recipients.length) continue

    const pageUrl = lowVisitsSharePage(candidate)
    if (!pageUrl) continue

    let claimed = false
    try {
      claimed = await input.claim(candidate.raffleId, now.toISOString())
    } catch (err) {
      log.error(`Low-visits reminder could not claim ${candidate.raffleId}`, err)
      continue
    }
    if (!claimed) continue

    const replyTo = input.replyTo?.trim() || undefined
    let failed = false
    for (const recipient of recipients) {
      const unsubscribe = input.unsubscribeFor?.(recipient.email)
      const content = buildLowVisitsReminderEmail({
        firstName: recipient.firstName,
        raffleTitle: candidate.title,
        raffleUrl: pageUrl,
        unsubscribeUrl: unsubscribe?.pageUrl,
      })
      try {
        const result = await input.send({
          to: recipient.email,
          from: resolveEmailFrom(input.from),
          replyTo,
          subject: content.subject,
          html: content.html,
          text: content.text,
          idempotencyKey: lowVisitsIdempotencyKey(candidate.raffleId, recipient.email),
          headers: unsubscribe?.headers,
        })
        if (!result.ok) failed = true
      } catch (err) {
        failed = true
        log.error(`Low-visits reminder failed for ${candidate.raffleId}`, err)
      }
      if (failed) break
    }

    if (failed) {
      try {
        await input.release(candidate.raffleId)
      } catch (err) {
        log.error(`Low-visits reminder claim was not released for ${candidate.raffleId}`, err)
      }
      continue
    }

    sent += 1
    if (input.capture) {
      try {
        await input.capture({
          distinctId: recipients.find((person) => person.userId)?.userId || candidate.orgId,
          raffleId: candidate.raffleId,
          orgId: candidate.orgId,
          visitors: candidate.visitors,
        })
      } catch (err) {
        log.error(`Low-visits reminder analytics failed for ${candidate.raffleId}`, err)
      }
    }
  }

  if (skippedUnknownVisitors > 0) {
    log.warn(
      `Low-visits reminder withheld ${skippedUnknownVisitors} raffle(s) because visit counts are unavailable.`,
    )
  }

  return { ok: true, examined: candidates.length, sent, skippedUnknownVisitors }
}
