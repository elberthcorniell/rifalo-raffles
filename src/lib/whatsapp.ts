/** E.164: leading + and 8–15 digits, no formatting. */
const E164 = /^\+[1-9]\d{7,14}$/
const DO_NATIONAL = /^(809|829|849)\d{7}$/
const DO_E164_DIGITS = /^1(809|829|849)\d{7}$/

/** Don't ask again for about a week after "Ahora no". */
export const WHATSAPP_PROMPT_DISMISS_MS = 7 * 24 * 60 * 60 * 1000

/**
 * Normalize a WhatsApp number to E.164.
 * Dominican mobiles (809 / 829 / 849) are accepted without a country code
 * and stored as +1. Any other country needs an explicit + or 00 prefix.
 */
export function normalizeWhatsappE164(input: string | null | undefined): string | null {
  if (!input) return null
  const trimmed = input.trim()
  if (!trimmed) return null

  const hadInternationalPrefix = trimmed.startsWith('+') || trimmed.startsWith('00')
  let digits = trimmed.replace(/\D/g, '')
  if (digits.startsWith('00')) digits = digits.slice(2)
  digits = digits.replace(/^0+/, '')
  if (!digits) return null

  if (DO_NATIONAL.test(digits)) digits = `1${digits}`

  if (DO_E164_DIGITS.test(digits)) return `+${digits}`

  if (!hadInternationalPrefix) return null
  if (digits.length < 8 || digits.length > 15) return null
  if (!/^[1-9]\d+$/.test(digits)) return null
  // NANP country code 1 is exactly 11 digits.
  if (digits.startsWith('1') && digits.length !== 11) return null

  const normalized = `+${digits}`
  return E164.test(normalized) ? normalized : null
}

export function formatWhatsappDisplay(e164: string): string {
  const digits = e164.replace(/\D/g, '')
  const dom = digits.match(/^1(809|829|849)(\d{3})(\d{4})$/)
  if (dom) return `+1 ${dom[1]} ${dom[2]} ${dom[3]}`
  return e164.startsWith('+') ? e164 : `+${digits}`
}

export function whatsappWaMeUrl(e164: string): string {
  return `https://wa.me/${e164.replace(/\D/g, '')}`
}

export function whatsappPromptDismissed(
  storedAt: number | null | undefined,
  now = Date.now()
): boolean {
  if (storedAt == null || !Number.isFinite(storedAt)) return false
  return now - storedAt < WHATSAPP_PROMPT_DISMISS_MS
}

export function whatsappDismissStorageKey(userId: string): string {
  return `rifalo:whatsapp-help-dismissed:${userId}`
}
