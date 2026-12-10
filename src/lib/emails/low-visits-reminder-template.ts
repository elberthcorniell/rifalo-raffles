import { renderSimpleEmail, type SimpleEmailContent } from '@/lib/emails/layout'
import {
  LOW_VISITS_UTM_CAMPAIGN,
  whatsappRaffleShareUrl,
} from '@/lib/raffle-share'

export const LOW_VISITS_SUBJECT = 'Tu rifa todavía no tiene visitas. Vamos a ponerla a correr.'
export const LOW_VISITS_PREHEADER = 'Nadie compra lo que no ve. Esto lo arreglas hoy en 5 minutos.'
export const LOW_VISITS_BUTTON = 'Compartir mi rifa por WhatsApp'

export function lowVisitsBody(firstName: string | null | undefined, raffleTitle: string): string {
  const title = raffleTitle.replace(/\s+/g, ' ').trim().slice(0, 120) || 'tu rifa'
  const hello = firstName?.trim() ? `Hola ${firstName.trim()}, tu rifa` : 'Hola, tu rifa'
  return `${hello} ${title} lleva un día publicada y casi nadie la ha visto. Nadie compra lo que no ve. Vamos a ponerla a correr: mándale el link hoy a 10 personas de tu WhatsApp, una por una.`
}

export function buildLowVisitsReminderEmail(input: {
  firstName?: string | null
  raffleTitle: string
  raffleUrl: string
  unsubscribeUrl?: string | null
}): SimpleEmailContent {
  const shareUrl = whatsappRaffleShareUrl({
    prize: input.raffleTitle,
    raffleUrl: input.raffleUrl,
    campaign: LOW_VISITS_UTM_CAMPAIGN,
  })

  return renderSimpleEmail({
    subject: LOW_VISITS_SUBJECT,
    preheader: LOW_VISITS_PREHEADER,
    heading: LOW_VISITS_SUBJECT,
    salutation: null,
    paragraphs: [lowVisitsBody(input.firstName, input.raffleTitle)],
    actionHref: shareUrl,
    actionLabel: LOW_VISITS_BUTTON,
    footerHref: input.unsubscribeUrl,
    footerLabel: input.unsubscribeUrl ? 'Date de baja' : null,
  })
}
