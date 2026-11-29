'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import { Card } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { getTenantUrl } from '@/lib/constants'
import type { OrgPlan } from '@/lib/constants'
import { cn } from '@/lib/utils'
import {
  Building2,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Ticket,
  Users,
  Wallet,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

const ResumenCharts = dynamic(
  () => import('@/components/superadmin/ResumenCharts').then((mod) => mod.ResumenCharts),
  {
    ssr: false,
    loading: () => (
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="h-80 xl:col-span-2" />
        <Card className="h-80" />
      </div>
    ),
  }
)

const PLAN_LABEL: Record<OrgPlan, string> = {
  free: 'Gratis',
  plus: 'Plus',
  unlimited: 'Ilimitado',
}

const RAFFLE_STATUS = [
  { key: 'active' as const, label: 'Activas', bar: 'bg-[#1976D2]', href: '/superadmin/raffles?status=active&verification=all' },
  { key: 'draft' as const, label: 'Borrador', bar: 'bg-slate-400', href: '/superadmin/raffles?status=draft&verification=all' },
  { key: 'ended' as const, label: 'Finalizadas', bar: 'bg-emerald-500', href: '/superadmin/raffles?status=ended&verification=all' },
  { key: 'cancelled' as const, label: 'Canceladas', bar: 'bg-red-400', href: '/superadmin/raffles?status=cancelled&verification=all' },
]

interface DayPoint {
  day: string
  tickets: number
  confirmed: number
  pending: number
  revenue: number
  signups: number
}

interface Stats {
  users: number
  orgs: number
  orgsNewMonth: number
  orgsOnboardingOpen: number
  customDomains: number
  plans: Record<OrgPlan, number>
  raffles: {
    total: number
    active: number
    draft: number
    ended: number
    cancelled: number
    verificationPending: number
  }
  purchases: {
    pending: number
    pendingMonth: number
    confirmedMonth: number
    rejectedMonth: number
    ticketsMonth: number
    confirmedTicketsMonth: number
    revenueMonth: number
  }
  tickets: {
    reserved: number
    sold: number
  }
  series: DayPoint[]
  topOrgs: Array<{
    id: string
    name: string
    slug: string
    tickets: number
    revenue: number
    pending: number
  }>
  truncated: boolean
}

function formatNumber(value: number) {
  return value.toLocaleString('es-DO')
}

function formatMoney(value: number) {
  return new Intl.NumberFormat('es-DO', {
    style: 'currency',
    currency: 'DOP',
    maximumFractionDigits: value % 1 === 0 ? 0 : 2,
  }).format(value)
}

function monthName(day: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!match) return 'este mes'
  const date = new Date(Number(match[1]), Number(match[2]) - 1, 1)
  const label = date.toLocaleDateString('es-DO', { month: 'long' })
  return label.charAt(0).toUpperCase() + label.slice(1)
}

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  color,
  href,
  loading,
}: {
  label: string
  value: string
  hint?: string
  icon: LucideIcon
  color: string
  href?: string
  loading: boolean
}) {
  const body = (
    <Card className={cn('h-full p-5', href && 'hover:shadow-md transition-shadow')}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#0B2447] sm:text-3xl">{loading ? '—' : value}</p>
          {hint && <p className="mt-1 text-xs text-muted-foreground">{loading ? ' ' : hint}</p>}
        </div>
        <Icon className={cn('h-8 w-8 opacity-80', color)} />
      </div>
    </Card>
  )
  if (!href) return body
  return <Link href={href}>{body}</Link>
}

