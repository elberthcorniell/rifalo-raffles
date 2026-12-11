'use client'

import { Check, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { PaidOrgPlan } from '@/lib/billing'
import { PAID_PLAN_OFFERS } from '@/lib/plan-offers'

export function PlanUpsellStep({
  onContinue,
  onUpgrade,
  upgrading,
}: {
  onContinue: () => void
  onUpgrade: (plan: PaidOrgPlan) => void
  upgrading: PaidOrgPlan | null
}) {
  return (
    <div className="space-y-5">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-bold leading-snug text-[#111111]">
          Vende más con números bendecidos, tu propia página web y mide tus anuncios
        </h1>
        <p className="text-sm text-muted-foreground">
          Sigue gratis, o pasa a un plan cuando la rifa ya se está moviendo.
        </p>
      </div>

      <div className="divide-y overflow-hidden rounded-xl border border-slate-200">
        {PAID_PLAN_OFFERS.map((plan) => (
          <section key={plan.id} className="space-y-3 bg-white p-4">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-base font-semibold text-[#111111]">{plan.name}</h2>
              <p className="shrink-0 text-[#111111]">
                <span className="text-lg font-bold">US${plan.price}</span>
                <span className="text-xs text-muted-foreground">/mes</span>
              </p>
            </div>
            <ul className="space-y-2">
              {plan.features.map((feature) => (
                <li key={feature} className="flex items-start gap-2 text-sm leading-snug text-[#111111]">
                  <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
            <Button
              type="button"
              className="w-full bg-[#111111] text-white hover:bg-black"
              disabled={upgrading != null}
              onClick={() => {
                if (plan.id === 'free') return
                onUpgrade(plan.id)
              }}
            >
              {upgrading === plan.id ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                `Mejorar a ${plan.name}`
              )}
            </Button>
          </section>
        ))}
      </div>

      <Button
        type="button"
        variant="outline"
        className="w-full"
        disabled={upgrading != null}
        onClick={onContinue}
      >
        Continuar gratis
      </Button>
    </div>
  )
}
