'use client'

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { Card } from '@/components/ui/card'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  ChartLegend,
  ChartLegendContent,
  type ChartConfig,
} from '@/components/ui/chart'

export interface DayPoint {
  day: string
  tickets: number
  confirmed: number
  pending: number
  revenue: number
  signups: number
}

const ticketConfig = {
  confirmed: { label: 'Confirmados', color: '#1976D2' },
  pending: { label: 'Pendientes', color: '#f59e0b' },
} satisfies ChartConfig

const signupConfig = {
  signups: { label: 'Organizaciones', color: '#0B2447' },
} satisfies ChartConfig

function formatDay(day: string, withWeekday = false) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day)
  if (!match) return day
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return date.toLocaleDateString('es-DO', {
    day: 'numeric',
    month: 'short',
    ...(withWeekday ? { weekday: 'short' } : {}),
  })
}

function formatCount(value: unknown) {
  return Number(value || 0).toLocaleString('es-DO')
}

export function ResumenCharts({ series }: { series: DayPoint[] }) {
  const ticketsTotal = series.reduce((sum, point) => sum + point.tickets, 0)
  const signupsTotal = series.reduce((sum, point) => sum + point.signups, 0)

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card className="p-5 xl:col-span-2">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="font-semibold text-[#0B2447]">Boletos por día</h2>
            <p className="text-sm text-muted-foreground">
              Últimos 30 días · pendientes y confirmados
            </p>
          </div>
          <p className="text-sm font-medium text-[#0B2447]">
            {ticketsTotal.toLocaleString('es-DO')} boletos
          </p>
        </div>
        <ChartContainer config={ticketConfig} className="aspect-auto h-64 w-full">
          <BarChart data={series} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
            <CartesianGrid vertical={false} />
            <XAxis
              dataKey="day"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              minTickGap={24}
              tickFormatter={(value) => formatDay(String(value))}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={40}
              allowDecimals={false}
              tickFormatter={(value) => formatCount(value)}
            />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  labelFormatter={(value) => formatDay(String(value), true)}
                  formatter={(value, name) => (
                    <>
                      <div
                        className="h-2.5 w-2.5 shrink-0 rounded-[2px]"
                        style={{
                          background: name === 'pending' ? 'var(--color-pending)' : 'var(--color-confirmed)',
                        }}
                      />
                      <div className="flex flex-1 items-center justify-between gap-4">
                        <span className="text-muted-foreground">
                          {name === 'pending' ? 'Pendientes' : 'Confirmados'}
                        </span>
                        <span className="font-mono font-medium tabular-nums text-foreground">
                          {formatCount(value)}
                        </span>
                      </div>
                    </>
                  )}
                />
              }
            />
            <ChartLegend content={<ChartLegendContent />} />
            <Bar dataKey="confirmed" stackId="tickets" fill="var(--color-confirmed)" radius={[0, 0, 0, 0]} />
            <Bar dataKey="pending" stackId="tickets" fill="var(--color-pending)" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ChartContainer>
      </Card>

      <Card className="p-5">
        <div className="mb-4">
          <h2 className="font-semibold text-[#0B2447]">Organizaciones nuevas</h2>
          <p className="text-sm text-muted-foreground">
            {signupsTotal.toLocaleString('es-DO')} en 30 días
          </p>
        </div>
        {signupsTotal === 0 ? (
          <div className="flex h-64 items-center justify-center text-center text-sm text-muted-foreground">
            Ninguna organización nueva en este período.
          </div>
        ) : (
          <ChartContainer config={signupConfig} className="aspect-auto h-64 w-full">
            <BarChart data={series} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="day"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                minTickGap={28}
                tickFormatter={(value) => formatDay(String(value))}
              />
              <YAxis tickLine={false} axisLine={false} width={28} allowDecimals={false} />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    labelFormatter={(value) => formatDay(String(value), true)}
                    formatter={(value) => (
                      <div className="flex flex-1 items-center justify-between gap-4">
                        <span className="text-muted-foreground">Nuevas</span>
                        <span className="font-mono font-medium tabular-nums text-foreground">
                          {formatCount(value)}
                        </span>
                      </div>
                    )}
                  />
                }
              />
              <Bar dataKey="signups" fill="var(--color-signups)" radius={3} />
            </BarChart>
          </ChartContainer>
        )}
      </Card>
    </div>
  )
}
