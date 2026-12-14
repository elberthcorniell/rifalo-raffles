import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { freePlanNoticeCopy, type FreePlanNotice } from '@/lib/free-plan-notice'

export function FreePlanUpgradeNotice({ notice }: { notice: FreePlanNotice }) {
  const copy = freePlanNoticeCopy(notice)

  return (
    <section
      aria-label="Aviso para mejorar el plan"
      className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white px-4 py-4 shadow-sm"
    >
      <div className="min-w-0 max-w-2xl">
        <p className="text-sm font-semibold text-[#0B2447]">{copy.title}</p>
        <p className="mt-1 text-sm leading-relaxed text-slate-600">{copy.body}</p>
      </div>
      <Button size="sm" className="shrink-0 bg-[#1976D2] hover:bg-[#1565C0]" asChild>
        <Link href={copy.href}>{copy.cta}</Link>
      </Button>
    </section>
  )
}
