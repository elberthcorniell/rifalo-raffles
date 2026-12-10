'use client'

import { Clover } from 'lucide-react'
import { useOrgBrand } from '@/components/OrgBrandProvider'
import { bestForegroundOn, contrastRatio, mixHex } from '@/lib/colors'
import { cn } from '@/lib/utils'
import type { BlessedNumber, BlessedNumberStatus } from '@/types/raffle'

const STATUS_LABEL: Record<BlessedNumberStatus, string> = {
  disponible: 'Disponible',
  no_disponible: 'No disponible',
  ganado: 'Ganado',
}

function whiteContrast(hex: string) {
  return contrastRatio('#FFFFFF', hex) ?? 0
}

/** White numbers when the gradient can hold them. Light brands use dark text.
 *  Mixed brands keep white text and the smallest black veil that still reads. */
function ticketSurface(primary: string, secondary: string) {
  const mid = mixHex(primary, secondary, 0.5)
  const worst = Math.min(whiteContrast(primary), whiteContrast(secondary), whiteContrast(mid))
  if (worst >= 4.5) return { ink: 'white' as const, scrim: 0 }
  const bothLight =
    whiteContrast(primary) < 4.5 &&
    whiteContrast(secondary) < 4.5 &&
    bestForegroundOn(mid) !== '#FFFFFF'
  if (bothLight) return { ink: 'dark' as const, scrim: 0 }

  const lighter = whiteContrast(primary) < whiteContrast(secondary) ? primary : secondary
  let low = 0
  let high = 0.72
  for (let step = 0; step < 10; step += 1) {
    const amount = (low + high) / 2
    if (whiteContrast(mixHex(lighter, '#000000', amount)) >= 4.5) high = amount
    else low = amount
  }
  return { ink: 'white' as const, scrim: high }
}

function BlessedTicket({
  number,
  primary,
  secondary,
  scrim,
  lightText,
  compact,
  holeClassName,
}: {
  number: BlessedNumber
  primary: string
  secondary: string
  scrim: number
  lightText: boolean
  compact: boolean
  holeClassName: string
}) {
  const open = number.status === 'disponible'
  const pending = number.status === 'no_disponible'
  const isWon = number.status === 'ganado'
  const radius = compact ? 'rounded-lg' : 'rounded-xl'
  const hole = compact ? 'h-2 w-2' : 'h-3 w-3'

  return (
    <>
      <div
        className={cn('relative', compact && 'w-[4.75rem]')}
        aria-label={
          compact
            ? `${number.displayNumber}, ${number.prize}, ${STATUS_LABEL[number.status]}`
            : undefined
        }
      >
        <div
          className={cn(
            'absolute inset-0 ring-1 ring-black/10',
            radius,
            pending && 'grayscale',
            isWon && 'opacity-55'
          )}
          style={{
            backgroundImage: `linear-gradient(165deg, ${primary} 0%, ${secondary} 100%)`,
          }}
        />
        {scrim > 0 && (
          <div
            className={cn('absolute inset-0', radius, isWon && 'opacity-55')}
            style={{ backgroundColor: `rgba(0,0,0,${scrim})` }}
          />
        )}
        {open && (
          <div
            className={cn(
              'pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,rgba(255,255,255,0.32)_0%,transparent_46%)]',
              radius
            )}
          />
        )}
        <div className={cn('relative z-10', compact ? 'pb-1 pt-1' : 'pb-2 pt-2.5')}>
          <p
            className={cn(
              'text-center font-mono font-bold leading-none tabular-nums tracking-tight',
              compact
                ? 'px-1 text-[13px]'
                : 'px-1.5 text-xl sm:text-2xl',
              lightText ? 'text-white' : 'text-[#0A0A0A]',
              isWon && 'opacity-55'
            )}
          >
            {number.displayNumber}
          </p>
          <div className={cn('relative flex items-center', compact ? 'my-0.5 h-2' : 'my-1.5 h-3')}>
            <span className={cn('absolute left-0 -translate-x-1/2 rounded-full', hole, holeClassName)} />
            <span
              className={cn(
                'h-px flex-1 border-t border-dashed',
                compact ? 'mx-2' : 'mx-3',
                lightText ? 'border-white/65' : 'border-black/25',
                isWon && 'opacity-55'
              )}
            />
            <span className={cn('absolute right-0 translate-x-1/2 rounded-full', hole, holeClassName)} />
          </div>
          <p
            className={cn(
              'flex items-center justify-center text-center font-bold',
              compact
                ? 'gap-0.5 px-1 text-[8px] leading-none'
                : 'min-h-8 gap-1 px-1.5 text-[11px] leading-tight',
              lightText ? 'text-white' : 'text-[#0A0A0A]',
              isWon && 'opacity-55'
            )}
          >
            <Clover className={cn('shrink-0', compact ? 'h-2 w-2' : 'h-3 w-3')} aria-hidden />
            <span className={cn('min-w-0', compact ? 'truncate' : 'line-clamp-2')}>{number.prize}</span>
          </p>
        </div>
      </div>
      {compact ? null : (
        <p
          className={cn(
            'mt-1.5 flex items-center justify-center gap-1 text-[10px] font-semibold leading-none',
            open && 'text-success',
            pending && 'text-muted-foreground',
            isWon && 'text-destructive'
          )}
        >
          <span
            className={cn(
              'h-1.5 w-1.5 shrink-0 rounded-full',
              open && 'bg-success',
              pending && 'bg-muted-foreground/55',
              isWon && 'bg-destructive'
            )}
            aria-hidden
          />
          {STATUS_LABEL[number.status]}
        </p>
      )}
    </>
  )
}

