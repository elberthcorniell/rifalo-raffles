export const TICKET_RANGE_BATCH_SIZE = 2000
export const MAX_RAFFLE_TICKETS = 100000

export const TICKETS_GENERATING_BUYER_COPY =
  'Los boletos se están creando. Intenta de nuevo en un momento.'
export const TICKETS_FAILED_BUYER_COPY =
  'Los boletos de esta rifa aún no están listos. Intenta más tarde.'

export type TicketsStatus = 'generating' | 'ready' | 'failed'

export type TicketGenerationRow = {
  tickets_status?: string | null
  tickets_target?: number | null
  tickets_generated?: number | null
  tickets_gen_start?: number | null
  tickets_gen_end?: number | null
  tickets_gen_next?: number | null
  tickets_gen_attempts?: number | null
  tickets_gen_heartbeat_at?: string | null
}

export function ticketsAreReady(status: unknown): boolean {
  return status == null || status === '' || status === 'ready'
}

export function ticketsBuyerCopy(status: unknown): string | null {
  if (status === 'generating') return TICKETS_GENERATING_BUYER_COPY
  if (status === 'failed') return TICKETS_FAILED_BUYER_COPY
  return null
}

export function ticketGenerationMessage(row: {
  ticketsStatus?: string | null
  ticketsGenerated?: number | null
  ticketsTarget?: number | null
}): string | null {
  if (row.ticketsStatus === 'failed') {
    return 'No se pudieron crear los boletos.'
  }
  if (row.ticketsStatus !== 'generating') return null
  const generated = row.ticketsGenerated ?? 0
  const target = row.ticketsTarget ?? 0
  if (target > 0) {
    return `Creando boletos… ${generated.toLocaleString('es-DO')} / ${target.toLocaleString('es-DO')}`
  }
  return 'Creando boletos…'
}

export function ticketGenerationProgress(row: TicketGenerationRow): {
  ticketsStatus: TicketsStatus
  ticketsGenerated: number
  ticketsTarget: number
} {
  const status =
    row.tickets_status === 'generating' || row.tickets_status === 'failed'
      ? row.tickets_status
      : 'ready'
  return {
    ticketsStatus: status,
    ticketsGenerated: Math.max(0, Number(row.tickets_generated) || 0),
    ticketsTarget: Math.max(0, Number(row.tickets_target) || 0),
  }
}
