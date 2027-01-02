'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Eye, Receipt, ShoppingCart } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { adminBillingUpgradePath } from '@/lib/billing'

export type RaffleStatsView = {
  views: number | null
  paymentsStarted: number | null
  paymentsSent: number
  analyticsAvailable: boolean
}

function formatStat(value: number | null | undefined, loading: boolean) {
  if (loading) return '—'
  if (value == null) return '—'
  return value.toLocaleString('es-DO')
}

export function RaffleStatsUpgradeHint() {
  return (
    <p className="text-sm text-muted-foreground">
      Las estadísticas de esta rifa están en Plus e Ilimitado.{' '}
      <Link
        href={adminBillingUpgradePath('plus')}
        className="font-medium text-[#1976D2] underline-offset-2 hover:underline"
      >
        Mejorar plan
      </Link>
    </p>
  )
}

export function RaffleStatsCards({
  stats,
  loading,
}: {
  stats: RaffleStatsView | null
  loading: boolean
}) {
  const cards = [
    {
      label: 'Vistas',
      hint: 'Página pública de la rifa',
      value: stats?.views ?? null,
      icon: Eye,
    },
    {
      label: 'Pagos iniciados',
      hint: 'Tocaron Comprar Boletos',
      value: stats?.paymentsStarted ?? null,
      icon: ShoppingCart,
    },
    {
      label: 'Pagos enviados',
      hint: 'Subieron el comprobante',
      value: stats?.paymentsSent ?? null,
      icon: Receipt,
    },
  ]

  return (
    <section className="space-y-3" aria-labelledby="raffle-stats-heading">
      <div>
        <h2 id="raffle-stats-heading" className="text-base font-semibold text-[#0B2447]">
          Estadísticas
        </h2>
        <p className="text-sm text-muted-foreground">Desde que se creó la rifa.</p>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {cards.map((card) => {
          const Icon = card.icon
          return (
            <Card key={card.label} className="p-3 sm:p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] leading-tight text-muted-foreground sm:text-sm">
                  {card.label}
                </p>
                <Icon className="hidden h-4 w-4 shrink-0 text-[#1976D2] sm:block" aria-hidden="true" />
              </div>
              <p className="mt-1 text-xl font-bold text-[#0B2447] sm:text-2xl">
                {formatStat(card.value, loading)}
              </p>
              <p className="mt-1 hidden text-xs text-muted-foreground sm:block">{card.hint}</p>
            </Card>
          )
        })}
      </div>
      {!loading && stats && !stats.analyticsAvailable ? (
        <p className="text-xs text-muted-foreground">
          Las vistas y los pagos iniciados no están disponibles ahora. Los pagos enviados sí se
          cuentan.
        </p>
      ) : null}
    </section>
  )
}

export default function RaffleStatsPanel({ raffleId }: { raffleId: string }) {
  const [stats, setStats] = useState<RaffleStatsView | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    setLoading(true)
    fetch(`/api/admin/raffles/${raffleId}/stats`)
      .then((res) => res.json())
      .then((json) => {
        if (!active) return
        if (json.success) setStats(json.data)
        else setStats(null)
      })
      .catch(() => {
        if (active) setStats(null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [raffleId])

  if (!loading && !stats) {
    return (
      <p className="text-sm text-muted-foreground">No se pudieron cargar las estadísticas.</p>
    )
  }

  return <RaffleStatsCards stats={stats} loading={loading} />
}
