import { getTenantUrl } from '@/lib/constants'
import { normalizeCustomDomain } from '@/lib/custom-domain'
import { whatsappShareUrl } from '@/lib/emails/welcome-template'

export const PUBLISH_SHARE_TITLE = 'Tu rifa ya está publicada. Ahora mándala.'
export const PUBLISH_SHARE_BODY =
  'Las rifas que venden son las que la gente ve. Mándale el link uno a uno a 10 personas que te conocen.'
export const PUBLISH_SHARE_BUTTON = 'Compartir por WhatsApp'

export const WHATSAPP_SHARE_UTM_SOURCE = 'whatsapp'
export const WHATSAPP_SHARE_UTM_MEDIUM = 'share'
export const LOW_VISITS_UTM_CAMPAIGN = 'low_visits_24h'

/** First token of a person's name. Org names and mailbox local-parts are not names. */
export function organizerGivenName(...values: Array<string | null | undefined>): string | null {
  for (const value of values) {
    const token = (value || '').trim().split(/\s+/)[0] || ''
    if (token.length < 2 || token.length > 40) continue
    if (/[@\d]/.test(token)) continue
    return token
  }
  return null
}

export function rafflePublicUrl(input: {
  slug: string
  raffleId: string
  customDomain?: string | null
}): string {
  const path = `/raffles/${input.raffleId}`
  const custom = normalizeCustomDomain(input.customDomain)
  if (custom) return `https://${custom}${path}`
  return getTenantUrl(input.slug, path)
}

export function withShareUtms(url: string, campaign?: string | null): string {
  const next = new URL(url)
  next.searchParams.set('utm_source', WHATSAPP_SHARE_UTM_SOURCE)
  next.searchParams.set('utm_medium', WHATSAPP_SHARE_UTM_MEDIUM)
  if (campaign) next.searchParams.set('utm_campaign', campaign)
  return next.toString()
}

export function whatsappRaffleMessage(prize: string, link: string): string {
  const title = prize.replace(/\s+/g, ' ').trim() || 'un premio'
  return `¡Hola! Estoy haciendo una rifa de ${title}. Aquí ves el premio y compras tu boleto: ${link}`
}

export function whatsappRaffleShareUrl(input: {
  prize: string
  raffleUrl: string
  campaign?: string | null
}): string {
  return whatsappShareUrl(whatsappRaffleMessage(input.prize, withShareUtms(input.raffleUrl, input.campaign)))
}
