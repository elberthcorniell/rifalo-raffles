'use client'

import { useEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Loader2 } from 'lucide-react'

export const UNSAVED_RAFFLE_MESSAGE = 'Tienes cambios sin guardar. ¿Salir de todas formas?'

export function formatRd(amount: number) {
  return `RD$ ${amount.toLocaleString('es-DO', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`
}

export function ticketCountFromRange(start: string, end: string) {
  const from = parseInt(start, 10)
  const to = parseInt(end, 10)
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return 0
  return to - from + 1
}

export function RaffleFormSection({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: React.ReactNode
}) {
  return (
    <section className="space-y-4 rounded-lg border bg-white p-5 md:p-6">
      <div>
        <h2 className="text-base font-semibold text-[#0B2447]">{title}</h2>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  )
}

export function IncomePreview({
  price,
  total,
  taken,
}: {
  price: number
  total: number
  taken?: number
}) {
  const expected = (Number.isFinite(price) ? price : 0) * Math.max(total, 0)
  const collected = taken != null ? (Number.isFinite(price) ? price : 0) * Math.max(taken, 0) : null

  return (
    <div className="space-y-1 rounded-md border bg-slate-50 px-3 py-2.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-muted-foreground">Ingreso esperado</span>
        <span className="font-semibold text-[#0B2447]">{formatRd(expected)}</span>
      </div>
      <p className="text-xs text-muted-foreground">
        {total.toLocaleString('es-DO')} boletos × {formatRd(Number.isFinite(price) ? price : 0)}
      </p>
      {collected != null ? (
        <p className="text-xs text-muted-foreground">
          Recaudado: {formatRd(collected)} · Pendiente: {formatRd(expected - collected)}
        </p>
      ) : null}
    </div>
  )
}

export function RaffleStatusFields({
  status,
  featured,
  onStatus,
  onFeatured,
}: {
  status: string
  featured: boolean
  onStatus: (status: string) => void
  onFeatured: (featured: boolean) => void
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <Label>Estado</Label>
        <Select value={status} onValueChange={onStatus}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="draft">Borrador</SelectItem>
            <SelectItem value="active">Activa</SelectItem>
            <SelectItem value="ended">Finalizada</SelectItem>
            <SelectItem value="cancelled">Cancelada</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex items-center gap-3 sm:pt-8">
        <Switch checked={featured} onCheckedChange={onFeatured} id="raffle-featured" />
        <Label htmlFor="raffle-featured">Destacada</Label>
      </div>
    </div>
  )
}

export function RafflePriceFields({
  price,
  minTickets,
  onPrice,
  onMinTickets,
}: {
  price: string
  minTickets: string
  onPrice: (value: string) => void
  onMinTickets: (value: string) => void
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <Label htmlFor="raffle-price">Precio (RD$)</Label>
        <Input
          id="raffle-price"
          type="number"
          min="0"
          step="0.01"
          value={price}
          onChange={(e) => onPrice(e.target.value)}
          required
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="raffle-min">Mínimo de boletos</Label>
        <Input
          id="raffle-min"
          type="number"
          min="1"
          value={minTickets}
          onChange={(e) => onMinTickets(e.target.value)}
          required
        />
      </div>
    </div>
  )
}

export function RaffleSaveBar({
  saving,
  submitLabel,
  onCancel,
}: {
  saving: boolean
  submitLabel: string
  onCancel: () => void
}) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-white/95 backdrop-blur lg:left-64">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 md:px-8">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" form="raffle-form" disabled={saving}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          {submitLabel}
        </Button>
      </div>
    </div>
  )
}

/** Warns before leaving the page while the form has unsaved edits. */
export function useUnsavedRaffleChanges(dirty: boolean) {
  const allowLeave = useRef(false)

  useEffect(() => {
    if (!dirty) return

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (allowLeave.current) return
      event.preventDefault()
      event.returnValue = ''
    }

    const onClick = (event: MouseEvent) => {
      if (allowLeave.current) return
      const target = event.target
      if (!(target instanceof Element)) return
      const anchor = target.closest('a')
      if (!anchor) return
      const href = anchor.getAttribute('href')
      if (!href || href.startsWith('#')) return
      if (window.confirm(UNSAVED_RAFFLE_MESSAGE)) {
        allowLeave.current = true
        return
      }
      event.preventDefault()
      event.stopPropagation()
    }

    window.addEventListener('beforeunload', onBeforeUnload)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload)
      document.removeEventListener('click', onClick, true)
    }
  }, [dirty])

  return {
    leave(go: () => void) {
      if (dirty && !allowLeave.current && !window.confirm(UNSAVED_RAFFLE_MESSAGE)) return
      allowLeave.current = true
      go()
    },
    allowNextLeave() {
      allowLeave.current = true
    },
  }
}
