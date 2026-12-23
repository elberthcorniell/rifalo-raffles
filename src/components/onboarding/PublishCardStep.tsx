'use client'

import { Check, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { PaidOrgPlan } from '@/lib/billing'
import { PAID_PLAN_OFFERS } from '@/lib/plan-offers'
import {
  PUBLISH_CARD_BUTTON,
  PUBLISH_CARD_COPY,
  PUBLISH_CARD_DEBIT_COPY,
  PUBLISH_CARD_TRIAL_COPY,
} from '@/lib/publish-access'
import { reportTrialFunnel } from '@/lib/trial-funnel-client'
import { useEffect } from 'react'

export function PublishCardStep({
  plan,
  onPlanChange,
  onPublish,
  loading,
  trialEligible,
}: {
  plan: PaidOrgPlan
  onPlanChange: (plan: PaidOrgPlan) => void
  onPublish: () => void
  loading: boolean
  trialEligible: boolean
}) {
  useEffect(() => {
    reportTrialFunnel('plan_step_viewed', { plan, trial: trialEligible })
  }, [plan, trialEligible])

  return (
    <div className="space-y-5">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-bold leading-snug text-[#111111]">
          {PUBLISH_CARD_BUTTON}
        </h1>
        <p className="text-sm leading-relaxed text-[#111111]">{PUBLISH_CARD_COPY}</p>
        <p className="text-sm text-muted-foreground">{PUBLISH_CARD_DEBIT_COPY}</p>
        {trialEligible ? (
          <p className="text-xs font-medium text-[#1976D2]">{PUBLISH_CARD_TRIAL_COPY}</p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Esta cuenta ya usó la prueba. El plan se activa al confirmar la tarjeta.
          </p>
        )}
      </div>

      <div className="divide-y overflow-hidden rounded-xl border border-slate-200">
        {PAID_PLAN_OFFERS.map((offer) => {
          const selected = plan === offer.id
          return (
            <button
              key={offer.id}
              type="button"
              className={`w-full space-y-3 p-4 text-left ${
                selected ? 'bg-slate-50' : 'bg-white'
              }`}
              onClick={() => {
                if (offer.id === 'plus' || offer.id === 'unlimited') {
                  onPlanChange(offer.id)
                  reportTrialFunnel('plan_selected', { plan: offer.id, trial: trialEligible })
                }
              }}
            >
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-base font-semibold text-[#111111]">
                  {offer.name}
                  {(offer.id === 'plus' || offer.id === 'unlimited') && trialEligible ? (
                    <span className="ml-2 rounded-full bg-[#FFD000]/40 px-2 py-0.5 text-[11px] font-medium">
                      7 días de prueba
                    </span>
                  ) : null}
                </h2>
                <p className="shrink-0 text-[#111111]">
                  <span className="text-lg font-bold">US${offer.price}</span>
                  <span className="text-xs text-muted-foreground">/mes</span>
                </p>
              </div>
              <ul className="space-y-2">
                {offer.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2 text-sm leading-snug text-[#111111]">
                    <Check className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </button>
          )
        })}
      </div>

      <Button
        type="button"
        className="w-full bg-[#FFD000] text-black hover:bg-[#F0C400]"
        disabled={loading}
        onClick={onPublish}
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : PUBLISH_CARD_BUTTON}
      </Button>
    </div>
  )
}
