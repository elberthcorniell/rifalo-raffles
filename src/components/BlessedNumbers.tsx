import { cn } from '@/lib/utils'
import type { BlessedNumber, BlessedNumberStatus } from '@/types/raffle'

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
    <section className={cn('space-y-2.5', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-secondary">
          Números bendecidos
        </h2>
        <p className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          {note}
        </p>
      </div>
      <ul className="grid grid-cols-2 gap-2 min-[420px]:grid-cols-3 md:grid-cols-3">
        {numbers.map((number) => {
          const open = number.status === 'disponible'
          const isWon = number.status === 'ganado'
          return (
            <li
              key={number.id}
              className={cn(
                'min-w-0 rounded-2xl border px-2.5 py-2 text-center',
                open &&
                  'border-secondary bg-secondary text-secondary-foreground shadow-[0_0_18px_hsl(var(--secondary)/0.45)]',
                !open && 'border-border bg-muted/50 text-muted-foreground'
              )}
            >
              <p
                className={cn(
                  'font-mono text-base font-semibold leading-none tabular-nums',
                  isWon && 'line-through decoration-current/60'
                )}
              >
                {number.displayNumber}
              </p>
              <p
                className={cn(
                  'mt-1 truncate text-xs font-bold leading-tight',
                  open ? 'text-secondary-foreground' : 'text-foreground/70'
                )}
              >
                {number.prize}
              </p>
              <p
                className={cn(
                  'mt-1 text-[10px] font-bold uppercase tracking-[0.14em]',
                  open ? 'text-secondary-foreground/80' : 'text-muted-foreground'
                )}
              >
                {STATUS_LABEL[number.status]}
              </p>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
