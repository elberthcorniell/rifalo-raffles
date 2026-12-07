'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'

type Winner = {
  id: string
  place: number
  ticketNumber: number
  displayNumber: string
  buyerName: string
  buyerContact: string
  prize: string
  delivered: boolean
  deliveredAt: string | null
  note: string | null
  pickMethod: 'random' | 'manual'
  pickedAt: string
  createdAt: string
}

type Draft = { prize: string; note: string }

function formatWhen(iso: string | null) {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString('es-DO', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'America/Santo_Domingo',
  })
}

export default function RaffleWinnersPage() {
  const params = useParams<{ id: string }>()
  const id = params.id
  const { toast } = useToast()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [winners, setWinners] = useState<Winner[]>([])
  const [place, setPlace] = useState('1')
  const [prize, setPrize] = useState('')
  const [note, setNote] = useState('')
  const [ticketNumber, setTicketNumber] = useState('')
  const [pending, setPending] = useState<'random' | 'manual' | null>(null)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)

  const applyPayload = useCallback((data: { raffleTitle?: string; winners?: Winner[]; nextPlace?: number }) => {
    const nextWinners = data.winners || []
    setTitle(data.raffleTitle || '')
    setWinners(nextWinners)
    setPlace(String(data.nextPlace || nextWinners.reduce((max, winner) => Math.max(max, winner.place), 0) + 1))
    setDrafts({})
    setConfirmId(null)
  }, [])

  const load = useCallback(async () => {
    const res = await fetch(`/api/admin/raffles/${id}/winners`)
    const json = await res.json()
    if (!json.success) throw new Error(json.error || 'No se pudieron cargar los ganadores')
    applyPayload(json.data)
  }, [id, applyPayload])

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        await load()
      } catch (err: any) {
        if (active) setError(err.message || 'No se pudieron cargar los ganadores')
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [load])

  const register = async (method: 'random' | 'manual') => {
    setPending(method)
    try {
      const res = await fetch(`/api/admin/raffles/${id}/winners`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          place,
          prize,
          note,
          method,
          ticketNumber: method === 'manual' ? ticketNumber : undefined,
        }),
      })
      const json = await res.json()
      if (!json.success) throw new Error(json.error || 'No se pudo registrar el ganador')
      toast({
        title: method === 'random' ? 'Boleto sorteado' : 'Ganador registrado',
        description: `Lugar ${json.data.place} · boleto ${json.data.displayNumber}`,
      })
      setPrize('')
      setNote('')
      setTicketNumber('')
      await load()
    } catch (err: any) {
      toast({
        title: 'No se pudo registrar',
        description: err.message,
        variant: 'destructive',
      })
    } finally {
      setPending(null)
    }
  }

  const draftFor = (winner: Winner): Draft =>
    drafts[winner.id] || { prize: winner.prize, note: winner.note || '' }

  const dirty = (winner: Winner) => {
    const draft = draftFor(winner)
    return draft.prize !== winner.prize || draft.note !== (winner.note || '')
  }

  const saveWinner = async (winner: Winner) => {
    const draft = draftFor(winner)
    setBusyId(winner.id)
    try {
      const res = await fetch(`/api/admin/raffles/${id}/winners/${winner.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prize: draft.prize, note: draft.note }),
      })
      const json = await res.json()
      if (!json.success) throw new Error(json.error || 'No se pudo guardar')
      setWinners((current) => current.map((item) => (item.id === winner.id ? json.data : item)))
      setDrafts((current) => {
        const next = { ...current }
        delete next[winner.id]
        return next
      })
      toast({ title: 'Cambios guardados' })
    } catch (err: any) {
      toast({ title: 'No se pudo guardar', description: err.message, variant: 'destructive' })
    } finally {
      setBusyId(null)
    }
  }

  const setDelivered = async (winner: Winner, delivered: boolean) => {
    setBusyId(winner.id)
    try {
      const res = await fetch(`/api/admin/raffles/${id}/winners/${winner.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ delivered }),
      })
      const json = await res.json()
      if (!json.success) throw new Error(json.error || 'No se pudo actualizar la entrega')
      setWinners((current) => current.map((item) => (item.id === winner.id ? json.data : item)))
    } catch (err: any) {
      toast({ title: 'No se pudo actualizar', description: err.message, variant: 'destructive' })
    } finally {
      setBusyId(null)
    }
  }

  const removeWinner = async (winner: Winner) => {
    setBusyId(winner.id)
    try {
      const res = await fetch(`/api/admin/raffles/${id}/winners/${winner.id}`, { method: 'DELETE' })
      const json = await res.json()
      if (!json.success) throw new Error(json.error || 'No se pudo quitar el ganador')
      const remaining = winners.filter((item) => item.id !== winner.id)
      setWinners(remaining)
      setPlace(String(remaining.reduce((max, item) => Math.max(max, item.place), 0) + 1))
      setConfirmId(null)
      toast({ title: 'Ganador quitado' })
    } catch (err: any) {
      toast({ title: 'No se pudo quitar', description: err.message, variant: 'destructive' })
    } finally {
      setBusyId(null)
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <p className="text-sm text-destructive">{error}</p>
        <Button variant="outline" asChild>
          <Link href="/admin/raffles">Volver a rifas</Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-10">
      <div>
        <Link
          href={`/admin/raffles/${id}/edit`}
          className="mb-3 inline-flex items-center text-sm text-muted-foreground hover:text-[#0B2447]"
        >
          <ArrowLeft className="mr-1.5 h-4 w-4" />
          Volver a la rifa
        </Link>
        <h1 className="text-2xl font-bold text-[#0B2447]">Ganadores</h1>
        <p className="mt-1 text-sm text-muted-foreground">{title}</p>
      </div>

      <section className="space-y-4 rounded-lg border bg-white p-5 md:p-6">
        <div>
          <h2 className="text-base font-semibold text-[#0B2447]">Registrar un lugar</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Un ganador por lugar. El sorteo usa solo boletos pagados de esta rifa que todavía no
            ganaron. Si la rifa está activa o finalizada, el nombre y el boleto se publican. El
            contacto queda solo aquí.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="winner-place">Lugar</Label>
            <Input
              id="winner-place"
              type="number"
              min={1}
              max={100}
              inputMode="numeric"
              value={place}
              onChange={(event) => setPlace(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="winner-prize">Premio de este lugar</Label>
            <Input
              id="winner-prize"
              value={prize}
              maxLength={200}
              placeholder="Por ejemplo, una moto"
              onChange={(event) => setPrize(event.target.value)}
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="winner-note">Nota (opcional)</Label>
          <Textarea
            id="winner-note"
            rows={2}
            maxLength={500}
            value={note}
            placeholder="Solo la ves tú"
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="winner-ticket">Número de boleto</Label>
          <Input
            id="winner-ticket"
            inputMode="numeric"
            value={ticketNumber}
            placeholder="0042"
            onChange={(event) => setTicketNumber(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Sortear ignora este número. Registrar lo usa solo si la compra está pagada.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button className="w-full sm:w-auto" disabled={pending != null} onClick={() => register('random')}>
            {pending === 'random' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Sortear al azar
          </Button>
          <Button
            variant="outline"
            className="w-full sm:w-auto"
            disabled={pending != null}
            onClick={() => register('manual')}
          >
            {pending === 'manual' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Registrar boleto
          </Button>
        </div>
      </section>

      {winners.length === 0 ? (
        <p className="rounded-lg border border-dashed bg-white px-4 py-8 text-center text-sm text-muted-foreground">
          Aún no hay ganadores. Empieza por el lugar 1.
        </p>
      ) : (
        <div className="space-y-3">
          {winners.map((winner) => {
            const draft = draftFor(winner)
            const picked = formatWhen(winner.pickedAt)
            const deliveredOn = formatWhen(winner.deliveredAt)
            return (
              <article key={winner.id} className="space-y-3 rounded-lg border bg-white p-4 md:p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0B2447]">Lugar {winner.place}</p>
                    <p className="mt-1 text-base font-medium text-[#0B2447]">
                      Boleto {winner.displayNumber}
                    </p>
                  </div>
                  <Badge variant="outline">
                    {winner.pickMethod === 'random' ? 'Al azar' : 'Elegido a mano'}
                  </Badge>
                </div>
                <p className="text-sm text-[#0B2447]">
                  {winner.buyerName}
                  {winner.buyerContact ? (
                    <span className="break-all text-muted-foreground"> · {winner.buyerContact}</span>
                  ) : null}
                </p>
                <div className="space-y-2">
                  <Label htmlFor={`prize-${winner.id}`}>Premio</Label>
                  <Input
                    id={`prize-${winner.id}`}
                    value={draft.prize}
                    maxLength={200}
                    onChange={(event) =>
                      setDrafts((current) => ({
                        ...current,
                        [winner.id]: { prize: event.target.value, note: draft.note },
                      }))
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`note-${winner.id}`}>Nota</Label>
                  <Textarea
                    id={`note-${winner.id}`}
                    rows={2}
                    maxLength={500}
                    value={draft.note}
                    onChange={(event) =>
                      setDrafts((current) => ({
                        ...current,
                        [winner.id]: { prize: draft.prize, note: event.target.value },
                      }))
                    }
                  />
                </div>
                {dirty(winner) ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busyId === winner.id}
                    onClick={() => saveWinner(winner)}
                  >
                    {busyId === winner.id ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Guardar cambios
                  </Button>
                ) : null}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    <Switch
                      id={`delivered-${winner.id}`}
                      checked={winner.delivered}
                      disabled={busyId === winner.id}
                      onCheckedChange={(checked) => setDelivered(winner, checked)}
                    />
                    <Label htmlFor={`delivered-${winner.id}`} className="font-normal">
                      Premio entregado
                      {winner.delivered && deliveredOn ? (
                        <span className="mt-0.5 block text-xs text-muted-foreground">{deliveredOn}</span>
                      ) : null}
                    </Label>
                  </div>
                  {confirmId === winner.id ? (
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={() => setConfirmId(null)}>
                        Cancelar
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busyId === winner.id}
                        onClick={() => removeWinner(winner)}
                      >
                        Quitar
                      </Button>
                    </div>
                  ) : (
                    <Button variant="ghost" size="sm" onClick={() => setConfirmId(winner.id)}>
                      Quitar ganador
                    </Button>
                  )}
                </div>
                {picked ? <p className="text-xs text-muted-foreground">Registrado el {picked}</p> : null}
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
