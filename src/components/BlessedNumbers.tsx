import { cn } from '@/lib/utils'
import type { BlessedNumber, BlessedNumberStatus } from '@/types/raffle'

function rowsOf(numbers: BlessedNumber[]) {
  const rows: BlessedNumber[][] = []
  for (let index = 0; index < numbers.length; index += 2) {
    rows.push(numbers.slice(index, index + 2))
  }
  return rows
}

const STATUS_LABEL: Record<BlessedNumberStatus, string> = {
  disponible: 'Disponible',
  no_disponible: 'No disponible',
  ganado: 'Ganado',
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

  const note =
    available > 0
      ? available === 1
        ? 'Queda 1 disponible'
        : `Quedan ${available} disponibles`
      : won === numbers.length
        ? 'Ya tienen dueño'
        : 'En verificación'

  return (
    <section
      className={cn(
        'rounded-lg border border-border bg-card px-5 py-5 text-card-foreground sm:px-6 sm:py-6',
        className
      )}
    >
      <h2 className="text-lg font-semibold tracking-tight">Números bendecidos</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Si compras uno, el premio es tuyo al momento.
      </p>
      <p className="mt-3 text-xs text-muted-foreground">{note}</p>
      <ul className="mt-6">
        {rowsOf(numbers).map((row, rowIndex) => (
          <li
            key={row[0].id}
            className={cn(
              'grid grid-cols-2 gap-x-6',
              rowIndex > 0 && 'mt-4 border-t border-border pt-4'
            )}
          >
            {row.map((number) => {
              const isWon = number.status === 'ganado'
              const isOpen = number.status === 'disponible'
              return (
                <div key={number.id} className="min-w-0">
                  <p
                    className={cn(
                      'font-mono text-[1.75rem] leading-none tabular-nums tracking-tight',
                      isWon
                        ? 'text-muted-foreground line-through decoration-muted-foreground/40'
                        : 'text-foreground'
                    )}
                  >
                    {number.displayNumber}
                  </p>
                  <p
                    className={cn(
                      'mt-2 truncate text-sm font-medium',
                      isWon ? 'text-muted-foreground' : 'text-foreground'
                    )}
                  >
                    {number.prize}
                  </p>
                  <p className={cn('mt-2 text-xs', isOpen ? 'text-primary' : 'text-muted-foreground')}>
                    {STATUS_LABEL[number.status]}
                  </p>
                </div>
              )
            })}
          </li>
        ))}
      </ul>
    </section>
  )
}
