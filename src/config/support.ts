import { whatsappWaMeUrl } from '@/lib/whatsapp'

/** WhatsApp de soporte de Rifalo. Dígitos con código de país: +1 917 563 6346. */
export const RIFALO_SUPPORT_WHATSAPP = '19175636346'

const RIFALO_SUPPORT_WHATSAPP_TEXT = 'Hola, necesito ayuda con mi rifa en Rifalo'

export function rifaloSupportWhatsappUrl(): string {
  return `${whatsappWaMeUrl(RIFALO_SUPPORT_WHATSAPP)}?text=${encodeURIComponent(RIFALO_SUPPORT_WHATSAPP_TEXT)}`
}