export function BlessedNumbers({
  numbers,
  className,
  layout = 'grid',
  onSelect,
}: {
  numbers: BlessedNumber[] | undefined
  className?: string
  /** `strip` is the purchase dialog: label, then one scrolling row of small tickets. */
  layout?: 'grid' | 'strip'
  /** When set, each ticket in the grid opens the purchase flow. */
  onSelect?: (number: BlessedNumber) => void
}) {
  const brand = useOrgBrand()
  if (!numbers || numbers.length === 0) return null

  const surface = ticketSurface(brand.primaryColor, brand.secondaryColor)
  const lightText = surface.ink === 'white'
  const compact = layout === 'strip'

  if (layout === 'strip') {
    return (
      <div className={cn('w-full min-w-0 space-y-1.5', className)}>
        <p className="text-[11px] font-medium leading-none text-white/45">Números bendecidos</p>
        <div className="flex w-full min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto overscroll-x-contain whitespace-nowrap touch-pan-x [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          <ul className="flex shrink-0 flex-nowrap items-center gap-1.5">
            {numbers.map((number) => (
              <li key={number.id} className="w-[4.75rem] shrink-0">
                <BlessedTicket
                  number={number}
                  primary={brand.primaryColor}
                  secondary={brand.secondaryColor}
                  scrim={surface.scrim}
                  lightText={lightText}
                  compact
                  holeClassName="bg-[#101010]"
                />
              </li>
            ))}
          </ul>
        </div>
      </div>
    )
  }

  let available = 0
  for (const number of numbers) {
    if (number.status === 'disponible') available += 1
  }

  return (
    <section className={cn(className)}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold tracking-tight text-foreground">
          <Clover className="h-4 w-4 shrink-0" aria-hidden />
          Números bendecidos
        </h2>
        <p className="shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
          {available === 1 ? 'Queda 1' : `Quedan ${available}`}
        </p>
      </div>
      <ul className="grid grid-cols-3 gap-x-2.5 gap-y-3.5 md:grid-cols-4">
        {numbers.map((number) => {
          const ticket = (
            <BlessedTicket
              number={number}
              primary={brand.primaryColor}
              secondary={brand.secondaryColor}
              scrim={surface.scrim}
              lightText={lightText}
              compact={compact}
              holeClassName="bg-background"
            />
          )
          return (
            <li key={number.id} className="min-w-0">
              {onSelect ? (
                <button
                  type="button"
                  onClick={() => onSelect(number)}
                  className="w-full rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {ticket}
                </button>
              ) : (
                ticket
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
