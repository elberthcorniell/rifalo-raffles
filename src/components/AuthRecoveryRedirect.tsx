'use client'

import { useEffect } from 'react'
import { recoveryRedirectTarget } from '@/lib/password-reset'

/** Password-reset and invite emails can land on the site root. Send them to the reset page. */
export function AuthRecoveryRedirect() {
  useEffect(() => {
    const target = recoveryRedirectTarget(
      window.location.pathname,
      window.location.search,
      window.location.hash
    )
    if (!target) return
    window.location.replace(target)
  }, [])

  return null
}
