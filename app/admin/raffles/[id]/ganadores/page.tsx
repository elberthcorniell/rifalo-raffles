'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { ArrowLeft, Loader2, MoreHorizontal } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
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
  const [nextPlace, setNextPlace] = useState(1)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<Winner | null>(null)
  const [place, setPlace] = useState('1')
  const [prize, setPrize] = useState('')
  const [note, setNote] = useState('')
  const [method, setMethod] = useState<'random' | 'manual'>('random')
  const [ticketNumber, setTicketNumber] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [pending, setPending] = useState<'random' | 'manual' | 'edit' | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [removeTarget, setRemoveTarget] = useState<Winner | null>(null)
  const formErrorRef = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    if (!formError) return
    formErrorRef.current?.scrollIntoView({ block: 'nearest' })
  }, [formError])

  const applyPayload = useCallback((data: { raffleTitle?: string; winners?: Winner[]; nextPlace?: number }) => {
    const nextWinners = data.winners || []
    setTitle(data.raffleTitle || '')
    setWinners(nextWinners)
    setNextPlace(data.nextPlace || nextWinners.reduce((max, winner) => Math.max(max, winner.place), 0) + 1)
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

  const openAdd = () => {
    setEditing(null)
    setPlace(String(nextPlace))
    setPrize('')
    setNote('')
    setMethod('random')
    setTicketNumber('')
    setFormError(null)
    setOpen(true)
  }

  const openEdit = (winner: Winner) => {
    setEditing(winner)
    setPrize(winner.prize)
    setNote(winner.note || '')
    setFormError(null)
    setOpen(true)
  }

  const closeDialog = (next: boolean) => {
    if (pending) return
    setOpen(next)
    if (!next) setFormError(null)
  }

  const remember = (winner: Winner) => {
    setWinners((current) => {
      const without = current.filter((item) => item.id !== winner.id)
      return [...without, winner].sort((a, b) => a.place - b.place)
    })
    setNextPlace((current) => Math.max(current, winner.place + 1))
  }

  const register = async (pick: 'random' | 'manual') => {
    setPending(pick)
    setFormError(null)
    try {
      const res = await fetch(`/api/admin/raffles/${id}/winners`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          place,
          prize,
          note,
          method: pick,
          ticketNumber: pick === 'manual' ? ticketNumber : undefined,
        }),
      })
      const json = await res.json()
      if (!json.success) throw new Error(json.error || 'No se pudo registrar el ganador')
      remember(json.data)
      setPending(null)
      setOpen(false)
    } catch (err: any) {
      setFormError(err.message || 'No se pudo registrar el ganador')
      setPending(null)
    }
  }

  const saveEdit = async () => {
    if (!editing) return
    setPending('edit')
    setFormError(null)
    try {
      const res = await fetch(`/api/admin/raffles/${id}/winners/${editing.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prize, note }),
      })
      const json = await res.json()
      if (!json.success) throw new Error(json.error || 'No se pudo guardar')
      remember(json.data)
      setPending(null)
      setOpen(false)
    } catch (err: any) {
      setFormError(err.message || 'No se pudo guardar')
      setPending(null)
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
      remember(json.data)
    } catch (err: any) {
      toast({ title: 'No se pudo actualizar', description: err.message, variant: 'destructive' })
    } finally {
      setBusyId(null)
    }
  }

  const removeWinner = async () => {
    const winner = removeTarget
    if (!winner) return
    setBusyId(winner.id)
    try {
      const res = await fetch(`/api/admin/raffles/${id}/winners/${winner.id}`, { method: 'DELETE' })
      const json = await res.json()
      if (!json.success) throw new Error(json.error || 'No se pudo quitar el ganador')
      const remaining = winners.filter((item) => item.id !== winner.id)
      setWinners(remaining)
      setNextPlace(remaining.reduce((max, item) => Math.max(max, item.place), 0) + 1)
      setRemoveTarget(null)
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
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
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
        <Button className="w-full sm:w-auto" onClick={openAdd}>
          Agregar ganador
        </Button>
      </div>

      {winners.length === 0 ? (
        <div className="rounded-lg border border-dashed bg-white px-6 py-14 text-center">
          <p className="text-base font-medium text-[#0B2447]">Aún no hay ganadores</p>
          <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
            Registra el primer lugar cuando quieras. El contacto no se publica.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {winners.map((winner) => {
            const deliveredOn = formatWhen(winner.deliveredAt)
            return (
              <article key={winner.id} className="rounded-lg border bg-white p-4 md:p-5">
                <div className="flex items-start gap-4">
                  <p className="w-12 shrink-0 pt-0.5 text-2xl font-semibold tracking-tight text-[#0B2447]">
                    {winner.place}º
                  </p>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="text-base font-semibold text-[#0B2447]">{winner.prize}</h2>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 shrink-0"
                            aria-label={`Acciones del lugar ${winner.place}`}
                            disabled={busyId === winner.id}
                          >
                            {busyId === winner.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <MoreHorizontal className="h-4 w-4" />
                            )}
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setDelivered(winner, !winner.delivered)}>
                            {winner.delivered ? 'Marcar pendiente' : 'Marcar entregado'}
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => openEdit(winner)}>Editar</DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            onSelect={() => setRemoveTarget(winner)}
                          >
                            Quitar
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">Boleto {winner.displayNumber}</p>
                    <p className="mt-3 text-sm text-[#0B2447]">{winner.buyerName}</p>
                    {winner.buyerContact ? (
                      <p className="truncate text-sm text-muted-foreground" title={winner.buyerContact}>
                        {winner.buyerContact}
                      </p>
                    ) : null}
                    {winner.note ? (
                      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{winner.note}</p>
                    ) : null}
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Badge variant="outline">
                        {winner.pickMethod === 'random' ? 'Al azar' : 'Elegido a mano'}
                      </Badge>
                      <Badge variant="outline">
                        {winner.delivered
                          ? deliveredOn
                            ? `Entregado · ${deliveredOn}`
                            : 'Entregado'
                          : 'Pendiente'}
                      </Badge>
                    </div>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <Dialog open={open} onOpenChange={closeDialog}>
        <DialogContent className="bottom-0 top-auto flex max-h-[min(92vh,640px)] w-[calc(100%-1rem)] translate-y-0 flex-col gap-0 overflow-hidden rounded-b-none rounded-t-2xl p-0 pb-6 sm:bottom-auto sm:top-[50%] sm:w-full sm:max-w-md sm:translate-y-[-50%] sm:rounded-lg">
          <DialogHeader className="shrink-0 space-y-1.5 px-6 pb-2 pr-12 pt-6 text-left">
            <DialogTitle>{editing ? 'Editar ganador' : 'Agregar ganador'}</DialogTitle>
            <DialogDescription>
              {editing
                ? 'Puedes cambiar el premio y la nota.'
                : 'El sorteo usa boletos pagados que todavía no ganaron. El contacto no se publica.'}
            </DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pt-2">
            {editing ? null : (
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
            )}
            <div className="space-y-2">
              <Label htmlFor="winner-prize">Premio</Label>
              <Input
                id="winner-prize"
                value={prize}
                maxLength={200}
                placeholder="Por ejemplo, una moto"
                onChange={(event) => setPrize(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="winner-note">Nota</Label>
              <Textarea
                id="winner-note"
                rows={2}
                maxLength={500}
                value={note}
                placeholder="Opcional. Solo la ves tú"
                onChange={(event) => setNote(event.target.value)}
              />
            </div>

            {editing ? (
              <div className="space-y-3">
                {formError ? (
                  <p ref={formErrorRef} className="text-sm text-destructive" role="alert">
                    {formError}
                  </p>
                ) : null}
                <Button className="w-full" disabled={pending != null} onClick={saveEdit}>
                  {pending === 'edit' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Guardar
                </Button>
              </div>
            ) : (
              <Tabs
                value={method}
                onValueChange={(value) => {
                  setMethod(value as 'random' | 'manual')
                  setFormError(null)
                }}
              >
                <TabsList className="grid h-10 w-full grid-cols-2">
                  <TabsTrigger value="random">Al azar</TabsTrigger>
                  <TabsTrigger value="manual">Elegir boleto</TabsTrigger>
                </TabsList>
                <TabsContent value="random" className="mt-4 space-y-3">
                  {formError ? (
                    <p ref={formErrorRef} className="text-sm text-destructive" role="alert">
                      {formError}
                    </p>
                  ) : null}
                  <Button className="w-full" disabled={pending != null} onClick={() => register('random')}>
                    {pending === 'random' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Sortear
                  </Button>
                </TabsContent>
                <TabsContent value="manual" className="mt-4 space-y-3">
                  <div className="space-y-2">
                    <Label htmlFor="winner-ticket">Número de boleto</Label>
                    <Input
                      id="winner-ticket"
                      inputMode="numeric"
                      value={ticketNumber}
                      placeholder="0042"
                      onChange={(event) => setTicketNumber(event.target.value)}
                    />
                  </div>
                  {formError ? (
                    <p ref={formErrorRef} className="text-sm text-destructive" role="alert">
                      {formError}
                    </p>
                  ) : null}
                  <Button className="w-full" disabled={pending != null} onClick={() => register('manual')}>
                    {pending === 'manual' ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    Registrar boleto
                  </Button>
                </TabsContent>
              </Tabs>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={removeTarget != null} onOpenChange={(next) => !next && setRemoveTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Quitar este ganador</AlertDialogTitle>
            <AlertDialogDescription>
              {removeTarget
                ? `El lugar ${removeTarget.place}º y el boleto ${removeTarget.displayNumber} dejan de estar registrados.`
                : ''}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyId != null}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className={cn(buttonVariants({ variant: 'destructive' }))}
              disabled={busyId != null}
              onClick={(event) => {
                event.preventDefault()
                removeWinner()
              }}
            >
              {busyId ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Quitar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
