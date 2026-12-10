'use client'

import { MessageCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { captureClientEvent } from '@/lib/explore-analytics'
import {
  PUBLISH_SHARE_BODY,
  PUBLISH_SHARE_BUTTON,
  PUBLISH_SHARE_TITLE,
  whatsappRaffleShareUrl,
} from '@/lib/raffle-share'

export function PublishShareStep({
  prize,
  raffleUrl,
  raffleId,
  orgId,
}: {
  prize: string
  raffleUrl: string
  raffleId: string
  orgId: string
}) {
  const href = raffleUrl ? whatsappRaffleShareUrl({ prize, raffleUrl }) : ''

  return (
    <div className="space-y-4 text-center">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-[#111111]">{PUBLISH_SHARE_TITLE}</h1>
        <p className="text-sm text-muted-foreground">{PUBLISH_SHARE_BODY}</p>
      </div>
      {href ? (
        <Button asChild className="w-full bg-[#25D366] hover:bg-[#1ebe5d]">
          <a
            href={href}
            target="_blank"
            rel="noreferrer"
            onClick={() => {
              if (!raffleId || !orgId) return
              captureClientEvent('raffle_share_clicked', {
                raffle_id: raffleId,
                org_id: orgId,
                channel: 'whatsapp',
                placement: 'publish_step',
              })
            }}
          >
            <MessageCircle className="h-4 w-4 mr-2" />
            {PUBLISH_SHARE_BUTTON}
          </a>
        </Button>
      ) : null}
    </div>
  )
}
