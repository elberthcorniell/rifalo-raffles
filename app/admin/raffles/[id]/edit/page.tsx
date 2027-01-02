'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import RaffleAvailableNumbers from '@/components/admin/RaffleAvailableNumbers'
import TicketGenerationNotice from '@/components/TicketGenerationNotice'
import RaffleBlessedNumberFields from '@/components/admin/RaffleBlessedNumberFields'
import RaffleStatsPanel, { RaffleStatsUpgradeHint } from '@/components/admin/RaffleStatsPanel'
import RaffleBundleFields from '@/components/admin/RaffleBundleFields'
import RaffleReferralFields from '@/components/admin/RaffleReferralFields'
import {
  IncomePreview,
  RaffleFormSection,
  RafflePriceFields,
  RaffleSaveBar,
  RaffleStatusFields,
  useUnsavedRaffleChanges,
} from '@/components/admin/RaffleFormChrome'
import { isPaidOrgPlan, type OrgPlan } from '@/lib/billing'
import {
  blessedNumberToDraft,
  parseBlessedNumberDrafts,
  type BlessedNumberDraft,
  type DecoratedBlessedNumber,
} from '@/lib/blessed-numbers'
import { pastEndDateError } from '@/lib/raffle-end-date'
import { parseBundleDrafts, type BundleDraft } from '@/lib/ticket-bundles'
import type { Raffle, RaffleVerificationStatus, TicketBundle } from '@/types/raffle'
import { useToast } from '@/hooks/use-toast'

interface Range {
  id: string
  start_number: number
  end_number: number
}

interface EditorState {
  title: string
  description: string
  ticketPrice: string
  minTickets: string
  total: string
  endDate: string
  featured: boolean
  status: string
  bundles: BundleDraft[]
  referralEnabled: boolean
  referralReward: string
  blessedNumbers: BlessedNumberDraft[]
}

function toLocalInput(endDate: string | null | undefined) {
  if (!endDate) return ''
  const date = new Date(endDate)
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
}

