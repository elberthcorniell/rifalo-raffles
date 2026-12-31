'use client'

import { useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'

export default function PurchaseDetailRedirect() {
  const router = useRouter()
  const params = useParams<{ id: string }>()
  useEffect(() => {
    const id = params.id
    router.replace(id ? `/admin/purchases?purchase=${encodeURIComponent(id)}` : '/admin/purchases')
  }, [router, params.id])
  return null
}
