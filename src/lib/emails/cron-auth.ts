import { timingSafeEqual } from 'node:crypto'

/** Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. Missing secret fails closed. */
export function cronAuthorized(
  authorization: string | null,
  secret: string | null | undefined,
): boolean {
  const expected = secret?.trim()
  if (!expected) return false
  const actual = Buffer.from(authorization ?? '')
  const wanted = Buffer.from(`Bearer ${expected}`)
  return actual.length === wanted.length && timingSafeEqual(actual, wanted)
}
