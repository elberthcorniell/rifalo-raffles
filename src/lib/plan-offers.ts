import { PLAN_LIMITS, PLAN_PRICES, type OrgPlan } from '@/lib/constants'

/** Approved copy groups thousands with a comma (50,000). */
export function formatTicketCount(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

const freeTickets = PLAN_LIMITS.free
const plusTickets = PLAN_LIMITS.plus

if (freeTickets == null || plusTickets == null) {
  throw new Error('Free and Plus plans need a monthly ticket limit')
}

export const BLESSED_NUMBERS_FEATURE =
  'Números bendecidos: premios extra en números especiales que hacen que la gente compre antes'

export type PlanOffer = {
  id: OrgPlan
  name: string
  price: number
  ticketLimit: number | null
  features: readonly string[]
}

export const PLAN_OFFERS: Record<OrgPlan, PlanOffer> = {
  free: {
    id: 'free',
    name: 'Gratis',
    price: PLAN_PRICES.free,
    ticketLimit: PLAN_LIMITS.free,
    features: [
      `Tus primeros ${formatTicketCount(freeTickets)} boletos del mes, gratis`,
      'Tu página para vender, con tu marca',
      'Cobros por transferencia a tu cuenta',
      'Ves rifas, compras pendientes y boletos vendidos',
    ],
  },
  plus: {
    id: 'plus',
    name: 'Plus',
    price: PLAN_PRICES.plus,
    ticketLimit: PLAN_LIMITS.plus,
    features: [
      `Tu rifa no se frena a los ${formatTicketCount(freeTickets)} boletos: vende hasta ${formatTicketCount(plusTickets)} al mes`,
      BLESSED_NUMBERS_FEATURE,
    ],
  },
  unlimited: {
    id: 'unlimited',
    name: 'Ilimitado',
    price: PLAN_PRICES.unlimited,
    ticketLimit: PLAN_LIMITS.unlimited,
    features: [
      'Vende todos los boletos que tu gente quiera, sin tope',
      'Tu rifa en tu propia página web (rifastunombre.com), como la rifa que más ha vendido en Rifalo',
      'Ve qué anuncio de Facebook e Instagram te trae cada venta',
      'Tu equipo te ayuda a aprobar comprobantes',
      'Ve cuánto vendes cada día',
      BLESSED_NUMBERS_FEATURE,
    ],
  },
}

export const PLAN_OFFER_LIST: readonly PlanOffer[] = [
  PLAN_OFFERS.free,
  PLAN_OFFERS.plus,
  PLAN_OFFERS.unlimited,
]

export const PAID_PLAN_OFFERS: readonly PlanOffer[] = [
  PLAN_OFFERS.plus,
  PLAN_OFFERS.unlimited,
]

export function planOffer(id: OrgPlan): PlanOffer {
  return PLAN_OFFERS[id]
}
