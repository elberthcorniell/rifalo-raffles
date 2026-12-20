'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import RaffleBlessedNumberFields from '@/components/admin/RaffleBlessedNumberFields'
import RaffleBundleFields from '@/components/admin/RaffleBundleFields'
import RaffleReferralFields from '@/components/admin/RaffleReferralFields'
import {
  IncomePreview,
  RaffleFormSection,
  RafflePriceFields,
  RaffleSaveBar,
  RaffleStatusFields,
  ticketCountFromRange,
  useUnsavedRaffleChanges,
} from '@/components/admin/RaffleFormChrome'
import { isPaidOrgPlan, type OrgPlan } from '@/lib/billing'
import { parseBlessedNumberDrafts, type BlessedNumberDraft, type TicketSpan } from '@/lib/blessed-numbers'
import { pastEndDateError } from '@/lib/raffle-end-date'
import { parseBundleDrafts, type BundleDraft } from '@/lib/ticket-bundles'
import { useToast } from '@/hooks/use-toast'

const emptyCreate = {
  title: '',
  description: '',
  ticketPrice: '100',
  minTickets: '1',
  endDate: '',
  featured: false,
  status: 'draft',
  rangeStart: '1',
  rangeEnd: '100',
  bundles: [] as BundleDraft[],
  referralEnabled: false,
  referralRewardTickets: '1',
  blessedNumbers: [] as BlessedNumberDraft[],
}

function createSpans(start: string, end: string): TicketSpan[] {
  const from = parseInt(start, 10)
  const to = parseInt(end, 10)
  if (!Number.isInteger(from) || !Number.isInteger(to) || to < from) return []
  return [{ start: from, end: to }]
}

export default function NewRafflePage() {
  const router = useRouter()
  const { toast } = useToast()
  const [plan, setPlan] = useState<OrgPlan | null>(null)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState(emptyCreate)
  const [imageFile, setImageFile] = useState<File | null>(null)
  const dirty =
    JSON.stringify(form) !== JSON.stringify(emptyCreate) || imageFile != null
  const navigation = useUnsavedRaffleChanges(dirty && !creating)

  useEffect(() => {
    fetch('/api/admin/org')
      .then((res) => res.json())
      .then((json) => {
        const nextPlan = json.success ? json.data?.org?.plan : 'free'
        setPlan(nextPlan === 'plus' || nextPlan === 'unlimited' ? nextPlan : 'free')
      })
      .catch(() => setPlan('free'))
  }, [])

  const goToList = () => {
    navigation.leave(() => router.push('/admin/raffles'))
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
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
    const parsedBlessed = paid
      ? parseBlessedNumberDrafts(form.blessedNumbers, createSpans(form.rangeStart, form.rangeEnd))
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
    setCreating(true)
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

      const res = await fetch('/api/admin/raffles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: form.title,
          description: form.description,
          ticketPrice: parseFloat(form.ticketPrice),
          minTickets: parseInt(form.minTickets, 10) || 1,
          endDate: form.endDate || null,
          featured: form.featured,
          status: form.status,
          imagePath,
          rangeStart: parseInt(form.rangeStart, 10),
          rangeEnd: parseInt(form.rangeEnd, 10),
          bundles: parsedBundles.bundles,
          referralEnabled: form.referralEnabled,
          referralRewardTickets: parseInt(form.referralRewardTickets, 10) || 1,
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

      toast({ title: 'Rifa creada', description: 'Los boletos fueron generados.' })
      navigation.allowNextLeave()
      router.push('/admin/raffles')
    } catch (err: any) {
      toast({
        title: 'Error',
        description: err.message || 'No se pudo crear la rifa',
        variant: 'destructive',
      })
      setCreating(false)
    }
  }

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
        <h1 className="text-2xl font-bold text-[#0B2447]">Nueva rifa</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Crea la rifa y el rango inicial de boletos.
        </p>
      </div>

      <form id="raffle-form" onSubmit={handleCreate} className="space-y-6">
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
          <RaffleBundleFields
            bundles={form.bundles}
            onChange={(bundles) => setForm({ ...form, bundles })}
          />
          <IncomePreview
            price={parseFloat(form.ticketPrice)}
            total={ticketCountFromRange(form.rangeStart, form.rangeEnd)}
          />
        </RaffleFormSection>

        <RaffleFormSection
          title="Rangos de boletos"
          description="Los números que se pueden comprar."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="range-start">Número inicial</Label>
              <Input
                id="range-start"
                type="number"
                min="0"
                value={form.rangeStart}
                onChange={(e) => setForm({ ...form, rangeStart: e.target.value })}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="range-end">Número final</Label>
              <Input
                id="range-end"
                type="number"
                min="0"
                value={form.rangeEnd}
                onChange={(e) => setForm({ ...form, rangeEnd: e.target.value })}
                required
              />
            </div>
          </div>
        </RaffleFormSection>

        <RaffleFormSection
          title="Premios"
          description="Boletos extra para quien traiga compradores."
        >
          <RaffleReferralFields
            enabled={form.referralEnabled}
            rewardTickets={form.referralRewardTickets}
            onEnabledChange={(referralEnabled) => setForm({ ...form, referralEnabled })}
            onRewardChange={(referralRewardTickets) => setForm({ ...form, referralRewardTickets })}
          />
        </RaffleFormSection>

        <RaffleBlessedNumberFields
          enabled={plan == null ? null : isPaidOrgPlan(plan)}
          drafts={form.blessedNumbers}
          spans={createSpans(form.rangeStart, form.rangeEnd)}
          onChange={(blessedNumbers) => setForm({ ...form, blessedNumbers })}
        />
      </form>

      <RaffleSaveBar saving={creating} submitLabel="Crear rifa" onCancel={goToList} />
    </div>
  )
}
