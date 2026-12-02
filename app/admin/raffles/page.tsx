'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { Raffle, RaffleVerificationStatus } from '@/types/raffle'
import { Loader2, Plus, ShieldCheck } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'

const statusLabel: Record<string, string> = {
  draft: 'Borrador',
  active: 'Activa',
  ended: 'Finalizada',
  cancelled: 'Cancelada',
}

const verificationLabel: Record<RaffleVerificationStatus, string> = {
  none: '',
  pending: 'En revisión',
  verified: 'Verificada',
  rejected: 'Rechazada',
}

export default function AdminRafflesPage() {
  const { toast } = useToast()
  const [raffles, setRaffles] = useState<Raffle[]>([])
  const [loading, setLoading] = useState(true)
  const [requestingId, setRequestingId] = useState<string | null>(null)

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/raffles')
    const json = await res.json()
    if (json.success) setRaffles(json.data)
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const handleRequestVerification = async (id: string) => {
    setRequestingId(id)
    try {
      const res = await fetch(`/api/admin/raffles/${id}/verification`, { method: 'POST' })
      const json = await res.json()
      if (!json.success) throw new Error(json.error)
      toast({
        title: 'Solicitud enviada',
        description: 'Revisaremos el premio y la organización.',
      })
      await load()
    } catch (err: any) {
      toast({
        title: 'Error',
        description: err.message || 'No se pudo solicitar la verificación',
        variant: 'destructive',
      })
    } finally {
      setRequestingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#0B2447]">Rifas</h1>
          <p className="text-muted-foreground">Administra rifas y rangos de números</p>
        </div>
        <Button className="self-start" asChild>
          <Link href="/admin/raffles/new">
            <Plus className="h-4 w-4 mr-2" />
            Nueva rifa
          </Link>
        </Button>
      </div>

      <div className="space-y-3 md:hidden">
        {loading && <p className="text-sm text-muted-foreground">Cargando...</p>}
        {!loading && raffles.length === 0 && (
          <p className="rounded-lg border bg-white px-4 py-8 text-center text-sm text-muted-foreground">
            No hay rifas. Crea la primera.
          </p>
        )}
        {raffles.map((r) => (
          <article key={r.id} className="rounded-lg border bg-white p-4 flex gap-3">
            <img
              src={r.image || '/placeholder.svg'}
              alt=""
              className="h-14 w-14 shrink-0 rounded-md object-cover bg-slate-100 border"
            />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium leading-tight">{r.title}</p>
                <Badge variant={r.status === 'active' ? 'default' : 'outline'}>
                  {statusLabel[r.status || ''] || r.status}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                RD$ {r.ticketPrice.toLocaleString('es-DO')} · {r.soldTickets} / {r.totalTickets} · {r.timeLeft === 'Sin fecha' ? '-' : r.timeLeft}
              </p>
              {r.featured && <Badge variant="secondary">Destacada</Badge>}
              {(r.verificationStatus === 'pending' ||
                r.verificationStatus === 'verified' ||
                r.verificationStatus === 'rejected') && (
                <Badge
                  variant={r.verificationStatus === 'verified' ? 'default' : 'outline'}
                  className="gap-1"
                >
                  {r.verificationStatus === 'verified' && <ShieldCheck className="h-3 w-3" />}
                  {verificationLabel[r.verificationStatus]}
                </Badge>
              )}
              {r.verificationStatus === 'rejected' && r.verificationNote && (
                <p className="text-xs text-destructive">{r.verificationNote}</p>
              )}
              <div className="flex flex-col gap-2">
                <Button variant="outline" size="sm" className="w-full" asChild>
                  <Link href={`/admin/raffles/${r.id}/edit`}>Editar</Link>
                </Button>
                {r.status === 'active' &&
                  (r.verificationStatus === 'none' || r.verificationStatus === 'rejected') && (
                    <Button
                      size="sm"
                      className="w-full"
                      disabled={requestingId === r.id}
                      onClick={() => handleRequestVerification(r.id)}
                    >
                      {requestingId === r.id ? (
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      ) : (
                        <ShieldCheck className="h-4 w-4 mr-2" />
                      )}
                      Solicitar verificación
                    </Button>
                  )}
              </div>
            </div>
          </article>
        ))}
      </div>

      <div className="hidden rounded-lg border bg-white overflow-x-auto md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-16">Imagen</TableHead>
              <TableHead>Título</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead>Precio</TableHead>
              <TableHead>Boletos</TableHead>
              <TableHead>Tiempo</TableHead>
              <TableHead>Verificación</TableHead>
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                  Cargando...
                </TableCell>
              </TableRow>
            )}
            {!loading && raffles.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="text-center py-8 text-muted-foreground">
                  No hay rifas. Crea la primera.
                </TableCell>
              </TableRow>
            )}
            {raffles.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  <img
                    src={r.image || '/placeholder.svg'}
                    alt=""
                    className="h-12 w-12 rounded-md object-cover bg-slate-100 border"
                    onError={(e) => {
                      const target = e.target as HTMLImageElement
                      if (target.src !== '/placeholder.svg') {
                        target.src = '/placeholder.svg'
                      }
                    }}
                  />
                </TableCell>
                <TableCell className="font-medium">
                  {r.title}
                  {r.featured && (
                    <Badge className="ml-2" variant="secondary">
                      Destacada
                    </Badge>
                  )}
                  {r.referralEnabled && (
                    <Badge className="ml-2" variant="outline">
                      Referidos · {r.referralRewardTickets || 1}
                    </Badge>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant={r.status === 'active' ? 'default' : 'outline'}>
                    {statusLabel[r.status || ''] || r.status}
                  </Badge>
                </TableCell>
                <TableCell>RD$ {r.ticketPrice.toLocaleString('es-DO')}</TableCell>
                <TableCell>
                  {r.soldTickets} / {r.totalTickets}
                </TableCell>
                <TableCell>{r.timeLeft === 'Sin fecha' ? '-' : r.timeLeft}</TableCell>
                <TableCell>
                  <div className="space-y-1">
                    {r.verificationStatus === 'none' || !r.verificationStatus ? (
                      <span className="text-xs text-muted-foreground">—</span>
                    ) : (
                      <Badge
                        variant={r.verificationStatus === 'verified' ? 'default' : 'outline'}
                        className="gap-1"
                      >
                        {r.verificationStatus === 'verified' && (
                          <ShieldCheck className="h-3 w-3" />
                        )}
                        {verificationLabel[r.verificationStatus]}
                      </Badge>
                    )}
                    {r.verificationStatus === 'rejected' && r.verificationNote && (
                      <p className="text-xs text-destructive max-w-[12rem]">
                        {r.verificationNote}
                      </p>
                    )}
                  </div>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex flex-col items-end gap-2">
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/admin/raffles/${r.id}/edit`}>Editar</Link>
                    </Button>
                    {r.status === 'active' &&
                      (r.verificationStatus === 'none' ||
                        r.verificationStatus === 'rejected' ||
                        !r.verificationStatus) && (
                        <Button
                          size="sm"
                          disabled={requestingId === r.id}
                          onClick={() => handleRequestVerification(r.id)}
                        >
                          {requestingId === r.id ? (
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          ) : (
                            <ShieldCheck className="h-4 w-4 mr-2" />
                          )}
                          Solicitar verificación
                        </Button>
                      )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
