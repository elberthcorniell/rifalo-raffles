'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, Copy, Loader2, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { RaffleFormSection } from '@/components/admin/RaffleFormChrome'
import {
  adminPurchasePath,
  isTicketTaken,
  lookupLabel,
  purchaseStatusLabel,
  type NumberLookupPurchase,
  type NumberLookupStatus,
} from '@/lib/available-numbers'
import { useToast } from '@/hooks/use-toast'

interface NumbersData {
  numbers: string[]
  page: number
  pages: number
  counts: { available: number; reserved: number; sold: number; total: number }
  lookup: {
    number: string
    status: NumberLookupStatus
    purchase: NumberLookupPurchase | null
  } | null
}

const fmt = (n: number) => n.toLocaleString('es-DO')

export default function RaffleAvailableNumbers({ raffleId }: { raffleId: string }) {
  const { toast } = useToast()
  const [page, setPage] = useState(1)
  const [data, setData] = useState<NumbersData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [lookup, setLookup] = useState<NumbersData['lookup']>(null)
  const [searching, setSearching] = useState(false)
  const [saleOpen, setSaleOpen] = useState(false)
  const [saleNumbers, setSaleNumbers] = useState('')
  const [saleName, setSaleName] = useState('')
  const [salePhone, setSalePhone] = useState('')
  const [savingSale, setSavingSale] = useState(false)

  const load = useCallback(
    async (nextPage: number, q?: string) => {
      const params = new URLSearchParams({ page: String(nextPage) })
      if (q) params.set('q', q)
      const res = await fetch(`/api/admin/raffles/${raffleId}/numbers?${params}`)
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'No se pudieron cargar los números')
      return json.data as NumbersData
    },
    [raffleId]
  )

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    load(page)
      .then((next) => {
        if (cancelled) return
        setData(next)
        setError(null)
      })
      .catch((err: Error) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [load, page])

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    const q = query.trim()
    if (!/^\d+$/.test(q)) {
      setLookup(null)
      toast({ title: 'Escribe solo el número, por ejemplo 0042', variant: 'destructive' })
      return
    }
    setSearching(true)
    try {
      const next = await load(page, q)
      setData(next)
      setLookup(next.lookup)
    } catch (err) {
      toast({ title: (err as Error).message, variant: 'destructive' })
    } finally {
      setSearching(false)
    }
  }

  const copyPage = async () => {
    if (!data?.numbers.length) return
    try {
      await navigator.clipboard.writeText(data.numbers.join(', '))
      toast({ title: `${fmt(data.numbers.length)} números copiados` })
    } catch {
      toast({ title: 'No se pudo copiar', variant: 'destructive' })
    }
  }

  const counts = data?.counts

  const saveManualSale = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingSale(true)
    try {
      const res = await fetch(`/api/admin/raffles/${raffleId}/manual-purchase`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          numbers: saleNumbers,
          name: saleName,
          phone: salePhone,
        }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) throw new Error(json.error || 'No se pudo registrar la venta')
      toast({ title: 'Venta registrada' })
      setSaleOpen(false)
      setSaleNumbers('')
      setSaleName('')
      setSalePhone('')
      setLookup(null)
      const next = await load(1)
      setPage(1)
      setData(next)
    } catch (err) {
      toast({ title: (err as Error).message, variant: 'destructive' })
    } finally {
      setSavingSale(false)
    }
  }

  return (
    <RaffleFormSection
      title="Números disponibles"
      description="Los números que todavía se pueden comprar. Los reservados (comprobante pendiente) y los vendidos no aparecen."
    >
      <div className="flex justify-end">
        <Button type="button" variant="outline" size="sm" onClick={() => setSaleOpen(true)}>
          Registrar venta manual
        </Button>
      </div>
      <dl className="grid grid-cols-3 gap-2">
        {[
          { label: 'Disponibles', value: counts?.available },
          { label: 'Vendidos', value: counts?.sold },
          { label: 'Total', value: counts?.total },
        ].map((stat) => (
          <div key={stat.label} className="rounded-md bg-slate-50 px-3 py-2">
            <dt className="text-xs text-muted-foreground">{stat.label}</dt>
            <dd className="text-lg font-semibold tabular-nums text-[#0B2447]">
              {stat.value == null ? '–' : fmt(stat.value)}
            </dd>
          </div>
        ))}
      </dl>
      {counts && counts.reserved > 0 ? (
        <p className="text-xs text-muted-foreground">
          {fmt(counts.reserved)} reservados esperando que apruebes el comprobante.
        </p>
      ) : null}

      <form onSubmit={handleSearch} className="flex gap-2">
        <Input
          inputMode="numeric"
          placeholder="Buscar número, ej. 0042"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setLookup(null)
          }}
          aria-label="Buscar número"
        />
        <Button type="submit" variant="secondary" disabled={searching || !query.trim()}>
          {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          <span className="sr-only sm:not-sr-only">Buscar</span>
        </Button>
      </form>
      {lookup ? (
        lookup.purchase && isTicketTaken(lookup.status) ? (
          <div className="space-y-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-3">
            <p className="text-sm text-slate-700">
              <span className="font-semibold tabular-nums text-[#0B2447]">{lookup.number}</span>
              {' · '}
              {lookupLabel(lookup.status)}
            </p>
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              {[
                { label: 'Nombre', value: lookup.purchase.buyerName || '—' },
                { label: 'Teléfono', value: lookup.purchase.buyerPhone || '—' },
                {
                  label: 'Fecha',
                  value: new Date(lookup.purchase.submittedAt).toLocaleString('es-DO'),
                },
                { label: 'Estado', value: purchaseStatusLabel(lookup.purchase.status) },
                { label: 'Venta manual', value: lookup.purchase.manual ? 'Sí' : 'No' },
                {
                  label: 'Boletos',
                  value: lookup.purchase.quantity.toLocaleString('es-DO'),
                },
              ].map((row) => (
                <div key={row.label}>
                  <dt className="text-xs text-muted-foreground">{row.label}</dt>
                  <dd className="font-medium text-[#0B2447]">{row.value}</dd>
                </div>
              ))}
            </dl>
            <Link
              href={adminPurchasePath(lookup.purchase.id)}
              className="inline-flex text-sm font-medium text-[#0B2447] underline-offset-4 hover:underline"
            >
              Ver compra
            </Link>
          </div>
        ) : (
          <p
            className={`rounded-md px-3 py-2 text-sm ${
              lookup.status === 'available' ? 'bg-emerald-50 text-emerald-900' : 'bg-slate-50 text-slate-700'
            }`}
          >
            <span className="font-semibold tabular-nums">{lookup.number}</span>: {lookupLabel(lookup.status)}
          </p>
        )
      ) : null}

      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : loading && !data ? (
        <div className="flex justify-center py-6">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : data && data.numbers.length === 0 ? (
        <p className="text-sm text-muted-foreground">No quedan números disponibles.</p>
      ) : data ? (
        <div className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          <ul className="grid max-h-80 grid-cols-4 gap-1.5 overflow-y-auto sm:grid-cols-6 md:grid-cols-8">
            {data.numbers.map((n) => (
              <li
                key={n}
                className="rounded border border-slate-200 py-1.5 text-center font-mono text-xs tabular-nums text-slate-700"
              >
                {n}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex items-center justify-between gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={copyPage}>
              <Copy className="h-4 w-4" />
              Copiar
            </Button>
            {data.pages > 1 ? (
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  disabled={loading || page <= 1}
                  onClick={() => setPage(page - 1)}
                  aria-label="Página anterior"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <span className="px-2 text-xs tabular-nums text-muted-foreground">
                  Página {fmt(data.page)} de {fmt(data.pages)}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-8 w-8"
                  disabled={loading || page >= data.pages}
                  onClick={() => setPage(page + 1)}
                  aria-label="Página siguiente"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      <Dialog open={saleOpen} onOpenChange={setSaleOpen}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={saveManualSale} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Registrar venta manual</DialogTitle>
              <DialogDescription>
                Los números quedan vendidos y dejan de aparecer como disponibles.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="manual-sale-numbers">Números</Label>
              <Input
                id="manual-sale-numbers"
                value={saleNumbers}
                onChange={(e) => setSaleNumbers(e.target.value)}
                placeholder="0042, 0150"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="manual-sale-name">Nombre (opcional)</Label>
              <Input
                id="manual-sale-name"
                value={saleName}
                onChange={(e) => setSaleName(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="manual-sale-phone">Teléfono (opcional)</Label>
              <Input
                id="manual-sale-phone"
                inputMode="tel"
                value={salePhone}
                onChange={(e) => setSalePhone(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSaleOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={savingSale || !saleNumbers.trim()}>
                {savingSale ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Guardar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </RaffleFormSection>
  )
}
