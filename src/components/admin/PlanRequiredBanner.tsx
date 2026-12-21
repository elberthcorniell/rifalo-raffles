'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { PLAN_REQUIRED_ORGANIZER_COPY } from '@/lib/publish-access'

export function PlanRequiredBanner() {
  const [needsPlan, setNeedsPlan] = useState(false)

  useEffect(() => {
    fetch('/api/admin/billing')
      .then((res) => res.json())
      .then((json) => {
        if (json.success && json.data?.needsPlan) setNeedsPlan(true)
      })
      .catch(() => {})
  }, [])

  if (!needsPlan) return null

  return (
    <div className="mb-6 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 flex flex-wrap items-center justify-between gap-3">
      <span>{PLAN_REQUIRED_ORGANIZER_COPY}</span>
      <Button size="sm" className="bg-[#1976D2] hover:bg-[#1565C0]" asChild>
        <Link href="/admin/billing">Activar plan</Link>
      </Button>
    </div>
  )
}
