'use client'

import { useEffect, useState } from 'react'
import { CreditCard, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatPaymentRetryDate, isFailedPaymentStatus } from '@/lib/billing'

export function FailedPaymentBanner() {
  const [visible, setVisible] = useState(false)
  const [retryDate, setRetryDate] = useState<string | null>(null)
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/admin/billing')
      .then((res) => res.json())
      .then((json) => {
        if (!json.success || !isFailedPaymentStatus(json.data?.stripeSubscriptionStatus)) return
        setVisible(true)
        setRetryDate(formatPaymentRetryDate(json.data?.nextPaymentAttempt))
      })
      .catch(() => {})
  }, [])

  const openPortal = async () => {
    setOpening(true)
    setError(null)
    try {
      const res = await fetch('/api/admin/billing/portal', { method: 'POST' })
      const json = await res.json()
      if (!json.success || !json.data?.url) {
        setError(json.error || 'No se pudo abrir el portal')
        return
      }
      window.location.href = json.data.url
    } catch {
      setError('Error al abrir el portal de Stripe')
    } finally {
      setOpening(false)
    }
  }

  if (!visible) return null

  return (
    <div
      role="alert"
      className="mb-6 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-[#0B2447] shadow-sm flex flex-wrap items-center justify-between gap-3"
    >
      <div className="min-w-0">
        <p className="font-medium">No pudimos cobrar tu suscripción.</p>
        <p className="mt-0.5 text-slate-600">Actualiza tu tarjeta para completar el pago.</p>
        {retryDate && (
          <p className="mt-1 text-slate-500">Próximo reintento: {retryDate}</p>
        )}
        {error && <p className="mt-1 text-red-700">{error}</p>}
      </div>
      <Button
        size="sm"
        className="bg-[#1976D2] hover:bg-[#1565C0]"
        onClick={openPortal}
        disabled={opening}
      >
        {opening ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <CreditCard className="h-4 w-4" />
        )}
        Actualizar tarjeta
      </Button>
    </div>
  )
}
