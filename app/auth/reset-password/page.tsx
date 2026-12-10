'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { authErrorMessage } from '@/lib/auth-errors'
import {
  FORGOT_PASSWORD_PATH,
  PASSWORD_MIN_LENGTH,
  RESET_LINK_INVALID_MESSAGE,
  newPasswordError,
  passwordLoginHref,
  passwordLoginPath,
  readRecoveryLink,
} from '@/lib/password-reset'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card } from '@/components/ui/card'
import { PlatformLogo } from '@/components/platform/PlatformLogo'
import { Loader2 } from 'lucide-react'

type Phase = 'checking' | 'ready' | 'invalid' | 'done'

/**
 * The browser client is PKCE and exchanges `?code=` itself during initialize,
 * then emits PASSWORD_RECOVERY. Implicit invite links and token_hash links
 * are not exchanged that way, so those are applied here.
 */
async function establishRecovery(supabase: SupabaseClient): Promise<boolean> {
  const link = readRecoveryLink(window.location.search, window.location.hash)

  if (link.kind === 'session') {
    const { error } = await supabase.auth.setSession({
      access_token: link.accessToken,
      refresh_token: link.refreshToken,
    })
    return !error
  }

  if (link.kind === 'token_hash') {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: link.tokenHash,
      type: link.type,
    })
    return !error
  }

  if (link.kind !== 'code') return false

  return new Promise((resolve) => {
    let settled = false
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      subscription.unsubscribe()
      resolve(ok)
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' && session) {
        finish(true)
        return
      }
      if (event !== 'INITIAL_SESSION') return
      const codeLeft = new URL(window.location.href).searchParams.get('code')
      finish(Boolean(session) && !codeLeft)
    })
  })
}

export default function ResetPasswordPage() {
  const [phase, setPhase] = useState<Phase>('checking')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loginPath, setLoginPath] = useState('/login')

  useEffect(() => {
    setLoginPath(passwordLoginPath(window.location.host))
    let supabase
    try {
      supabase = createClient()
    } catch {
      setPhase('invalid')
      return
    }
    let cancelled = false

    void establishRecovery(supabase)
      .then((ok) => {
        if (cancelled) return
        if (!ok) {
          setPhase('invalid')
          return
        }
        window.history.replaceState(null, '', '/auth/reset-password')
        setPhase('ready')
      })
      .catch(() => {
        if (!cancelled) setPhase('invalid')
      })

    return () => {
      cancelled = true
    }
  }, [])

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)

    const ruleError = newPasswordError(password, confirm)
    if (ruleError) {
      setError(ruleError)
      return
    }

    setLoading(true)
    try {
      const supabase = createClient()
      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) {
        setError(authErrorMessage(updateError, 'No se pudo actualizar la contraseña'))
        return
      }
      try {
        await supabase.auth.signOut()
      } catch {
        // The password is already saved. Login still accepts it.
      }
      setPhase('done')
      window.location.assign(passwordLoginHref(window.location.host))
    } catch {
      setError('No se pudo actualizar la contraseña')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <Card className="w-full max-w-md p-6 sm:p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <PlatformLogo height={40} variant="dark" />
          </div>
          <h1 className="text-xl font-semibold text-[#0B2447]">Elige una contraseña nueva</h1>
        </div>

        {phase === 'done' ? (
          <div className="space-y-4 text-center">
            <p className="text-sm text-[#0B2447]">Tu contraseña ya está actualizada.</p>
            <Button asChild className="w-full bg-[#FFD000] text-black hover:bg-[#F0C400]">
              <Link href={`${loginPath}?reset=1`}>Iniciar sesión</Link>
            </Button>
          </div>
        ) : phase === 'checking' ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : phase === 'invalid' ? (
          <div className="space-y-4">
            <p className="text-sm text-red-600 bg-red-50 rounded-md px-3 py-2" role="alert">
              {RESET_LINK_INVALID_MESSAGE}
            </p>
            <Button asChild className="w-full bg-[#FFD000] text-black hover:bg-[#F0C400]">
              <Link href={FORGOT_PASSWORD_PATH}>Pedir un enlace nuevo</Link>
            </Button>
            <p className="text-center text-sm text-muted-foreground">
              <Link href={loginPath} className="font-semibold text-black hover:underline">
                Volver a iniciar sesión
              </Link>
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="password">Nueva contraseña</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                minLength={PASSWORD_MIN_LENGTH}
                autoComplete="new-password"
                autoFocus
              />
              <p className="text-xs text-muted-foreground">Mínimo {PASSWORD_MIN_LENGTH} caracteres.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm">Confirmar contraseña</Label>
              <Input
                id="confirm"
                type="password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                required
                minLength={PASSWORD_MIN_LENGTH}
                autoComplete="new-password"
              />
            </div>

            {error && (
              <p className="text-sm text-red-600 bg-red-50 rounded-md px-3 py-2" role="alert">
                {error}
              </p>
            )}

            <Button
              type="submit"
              className="w-full bg-[#FFD000] text-black hover:bg-[#F0C400]"
              disabled={loading}
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Guardar contraseña'}
            </Button>
          </form>
        )}
      </Card>
    </div>
  )
}
