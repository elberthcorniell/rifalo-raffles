import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import type { BlessedNumber, BlessedNumberStatus } from '@/types/raffle'

const STATUS_LABEL: Record<BlessedNumberStatus, string> = {
  disponible: 'Disponible',
  no_disponible: 'No disponible',
  ganado: 'Ganado',
}

const STATUS_CLASS: Record<BlessedNumberStatus, string> = {
  disponible: 'border-green-200 bg-green-50 text-green-800',
  no_disponible: 'border-stone-300 bg-stone-50 text-stone-700',
  ganado: 'border-transparent bg-slate-100 text-slate-500',
}

export function BlessedNumbers({
  numbers,
  className,
}: {
  numbers: BlessedNumber[] | undefined
  className?: string
}) {
  if (!numbers || numbers.length === 0) return null

  let available = 0
  let won = 0
  for (const number of numbers) {
    if (number.status === 'disponible') available += 1
    if (number.status === 'ganado') won += 1
  }

  return (
    <Card className={cn('p-6', className)}>
      <div className="space-y-1">
        <h2 className="text-lg font-semibold text-foreground">Números bendecidos</h2>
        <p className="text-sm text-muted-foreground">
          Si compras uno de estos números, el premio es tuyo al momento. Más razones para comprar
          hoy.
        </p>
      </div>
      <ul className="mt-4">
        {numbers.map((number) => (
          <li
            key={number.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border py-3 first:border-t-0"
          >
            <span className="font-mono text-base font-semibold tabular-nums tracking-wide">
              {number.displayNumber}
            </span>
            <span className="min-w-0 flex-1 text-sm font-medium">{number.prize}</span>
            <Badge variant="outline" className={STATUS_CLASS[number.status]}>
              {STATUS_LABEL[number.status]}
            </Badge>
          </li>
        ))}
      </ul>
      {available > 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">
          {available === 1
            ? 'Queda 1 número disponible.'
            : `Quedan ${available} números disponibles.`}
        </p>
      ) : won === numbers.length ? (
        <p className="mt-3 text-xs text-muted-foreground">Estos números ya tienen dueño.</p>
      ) : (
        <p className="mt-3 text-xs text-muted-foreground">
          Los que faltan se están verificando.
        </p>
      )}
    </Card>
  )
}
