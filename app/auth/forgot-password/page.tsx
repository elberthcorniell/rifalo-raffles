'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { createClient, hasSupabaseBrowserConfig } from '@/lib/supabase/client'
import {
  RESET_EMAIL_INVALID_MESSAGE,
  RESET_NETWORK_MESSAGE,
  RESET_RESEND_COOLDOWN_SECONDS,
  RESET_SENT_MESSAGE,
  cooldownSecondsLeft,
  isPlausibleEmail,
  passwordLoginPath,
  passwordResetRedirectUrl,
  remainingDelay,
} from '@/lib/password-reset'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card } from '@/components/ui/card'
import { PlatformLogo } from '@/components/platform/PlatformLogo'
import { Loader2 } from 'lucide-react'

const COOLDOWN_KEY = 'rifalo.passwordResetUntil'

function readCooldown(): number {
  try {
    const raw = sessionStorage.getItem(COOLDOWN_KEY)
    if (!raw) return 0
    return cooldownSecondsLeft(Number(raw), Date.now())
  } catch {
    return 0
  }
}

function writeCooldown() {
  try {
    sessionStorage.setItem(
      COOLDOWN_KEY,
      String(Date.now() + RESET_RESEND_COOLDOWN_SECONDS * 1000)
    )
  } catch {
    // Private mode: the in-memory countdown still applies for this view.
  }
}

function sleep(ms: number) {
  if (ms <= 0) return Promise.resolve()
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms)
  })
}

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)
  const [loginPath, setLoginPath] = useState('/login')

  useEffect(() => {
    setLoginPath(passwordLoginPath(window.location.host))
    const left = readCooldown()
    if (left > 0) {
      setSent(true)
      setCooldown(left)
    }
  }, [])

  useEffect(() => {
    if (cooldown <= 0) return
    const id = window.setTimeout(() => setCooldown((current) => Math.max(0, current - 1)), 1000)
    return () => window.clearTimeout(id)
  }, [cooldown])

  const sendLink = async (event: React.SyntheticEvent) => {
    event.preventDefault()
    if (loading || cooldown > 0) return

    setError(null)
    const trimmed = email.trim()
    if (!isPlausibleEmail(trimmed)) {
      setError(RESET_EMAIL_INVALID_MESSAGE)
      return
    }

    setLoading(true)
    const started = Date.now()
    let network = false
    try {
      if (!hasSupabaseBrowserConfig()) {
        network = true
      } else {
        const supabase = createClient()
        // Success is returned when no account exists. Ignore the error object
        // so this screen never says whether the correo is registered.
        await supabase.auth.resetPasswordForEmail(trimmed, {
          redirectTo: passwordResetRedirectUrl(window.location.origin),
        })
      }
    } catch {
      network = true
    }

    await sleep(remainingDelay(Date.now() - started))
    setLoading(false)

    if (network) {
      setError(RESET_NETWORK_MESSAGE)
      return
    }

    setSent(true)
    setCooldown(RESET_RESEND_COOLDOWN_SECONDS)
    writeCooldown()
  }

  const showForm = !sent || !email.trim()

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <Card className="w-full max-w-md p-6 sm:p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <PlatformLogo height={40} variant="dark" />
          </div>
          <h1 className="text-xl font-semibold text-[#0B2447]">¿Olvidaste tu contraseña?</h1>
          <p className="text-muted-foreground text-sm">
            Escribe el correo de tu cuenta y te enviamos un enlace para elegir una nueva.
          </p>
        </div>

        {sent && (
          <p className="text-sm text-[#0B2447] leading-relaxed" aria-live="polite">
            {RESET_SENT_MESSAGE}
          </p>
        )}

        {showForm ? (
          <form onSubmit={sendLink} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="email">Correo</Label>
              <Input
                id="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
                autoFocus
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
              disabled={loading || cooldown > 0}
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : cooldown > 0 ? (
                `Reenviar en ${cooldown}s`
              ) : sent ? (
                'Reenviar enlace'
              ) : (
                'Enviar enlace'
              )}
            </Button>
          </form>
        ) : (
          <div className="space-y-4">
            {error && (
              <p className="text-sm text-red-600 bg-red-50 rounded-md px-3 py-2" role="alert">
                {error}
              </p>
            )}
            <Button
              type="button"
              className="w-full bg-[#FFD000] text-black hover:bg-[#F0C400]"
              disabled={loading || cooldown > 0}
              onClick={sendLink}
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : cooldown > 0 ? (
                `Reenviar en ${cooldown}s`
              ) : (
                'Reenviar enlace'
              )}
            </Button>
          </div>
        )}

        <p className="text-center text-sm text-muted-foreground">
          <Link href={loginPath} className="font-semibold text-black hover:underline">
            Volver a iniciar sesión
          </Link>
        </p>
      </Card>
    </div>
  )
}
