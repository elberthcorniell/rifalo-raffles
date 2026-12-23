'use client'

import { Button } from '@/components/ui/button'
import { ticketGenerationMessage } from '@/lib/ticket-generation-status'
import type { Raffle } from '@/types/raffle'

export { ticketGenerationMessage }

export default function TicketGenerationNotice({
  raffle,
  onRetry,
  retrying = false,
}: {
  raffle: Pick<Raffle, 'ticketsStatus' | 'ticketsGenerated' | 'ticketsTarget'>
  onRetry?: () => void
  retrying?: boolean
}) {
  const message = ticketGenerationMessage(raffle)
  if (!message) return null

  return (
    <div className="rounded-md border bg-slate-50 px-3 py-3 text-sm text-muted-foreground">
      <p>{message}</p>
      {raffle.ticketsStatus === 'failed' && onRetry ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-2"
          onClick={onRetry}
          disabled={retrying}
        >
          Reintentar
        </Button>
      ) : null}
    </div>
  )
}
