import { Badge } from '@/components/ui/badge'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import type { BlessedNumber } from '@/types/raffle'

export function BlessedNumbers({
  numbers,
  className,
}: {
  numbers: BlessedNumber[] | undefined
  className?: string
}) {
  if (!numbers || numbers.length === 0) return null

  let available = 0
  for (const number of numbers) {
    if (number.status === 'disponible') available += 1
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
        {numbers.map((number) => {
          const won = number.status === 'ganado'
          return (
            <li
              key={number.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border py-3 first:border-t-0"
            >
              <span className="font-mono text-base font-semibold tabular-nums tracking-wide">
                {number.displayNumber}
              </span>
              <span className="min-w-0 flex-1 text-sm font-medium">{number.prize}</span>
              <Badge
                variant="outline"
                className={
                  won
                    ? 'border-transparent bg-slate-100 text-slate-500'
                    : 'border-green-200 bg-green-50 text-green-800'
                }
              >
                {won ? 'Ganado' : 'Disponible'}
              </Badge>
            </li>
          )
        })}
      </ul>
      {available > 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">
          {available === 1
            ? 'Queda 1 número disponible.'
            : `Quedan ${available} números disponibles.`}
        </p>
      ) : (
        <p className="mt-3 text-xs text-muted-foreground">Estos números ya tienen dueño.</p>
      )}
    </Card>
  )
}
