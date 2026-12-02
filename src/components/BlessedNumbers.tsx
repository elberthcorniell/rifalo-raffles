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

export function BlessedNumbers({
  numbers,
  className,
}: {
  numbers: BlessedNumber[] | undefined
  className?: string
}) {
  const brand = useOrgBrand()
  if (!numbers || numbers.length === 0) return null

  let available = 0
  for (const number of numbers) {
    if (number.status === 'disponible') available += 1
  }

  const surface = ticketSurface(brand.primaryColor, brand.secondaryColor)
  const lightText = surface.ink === 'white'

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
      <ul className="grid grid-cols-2 gap-x-3.5 gap-y-3.5 sm:grid-cols-3 md:grid-cols-4">
        {numbers.map((number) => {
          const open = number.status === 'disponible'
          const pending = number.status === 'no_disponible'
          const isWon = number.status === 'ganado'
          return (
            <li key={number.id} className="min-w-0">
              <div className="relative">
                <div
                  className={cn(
                    'absolute inset-0 rounded-xl ring-1 ring-black/10',
                    pending && 'grayscale',
                    isWon && 'opacity-55'
                  )}
                  style={{
                    backgroundImage: `linear-gradient(165deg, ${brand.primaryColor} 0%, ${brand.secondaryColor} 100%)`,
                  }}
                />
                {surface.scrim > 0 && (
                  <div
                    className={cn('absolute inset-0 rounded-xl', isWon && 'opacity-55')}
                    style={{ backgroundColor: `rgba(0,0,0,${surface.scrim})` }}
                  />
                )}
                {open && (
                  <div className="pointer-events-none absolute inset-0 rounded-xl bg-[linear-gradient(115deg,rgba(255,255,255,0.32)_0%,transparent_46%)]" />
                )}
                <div className="relative z-10 pb-2 pt-2.5">
                  <p
                    className={cn(
                      'px-1.5 text-center font-mono text-xl font-bold leading-none tabular-nums tracking-tight sm:text-2xl',
                      lightText ? 'text-white' : 'text-[#0A0A0A]',
                      isWon && 'opacity-55'
                    )}
                  >
                    {number.displayNumber}
                  </p>
                  <div className="relative my-1.5 flex h-3 items-center">
                    <span className="absolute left-0 h-3 w-3 -translate-x-1/2 rounded-full bg-background" />
                    <span
                      className={cn(
                        'mx-3 h-px flex-1 border-t border-dashed',
                        lightText ? 'border-white/65' : 'border-black/25',
                        isWon && 'opacity-55'
                      )}
                    />
                    <span className="absolute right-0 h-3 w-3 translate-x-1/2 rounded-full bg-background" />
                  </div>
                  <p
                    className={cn(
                      'flex min-h-8 items-center justify-center gap-1 text-center text-[11px] font-bold leading-tight',
                      lightText ? 'text-white' : 'text-[#0A0A0A]',
                      isWon ? 'pl-1.5 pr-7 opacity-55' : 'px-1.5'
                    )}
                  >
                    <Clover className="h-3 w-3 shrink-0" aria-hidden />
                    <span className="line-clamp-2 min-w-0 px-0.5">{number.prize}</span>
                  </p>
                </div>
                {isWon && (
                  <span className="absolute bottom-0.5 right-0.5 z-20 flex h-8 w-8 translate-x-1/3 translate-y-1/3 items-center justify-center rounded-full border-2 border-destructive bg-background text-[7px] font-black leading-none tracking-tight text-destructive shadow-sm rotate-[-16deg]">
                    GANADO
                  </span>
                )}
              </div>
              {!isWon && (
                <p
                  className={cn(
                    'mt-1.5 flex items-center justify-center gap-1 text-[10px] font-semibold leading-none',
                    open ? 'text-success' : 'text-muted-foreground'
                  )}
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 shrink-0 rounded-full',
                      open ? 'bg-success' : 'bg-muted-foreground/55'
                    )}
                    aria-hidden
                  />
                  {STATUS_LABEL[number.status]}
                </p>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