export default function EditRafflePage() {
  const params = useParams<{ id: string }>()
  const id = params.id
  const router = useRouter()
  const { toast } = useToast()
  const [plan, setPlan] = useState<OrgPlan | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [verificationStatus, setVerificationStatus] = useState<RaffleVerificationStatus>('none')
  const [image, setImage] = useState<string | null>(null)
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [replacementPreview, setReplacementPreview] = useState<string | null>(null)
  const [ranges, setRanges] = useState<Range[]>([])
  const [counts, setCounts] = useState({ total: 0, taken: 0, available: 0, rewardTickets: 0 })
  const [newStart, setNewStart] = useState('')
  const [newEnd, setNewEnd] = useState('')
  const [addingRange, setAddingRange] = useState(false)
  const [ticketsStatus, setTicketsStatus] = useState<Raffle['ticketsStatus']>('ready')
  const [ticketsGenerated, setTicketsGenerated] = useState(0)
  const [ticketsTarget, setTicketsTarget] = useState(0)
  const [retryingTickets, setRetryingTickets] = useState(false)
  const [form, setForm] = useState<EditorState | null>(null)
  const baseline = useRef('')
  const dirty =
    form != null &&
    baseline.current !== '' &&
    (JSON.stringify(form) !== baseline.current || imageFile != null)
  const navigation = useUnsavedRaffleChanges(dirty && !saving)

  useEffect(() => {
    if (!imageFile) {
      setReplacementPreview(null)
      return
    }
    const url = URL.createObjectURL(imageFile)
    setReplacementPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [imageFile])

  const applyDetail = useCallback((json: { data: Record<string, unknown> }) => {
    const raffle = json.data.raffle as Raffle
    const nextCounts = (json.data.counts || { total: 0, taken: 0, available: 0, rewardTickets: 0 }) as {
      total: number
      taken: number
      available: number
      rewardTickets: number
    }
    const loadedBundles = (json.data.bundles || []) as TicketBundle[]
    const next: EditorState = {
      title: raffle.title,
      description: raffle.description,
      ticketPrice: String(raffle.ticketPrice),
      minTickets: String(raffle.minTickets || 1),
      total: String(nextCounts.total),
      endDate: toLocalInput(raffle.endDate),
      featured: !!raffle.featured,
      status: raffle.status || 'draft',
      bundles: loadedBundles.map((bundle) => ({
        quantity: String(bundle.quantity),
        price: String(bundle.price),
        label: bundle.label || '',
        badge: bundle.badge === 'best' || bundle.badge === 'vip' ? bundle.badge : '',
      })),
      referralEnabled: raffle.referralEnabled === true,
      referralReward: String(raffle.referralRewardTickets || 1),
      blessedNumbers: ((json.data.blessedNumbers || []) as DecoratedBlessedNumber[]).map(
        blessedNumberToDraft
      ),
    }
    setForm(next)
    setVerificationStatus(raffle.verificationStatus || 'none')
    setImage(raffle.image || null)
    setRanges((json.data.ranges || []) as Range[])
    setCounts(nextCounts)
    setTicketsStatus(raffle.ticketsStatus || 'ready')
    setTicketsGenerated(raffle.ticketsGenerated || 0)
    setTicketsTarget(raffle.ticketsTarget || 0)
    baseline.current = JSON.stringify(next)
  }, [])

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const [detailRes, orgRes] = await Promise.all([
          fetch(`/api/admin/raffles/${id}`),
          fetch('/api/admin/org'),
        ])
        const json = await detailRes.json()
        const orgJson = await orgRes.json()
        if (!active) return
        const nextPlan = orgJson.success ? orgJson.data?.org?.plan : 'free'
        setPlan(nextPlan === 'plus' || nextPlan === 'unlimited' ? nextPlan : 'free')
        if (!json.success) throw new Error(json.error || 'No se pudo cargar la rifa')
        applyDetail(json)
      } catch (err: any) {
        if (!active) return
        setError(err.message || 'No se pudo cargar la rifa')
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [id, applyDetail])

  useEffect(() => {
    if (ticketsStatus !== 'generating') return
    const timer = window.setInterval(async () => {
      const detailRes = await fetch(`/api/admin/raffles/${id}`)
      const json = await detailRes.json()
      if (json.success) applyDetail(json)
    }, 2000)
    return () => window.clearInterval(timer)
  }, [id, ticketsStatus, applyDetail])

  const retryTickets = async () => {
    setRetryingTickets(true)
    try {
      const res = await fetch(`/api/admin/raffles/${id}/tickets`, { method: 'POST' })
      const json = await res.json()
      if (!json.success) throw new Error(json.error || 'No se pudo reintentar')
      setTicketsStatus('generating')
    } catch (err: any) {
      toast({
        title: 'Error',
        description: err.message || 'No se pudo reintentar',
        variant: 'destructive',
      })
    } finally {
      setRetryingTickets(false)
    }
  }

  const goToList = () => {
    navigation.leave(() => router.push('/admin/raffles'))
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form) return
    const nextTotal = parseInt(form.total, 10)
    if (!Number.isFinite(nextTotal) || nextTotal < 1) {
      toast({
        title: 'Total inválido',
        description: 'El total de boletos debe ser al menos 1.',
        variant: 'destructive',
      })
      return
    }
    if (nextTotal < counts.taken) {
      toast({
        title: 'Total inválido',
        description: `Hay ${counts.taken.toLocaleString('es-DO')} boletos tomados.`,
        variant: 'destructive',
      })
      return
    }
    const parsedBundles = parseBundleDrafts(form.bundles)
    if ('error' in parsedBundles) {
      toast({
        title: 'Paquete inválido',
        description: parsedBundles.error,
        variant: 'destructive',
      })
      return
    }
    const paid = plan != null && isPaidOrgPlan(plan)
    const totalChanged = nextTotal !== counts.total
    const parsedBlessed = paid
      ? parseBlessedNumberDrafts(
          form.blessedNumbers,
          totalChanged
            ? null
            : ranges.map((range) => ({ start: range.start_number, end: range.end_number }))
        )
      : null
    if (parsedBlessed && 'error' in parsedBlessed) {
      toast({
        title: 'Número bendecido inválido',
        description: parsedBlessed.error,
        variant: 'destructive',
      })
      return
    }
    const endDateError = pastEndDateError(form.endDate)
    if (endDateError) {
      toast({
        title: 'Fecha inválida',
        description: endDateError,
        variant: 'destructive',
      })
      return
    }
    setSaving(true)
    try {
      let imagePath: string | undefined
      if (imageFile) {
        const fd = new FormData()
        fd.append('file', imageFile)
        fd.append('bucket', 'raffle-images')
        const uploadRes = await fetch('/api/admin/upload', { method: 'POST', body: fd })
        const uploadJson = await uploadRes.json()
        if (!uploadJson.success) throw new Error(uploadJson.error)
        imagePath = uploadJson.data.path
      }

      const res = await fetch(`/api/admin/raffles/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: form.title,
          description: form.description,
          ticketPrice: parseFloat(form.ticketPrice),
          minTickets: parseInt(form.minTickets, 10) || 1,
          totalTickets: nextTotal,
          endDate: form.endDate || null,
          featured: form.featured,
          status: form.status,
          ...(imagePath ? { imagePath } : {}),
          bundles: parsedBundles.bundles,
          referralEnabled: form.referralEnabled,
          referralRewardTickets: parseInt(form.referralReward, 10) || 1,
          ...(parsedBlessed && 'numbers' in parsedBlessed
            ? { blessedNumbers: parsedBlessed.numbers }
            : {}),
        }),
      })
      const json = await res.json()
      if (!json.success) {
        if (json.code === 'PLAN_REQUIRED') {
          router.push('/admin/billing?upgrade=plus')
          return
        }
        throw new Error(json.error)
      }
      toast({ title: 'Guardado' })
      navigation.allowNextLeave()
      router.push('/admin/raffles')
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' })
      setSaving(false)
    }
  }

  const handleAddRange = async () => {
    setAddingRange(true)
    try {
      const res = await fetch(`/api/admin/raffles/${id}/ranges`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          start: parseInt(newStart, 10),
          end: parseInt(newEnd, 10),
        }),
      })
      const json = await res.json()
      if (!json.success) throw new Error(json.error)
      toast({ title: 'Rango agregado' })
      setNewStart('')
      setNewEnd('')
      const detail = await fetch(`/api/admin/raffles/${id}`)
      const detailJson = await detail.json()
      if (detailJson.success) {
        const nextCounts = detailJson.data.counts || { total: 0, taken: 0, available: 0, rewardTickets: 0 }
        const nextTotal = String(nextCounts.total)
        setRanges(detailJson.data.ranges || [])
        setCounts(nextCounts)
        setForm((current) => (current ? { ...current, total: nextTotal } : current))
        if (baseline.current) {
          const saved = JSON.parse(baseline.current) as EditorState
          baseline.current = JSON.stringify({ ...saved, total: nextTotal })
        }
      }
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' })
    } finally {
      setAddingRange(false)
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (error || !form) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <p className="text-sm text-destructive">{error || 'Rifa no encontrada'}</p>
        <Button variant="outline" asChild>
          <Link href="/admin/raffles">Volver a rifas</Link>
        </Button>
      </div>
    )
  }

  const available = Math.max(0, (parseInt(form.total, 10) || 0) - counts.taken)

  return (
    <div className="mx-auto max-w-3xl pb-28">
      <div className="mb-6">
        <Link
          href="/admin/raffles"
          className="mb-3 inline-flex items-center text-sm text-muted-foreground hover:text-[#0B2447]"
        >
          <ArrowLeft className="mr-1.5 h-4 w-4" />
          Rifas
        </Link>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <h1 className="text-2xl font-bold text-[#0B2447]">Editar rifa</h1>
          <Button variant="outline" size="sm" className="self-start sm:self-auto" asChild>
            <Link href={`/admin/raffles/${id}/ganadores`}>Ganadores</Link>
          </Button>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Disponibles: {available.toLocaleString('es-DO')} · Tomados:{' '}
          {counts.taken.toLocaleString('es-DO')} · Total: {(parseInt(form.total, 10) || 0).toLocaleString('es-DO')}
          {' · '}
          <a href="#numeros-disponibles" className="font-medium text-[#0B2447] underline-offset-2 hover:underline">
            Ver números disponibles
          </a>
        </p>
      </div>

      <div className="mb-6">
        {plan != null && isPaidOrgPlan(plan) ? (
          <RaffleStatsPanel raffleId={id} />
        ) : plan != null ? (
          <RaffleStatsUpgradeHint />
        ) : null}
      </div>

      <div className="mb-6">
        <TicketGenerationNotice
          raffle={{ ticketsStatus, ticketsGenerated, ticketsTarget }}
          onRetry={retryTickets}
          retrying={retryingTickets}
        />
      </div>

      {verificationStatus === 'verified' ? (
        <div className="mb-6 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Esta rifa está verificada. Si cambias el título, la descripción o la imagen, volverá a
          revisión y saldrá del catálogo hasta que la aprueben de nuevo.
        </div>
      ) : null}

      <form id="raffle-form" onSubmit={handleSave} className="space-y-6">
        <RaffleFormSection title="Datos" description="El nombre y la foto que ve la gente.">
          <div className="space-y-2">
            <Label htmlFor="raffle-title">Título</Label>
            <Input
              id="raffle-title"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="raffle-description">Descripción</Label>
            <Textarea
              id="raffle-description"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              rows={4}
            />
          </div>
          {replacementPreview || image ? (
            <img
              src={replacementPreview || image || ''}
              alt=""
              className="h-28 rounded-md object-cover"
            />
          ) : null}
          <div className="space-y-2">
            <Label htmlFor="raffle-image">Imagen</Label>
            <Input
              id="raffle-image"
              type="file"
              accept="image/*"
              onChange={(e) => setImageFile(e.target.files?.[0] || null)}
            />
          </div>
          <RaffleStatusFields
            status={form.status}
            featured={form.featured}
            onStatus={(status) => setForm({ ...form, status })}
            onFeatured={(featured) => setForm({ ...form, featured })}
          />
        </RaffleFormSection>

        <RaffleFormSection
          title="Fechas y precios"
          description="Cuánto cuesta el boleto y hasta cuándo se vende."
        >
          <div className="space-y-2">
            <Label htmlFor="raffle-end">Fecha de cierre</Label>
            <Input
              id="raffle-end"
              type="datetime-local"
              value={form.endDate}
              onChange={(e) => setForm({ ...form, endDate: e.target.value })}
            />
          </div>
          <RafflePriceFields
            price={form.ticketPrice}
            minTickets={form.minTickets}
            onPrice={(ticketPrice) => setForm({ ...form, ticketPrice })}
            onMinTickets={(minTickets) => setForm({ ...form, minTickets })}
          />
          <RaffleBundleFields bundles={form.bundles} onChange={(bundles) => setForm({ ...form, bundles })} />
          <IncomePreview
            price={parseFloat(form.ticketPrice)}
            total={parseInt(form.total, 10) || 0}
            taken={Math.max(0, counts.taken - (counts.rewardTickets || 0))}
          />
        </RaffleFormSection>

        <RaffleFormSection
          title="Rangos de boletos"
          description="Los números que se pueden comprar."
        >
          <div className="space-y-2">
            <Label htmlFor="raffle-total">Total de boletos</Label>
            <Input
              id="raffle-total"
              type="number"
              min={Math.max(1, counts.taken)}
              value={form.total}
              onChange={(e) => setForm({ ...form, total: e.target.value })}
              required
            />
            <p className="text-xs text-muted-foreground">
              {counts.taken > 0
                ? `No puede ser menor que los ${counts.taken.toLocaleString('es-DO')} boletos tomados.`
                : 'Al guardar se generan o eliminan boletos disponibles para llegar a este total.'}
            </p>
          </div>
          {ranges.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin rangos</p>
          ) : (
            <ul className="space-y-1">
              {ranges.map((range) => (
                <li key={range.id} className="rounded bg-slate-50 px-3 py-2 text-sm">
                  {range.start_number} – {range.end_number} (
                  {range.end_number - range.start_number + 1} boletos)
                </li>
              ))}
            </ul>
          )}
          <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
            <div className="space-y-1">
              <Label htmlFor="range-from" className="text-xs">
                Desde
              </Label>
              <Input
                id="range-from"
                type="number"
                value={newStart}
                onChange={(e) => setNewStart(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="range-to" className="text-xs">
                Hasta
              </Label>
              <Input
                id="range-to"
                type="number"
                value={newEnd}
                onChange={(e) => setNewEnd(e.target.value)}
              />
            </div>
            <Button
              type="button"
              variant="secondary"
              onClick={handleAddRange}
              disabled={addingRange || !newStart || !newEnd}
            >
              {addingRange ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Agregar'}
            </Button>
          </div>
        </RaffleFormSection>

        <RaffleFormSection
          title="Premios"
          description="Boletos extra para quien traiga compradores."
        >
          <RaffleReferralFields
            enabled={form.referralEnabled}
            rewardTickets={form.referralReward}
            onEnabledChange={(referralEnabled) => setForm({ ...form, referralEnabled })}
            onRewardChange={(referralReward) => setForm({ ...form, referralReward })}
          />
        </RaffleFormSection>

        <RaffleBlessedNumberFields
          enabled={plan == null ? null : isPaidOrgPlan(plan)}
          drafts={form.blessedNumbers}
          spans={
            (parseInt(form.total, 10) || 0) === counts.total
              ? ranges.map((range) => ({ start: range.start_number, end: range.end_number }))
              : null
          }
          onChange={(blessedNumbers) => setForm({ ...form, blessedNumbers })}
        />
      </form>

      <div id="numeros-disponibles" className="mt-6 scroll-mt-6">
        <RaffleAvailableNumbers raffleId={id} />
      </div>

      <RaffleSaveBar saving={saving} submitLabel="Guardar" onCancel={goToList} />
    </div>
  )
}
