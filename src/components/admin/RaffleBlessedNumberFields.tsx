import Link from 'next/link'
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
import {
  formatTicketNumber,
  numberInSpans,
  padWidthForSpans,
  type BlessedNumberDraft,
  type TicketSpan,
} from '@/lib/blessed-numbers'
import { Plus, Trash2 } from 'lucide-react'

function parseDraftNumber(value: string): number | null {
  const text = value.trim()
  if (!/^\d+$/.test(text)) return null
  const number = Number(text)
  return Number.isSafeInteger(number) ? number : null
}

export default function RaffleBlessedNumberFields({
  enabled,
  drafts,
  spans,
  onChange,
}: {
  enabled: boolean | null
  drafts: BlessedNumberDraft[]
  spans: TicketSpan[] | null
  onChange: (drafts: BlessedNumberDraft[]) => void
}) {
  if (enabled == null) {
    return (
      <div className="rounded-md border bg-slate-50 px-3 py-3 text-sm text-muted-foreground">
        Números bendecidos
      </div>
    )
  }

  if (!enabled) {
    return (
      <div className="space-y-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-900">
        <div>
          <h3 className="font-semibold">Números bendecidos</h3>
          <p className="mt-1">
            Premios al instante en números que tú eliges. Quien compre ese boleto se lo gana de una
            vez: más razones para comprar hoy.
          </p>
          <p className="mt-1">Disponible en los planes Plus e Ilimitado.</p>
        </div>
        <Button asChild size="sm" className="bg-[#1976D2] hover:bg-[#1565C0]">
          <Link href="/admin/billing">Mejorar plan</Link>
        </Button>
      </div>
    )
  }

  const pad = spans ? padWidthForSpans(spans) : 4

  const update = (index: number, patch: Partial<BlessedNumberDraft>) => {
    onChange(
      drafts.map((draft, i) =>
        i === index ? { ...draft, ...patch, status: undefined } : draft
      )
    )
  }

  return (
    <div className="space-y-3 rounded-md border bg-slate-50 px-3 py-3">
      <div>
        <h3 className="font-semibold text-sm">Números bendecidos</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Elige números de esta rifa y ponles un premio. Quien compre ese boleto se lo gana al
          momento: más razones para comprar hoy.
        </p>
      </div>

      {drafts.map((draft, index) => {
        const parsed = parseDraftNumber(draft.number)
        const outOfRange =
          spans != null && parsed != null && !numberInSpans(parsed, spans)
        const numberId = `blessed-number-${index}`
        const prizeId = `blessed-prize-${index}`
        return (
          <div key={index} className="space-y-2 rounded-md border bg-white p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                {parsed == null ? `Número ${index + 1}` : formatTicketNumber(parsed, pad)}
                {draft.status === 'ganado' ? ' · Ganado' : ''}
                {draft.status === 'no_disponible' ? ' · No disponible' : ''}
                {draft.status === 'disponible' ? ' · Disponible' : ''}
              </p>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Quitar número bendecido"
                onClick={() => onChange(drafts.filter((_, i) => i !== index))}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor={numberId} className="text-xs">
                  Número
                </Label>
                <Input
                  id={numberId}
                  inputMode="numeric"
                  value={draft.number}
                  onChange={(e) => update(index, { number: e.target.value })}
                  placeholder="1111"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Premio</Label>
                <Select
                  value={draft.prizeKind}
                  onValueChange={(value) =>
                    update(index, { prizeKind: value === 'text' ? 'text' : 'amount' })
                  }
                >
                  <SelectTrigger aria-label="Tipo de premio">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="amount">Monto (RD$)</SelectItem>
                    <SelectItem value="text">Texto</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor={prizeId} className="text-xs">
                  {draft.prizeKind === 'amount' ? 'Monto' : 'Descripción'}
                </Label>
                <Input
                  id={prizeId}
                  type={draft.prizeKind === 'amount' ? 'number' : 'text'}
                  min={draft.prizeKind === 'amount' ? '0.01' : undefined}
                  step={draft.prizeKind === 'amount' ? '0.01' : undefined}
                  inputMode={draft.prizeKind === 'amount' ? 'decimal' : 'text'}
                  maxLength={draft.prizeKind === 'text' ? 80 : undefined}
                  value={draft.prize}
                  onChange={(e) => update(index, { prize: e.target.value })}
                  placeholder={draft.prizeKind === 'amount' ? '50000' : 'Una moto'}
                />
              </div>
            </div>
            {outOfRange ? (
              <p className="text-xs text-red-600">Ese número no está entre los boletos de esta rifa.</p>
            ) : null}
          </div>
        )
      })}

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() =>
          onChange([...drafts, { number: '', prizeKind: 'amount', prize: '' }])
        }
      >
        <Plus className="mr-2 h-4 w-4" />
        Agregar número
      </Button>
    </div>
  )
}
