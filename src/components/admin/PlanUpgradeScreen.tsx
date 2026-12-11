'use client'

import Link from 'next/link'
import { Check, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { adminBillingUpgradePath, type PaidOrgPlan } from '@/lib/billing'
import { planOffer } from '@/lib/plan-offers'
import { PLAN_LABEL, upgradeProof } from '@/lib/plan-upgrade'

export function PlanUpgradeScreen({
  feature,
  plan,
  heading = 'h1',
}: {
  feature: string
  plan: PaidOrgPlan
  heading?: 'h1' | 'h2'
}) {
  const offer = planOffer(plan)
  const Title = heading

  return (
    <div className="max-w-lg">
      <p className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
        {PLAN_LABEL[plan]}
      </p>
      <Title className="mt-3 text-2xl font-bold tracking-tight text-[#0B2447]">{feature}</Title>
      <p className="mt-2 text-sm text-muted-foreground">
        Esta función es parte del plan {PLAN_LABEL[plan]}.
      </p>
      <p className="mt-4 text-sm leading-relaxed text-[#0B2447]">{upgradeProof(plan)}</p>

      <p className="mt-6 text-3xl font-bold text-[#0B2447]">
        {offer.price === 0 ? 'Gratis' : `US$${offer.price}`}
        {offer.price > 0 && (
          <span className="text-sm font-normal text-muted-foreground">/mes</span>
        )}
      </p>
      <ul className="mt-5 space-y-2">
        {offer.features.map((item) => (
          <li key={item} className="flex items-start gap-2 text-sm">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#1976D2]" aria-hidden="true" />
            <span>{item}</span>
          </li>
        ))}
      </ul>

      <div className="mt-6 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
        <Button asChild className="w-full bg-[#1976D2] hover:bg-[#1565C0] sm:w-auto">
          <Link href={adminBillingUpgradePath(plan)}>Mejorar ahora</Link>
        </Button>
        <Link
          href="/admin/billing"
          className="text-center text-sm text-[#1976D2] hover:underline sm:text-left"
        >
          Ver todos los planes
        </Link>
      </div>
    </div>
  )
}