export default function SuperadminDashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/platform/superadmin/stats')
      .then((response) => response.json())
      .then((json) => {
        if (json.success) setStats(json.data)
        else setError(json.error || 'No se pudo cargar el resumen')
      })
      .catch(() => setError('No se pudo cargar el resumen'))
      .finally(() => setLoading(false))
  }, [])

  const today = stats?.series[stats.series.length - 1]
  const yesterday = stats?.series[stats.series.length - 2]
  const dayDelta = today && yesterday ? today.tickets - yesterday.tickets : null
  const dayHint =
    today && dayDelta != null
      ? `Hoy ${formatNumber(today.tickets)} · ${
          dayDelta === 0 ? 'igual que ayer' : `${dayDelta > 0 ? '+' : ''}${formatNumber(dayDelta)} vs ayer`
        }`
      : undefined
  const periodLabel = today ? monthName(today.day) : 'Este mes'
  const pendingTicketsMonth = Math.max(
    0,
    (stats?.purchases.ticketsMonth ?? 0) - (stats?.purchases.confirmedTicketsMonth ?? 0)
  )
  const raffleMax = Math.max(1, ...(RAFFLE_STATUS.map((item) => stats?.raffles[item.key] ?? 0)))
  const planTotal = Math.max(1, stats?.orgs ?? 0)

  const cards = [
    {
      label: 'Rifas activas',
      value: formatNumber(stats?.raffles.active ?? 0),
      hint: stats ? `${formatNumber(stats.raffles.total)} en total` : undefined,
      icon: Ticket,
      color: 'text-blue-600',
      href: '/superadmin/raffles?status=active&verification=all',
    },
    {
      label: `Boletos enviados · ${periodLabel}`,
      value: formatNumber(stats?.purchases.ticketsMonth ?? 0),
      hint: dayHint,
      icon: Ticket,
      color: 'text-amber-600',
    },
    {
      label: 'Compras pendientes',
      value: formatNumber(stats?.purchases.pending ?? 0),
      hint: 'En toda la plataforma',
      icon: Clock,
      color: 'text-amber-600',
    },
    {
      label: `Monto confirmado · ${periodLabel}`,
      value: formatMoney(stats?.purchases.revenueMonth ?? 0),
      hint: stats
        ? `${formatNumber(stats.purchases.confirmedMonth)} compras`
        : undefined,
      icon: Wallet,
      color: 'text-emerald-600',
    },
    {
      label: 'Usuarios',
      value: formatNumber(stats?.users ?? 0),
      icon: Users,
      color: 'text-blue-600',
      href: '/superadmin/users',
    },
    {
      label: 'Organizaciones',
      value: formatNumber(stats?.orgs ?? 0),
      hint: stats
        ? [
            `${formatNumber(stats.orgsNewMonth)} nuevas este mes`,
            stats.customDomains > 0 ? `${formatNumber(stats.customDomains)} con dominio` : null,
            stats.orgsOnboardingOpen > 0
              ? `${formatNumber(stats.orgsOnboardingOpen)} sin terminar el registro`
              : null,
          ]
            .filter(Boolean)
            .join(' · ')
        : undefined,
      icon: Building2,
      color: 'text-purple-600',
      href: '/superadmin/orgs',
    },
    {
      label: 'Boletos vendidos',
      value: formatNumber(stats?.tickets.sold ?? 0),
      hint: 'Ya confirmados',
      icon: CheckCircle2,
      color: 'text-green-600',
    },
    {
      label: 'Boletos reservados',
      value: formatNumber(stats?.tickets.reserved ?? 0),
      hint: 'Compras sin confirmar',
      icon: Clock,
      color: 'text-purple-600',
    },
  ]

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-[#0B2447]">Superadmin</h1>
        <p className="text-muted-foreground">
          Actividad de la plataforma en hora de Santo Domingo
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {(stats?.raffles.verificationPending ?? 0) > 0 && (
        <Link href="/superadmin/raffles?verification=pending&status=all" className="block">
          <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <span className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              {formatNumber(stats?.raffles.verificationPending ?? 0)} rifas esperan verificación
            </span>
            <span className="font-medium">Revisar</span>
          </div>
        </Link>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <StatCard key={card.label} {...card} loading={loading} />
        ))}
      </div>

      {stats && <ResumenCharts series={stats.series} />}
      {stats?.truncated && (
        <p className="text-sm text-amber-800">
          El período tiene más compras de las que se pudieron resumir. Los totales del mes pueden quedar cortos.
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-4 font-semibold text-[#0B2447]">Rifas</h2>
          <div className="space-y-3">
            {RAFFLE_STATUS.map((item) => {
              const value = stats?.raffles[item.key] ?? 0
              return (
                <Link key={item.key} href={item.href} className="block group">
                  <div className="mb-1 flex items-center justify-between text-sm">
                    <span className="text-muted-foreground group-hover:text-[#0B2447]">{item.label}</span>
                    <span className="font-medium tabular-nums text-[#0B2447]">
                      {loading ? '—' : formatNumber(value)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={cn('h-full rounded-full', item.bar)}
                      style={{ width: loading ? '0%' : `${Math.round((value / raffleMax) * 100)}%` }}
                    />
                  </div>
                </Link>
              )
            })}
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="font-semibold text-[#0B2447]">Compras de {periodLabel.toLowerCase()}</h2>
          <p className="mb-4 text-sm text-muted-foreground">Enviadas durante el mes</p>
          <div className="space-y-3">
            {[
              {
                label: 'Pendientes',
                value: loading
                  ? '—'
                  : `${formatNumber(stats?.purchases.pendingMonth ?? 0)} compras · ${formatNumber(pendingTicketsMonth)} boletos`,
              },
              {
                label: 'Confirmadas',
                value: loading
                  ? '—'
                  : `${formatNumber(stats?.purchases.confirmedMonth ?? 0)} compras · ${formatNumber(stats?.purchases.confirmedTicketsMonth ?? 0)} boletos`,
              },
              {
                label: 'Rechazadas',
                value: loading ? '—' : `${formatNumber(stats?.purchases.rejectedMonth ?? 0)} compras`,
              },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-3 rounded-lg border bg-slate-50 px-4 py-3">
                <span className="text-sm text-muted-foreground">{row.label}</span>
                <span className="text-sm font-medium text-[#0B2447] text-right">{row.value}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="p-5 lg:col-span-2">
          <h2 className="mb-4 font-semibold text-[#0B2447]">Planes</h2>
          <div className="space-y-3">
            {(['free', 'plus', 'unlimited'] as OrgPlan[]).map((plan) => {
              const value = stats?.plans[plan] ?? 0
              return (
                <div key={plan}>
                  <div className="mb-1 flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">{PLAN_LABEL[plan]}</span>
                    <span className="font-medium tabular-nums text-[#0B2447]">
                      {loading ? '—' : formatNumber(value)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0B2447]"
                      style={{ width: loading ? '0%' : `${Math.round((value / planTotal) * 100)}%` }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </Card>

        <Card className="p-5 lg:col-span-3">
          <h2 className="font-semibold text-[#0B2447]">Organizaciones con más boletos</h2>
          <p className="mb-4 text-sm text-muted-foreground">{periodLabel} · pendientes y confirmados</p>
          {!loading && (stats?.topOrgs.length ?? 0) === 0 ? (
            <p className="text-sm text-muted-foreground">Todavía no hay boletos este mes.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Organización</TableHead>
                  <TableHead className="text-right">Boletos</TableHead>
                  <TableHead className="text-right">Confirmado</TableHead>
                  <TableHead className="text-right">Pendientes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(stats?.topOrgs ?? []).map((org) => (
                  <TableRow key={org.id}>
                    <TableCell>
                      {org.slug ? (
                        <a
                          href={getTenantUrl(org.slug, '/admin')}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-[#0B2447] hover:underline"
                        >
                          {org.name}
                        </a>
                      ) : (
                        <span className="font-medium text-[#0B2447]">{org.name}</span>
                      )}
                      {org.slug && <p className="text-xs text-muted-foreground">{org.slug}</p>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatNumber(org.tickets)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(org.revenue)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatNumber(org.pending)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>
    </div>
  )
}
