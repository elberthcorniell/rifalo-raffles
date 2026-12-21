'use client'

import { useEffect } from 'react'
import { trackMetaStartTrial } from '@/lib/meta-browser'

const started = new Set<string>()
const SESSION_ID_RE = /^cs_[A-Za-z0-9_]{10,200}$/

/** Fires StartTrial once the server confirms the Stripe subscription is trialing. */
export function TrialStartPixel({
  confirmPath = '/api/admin/billing/trial',
}: {
  confirmPath?: string
}) {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const sessionId = params.get('session_id') || ''
    const success = params.get('checkout') === 'success' || params.get('trial') === 'success'
    if (!success || !SESSION_ID_RE.test(sessionId) || started.has(sessionId)) return
    started.add(sessionId)

    void (async () => {
      try {
        const res = await fetch(`${confirmPath}?session_id=${encodeURIComponent(sessionId)}`)
        const json = await res.json()
        const trial = json?.data?.trial
        if (!json?.success || !trial?.eventId) return
        trackMetaStartTrial({
          eventId: String(trial.eventId),
          value: Number(trial.value),
          contentIds: Array.isArray(trial.contentIds) ? trial.contentIds.map(String) : [],
          contentName: String(trial.contentName || ''),
        })
      } catch {
        started.delete(sessionId)
      }
    })()
  }, [confirmPath])

  return null
}
