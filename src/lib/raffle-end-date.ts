export const PAST_END_DATE_ERROR = 'La fecha de cierre no puede estar en el pasado.'

/**
 * Empty dates stay allowed. A real instant earlier than now is rejected.
 * `now` is injectable so the comparison can be tested without a clock.
 */
export function pastEndDateError(value: unknown, now = Date.now()): string | null {
  if (typeof value !== 'string') return null
  const raw = value.trim()
  if (!raw) return null
  const time = Date.parse(raw)
  if (Number.isNaN(time)) return null
  if (time < now) return PAST_END_DATE_ERROR
  return null
}
