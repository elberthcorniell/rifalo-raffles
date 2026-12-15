export type HeroCopy = {
  title: string
  subtitle: string
}

export const DEFAULT_HERO_COPY: HeroCopy = {
  title: 'Gana dinero extra: crea tu rifa y empieza a vender boletos hoy.',
  subtitle:
    'Tus participantes compran, suben el comprobante y reciben su número al azar. El dinero va directo a tu cuenta.',
}

const CAMPAIGNS = new Set(['rifalo_manual_v3', 'rifalo_motion_v1', 'rifalo_manual_v4'])

const COPY_2A: HeroCopy = {
  title: 'Dueño de negocio: tu rifa con tu logo, no en un chat.',
  subtitle:
    'Tus clientes compran en una página con tu nombre y tus colores, y pagan por transferencia directo a la cuenta del negocio.',
}

const COPY_3A: HeroCopy = {
  title: 'Fundación: que todo el dinero de la rifa se vea claro.',
  subtitle:
    'La gente transfiere directo a la cuenta de la organización. Rifalo no recibe ese dinero. Ustedes ven los boletos vendidos, los pagos pendientes y los aprobados en un solo panel.',
}

const COPY_4A: HeroCopy = {
  title: '¿Tienes algo que vender pero está muy caro pa\' venderlo de una vez? Rífalo.',
  subtitle: 'Divide la venta en boletos y compártelos con tu gente.',
}

const COPY_5A: HeroCopy = {
  title: 'Haz tu rifa y cobra a tu cuenta',
  subtitle:
    'Armas tu página con tu marca, tu gente te compra los boletos y te pagan por transferencia directo a tu cuenta. Tu primera rifa es gratis, sin tarjeta.',
}

const COPY_5B: HeroCopy = {
  title: '¿Tienes algo que vender pero está muy caro? Rífalo entre tu gente',
  subtitle:
    'No esperes a un solo comprador. Tu gente te compra los boletos en tu página y te pagan a tu cuenta.',
}

/** Copy keyed by utm_content, only when utm_campaign is accepted. */
const COPY_BY_CONTENT: Record<string, HeroCopy> = {
  '1A': {
    title: 'Influencer: tus DMs no son una caja registradora.',
    subtitle:
      'Pon un link en tu bio. Tus seguidores compran, suben el comprobante y reciben su número. Tú solo apruebas los pagos.',
  },
  '1C': {
    title: 'Influencer: que nadie diga que tu rifa está arreglada.',
    subtitle:
      'Tú no escoges los números. El sistema los asigna al azar y cada seguidor los consulta cuando quiera con su WhatsApp.',
  },
  '1D': {
    title: '¿Buscando un dinero extra? Haz una rifa.',
    subtitle:
      'Crea tu rifa desde el celular, sin programador. Vende los boletos con tu propio link.',
  },
  '2A': COPY_2A,
  '2A-M1': COPY_2A,
  '2A-M2': COPY_2A,
  '3A': COPY_3A,
  '3A-M1': COPY_3A,
  '4A-S1': COPY_4A,
  '4A-M1': COPY_4A,
}

/** v4 pairs only. Other campaigns and any other content stay on the default. */
const COPY_BY_V4_CONTENT: Record<string, HeroCopy> = {
  '5A-S1': COPY_5A,
  '5B-S1': COPY_5B,
}

function firstParam(value: string | string[] | null | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value
  return typeof raw === 'string' ? raw.trim() : ''
}

/** Match utm_campaign and utm_content together. Content alone is not enough. */
export function heroCopyForUtms(
  campaign: string | string[] | null | undefined,
  content: string | string[] | null | undefined,
): HeroCopy {
  const campaignValue = firstParam(campaign)
  const contentValue = firstParam(content)
  if (!CAMPAIGNS.has(campaignValue)) return DEFAULT_HERO_COPY
  if (campaignValue === 'rifalo_manual_v4') {
    return COPY_BY_V4_CONTENT[contentValue] ?? DEFAULT_HERO_COPY
  }
  return COPY_BY_CONTENT[contentValue] ?? DEFAULT_HERO_COPY
}
