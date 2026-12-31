'use client'

import { Suspense, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { getSessionHandoffUrl } from '@/lib/auth-handoff'
import { authErrorMessage } from '@/lib/auth-errors'
import { FORGOT_PASSWORD_PATH, PASSWORD_UPDATED_MESSAGE, isPasswordResetNotice } from '@/lib/password-reset'
import { isSuperadminEmail, safeSuperadminNext } from '@/lib/superadmin'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card } from '@/components/ui/card'
import { Loader2 } from 'lucide-react'
import { PlatformLogo } from '@/components/platform/PlatformLogo'

function PlatformLoginForm() {
  const searchParams = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const passwordUpdated = isPasswordResetNotice(searchParams.get('reset'))

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const loginRes = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const loginJson = await loginRes.json().catch(() => ({}))

      if (!loginRes.ok) {
        setError(
          typeof loginJson.error === 'string'
            ? loginJson.error
            : authErrorMessage({ code: loginJson.code, message: loginJson.error })
        )
        return
      }

      const next = safeSuperadminNext(searchParams.get('next'))
      if (next && isSuperadminEmail(loginJson.user?.email || email)) {
        window.location.href = next
        return
      }

      const res = await fetch('/api/platform/me/orgs')
      const json = await res.json()

      if (!json.success || !json.data?.length) {
        // No org yet — send to signup to create one
        window.location.href = '/signup'
        return
      }

      const session = loginJson.session
      const adminUrl = json.data[0].adminUrl
      window.location.href =
        session?.access_token && session.refresh_token
          ? getSessionHandoffUrl(adminUrl, session)
          : adminUrl
    } catch {
      setError('Error al iniciar sesión')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <Card className="w-full max-w-md p-8 space-y-6">
        <div className="text-center space-y-2">
          <div className="flex justify-center">
            <PlatformLogo height={40} variant="dark" />
          </div>
          <p className="text-muted-foreground text-sm">Accede a tu panel</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">Correo</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Contraseña</Label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
            />
          </div>
          <div className="flex justify-end">
            <Link
              href={FORGOT_PASSWORD_PATH}
              className="text-sm text-muted-foreground hover:text-black hover:underline"
            >
              ¿Olvidaste tu contraseña?
            </Link>
          </div>

          {passwordUpdated && !error && (
            <p className="text-sm text-green-800 bg-green-50 rounded-md px-3 py-2">
              {PASSWORD_UPDATED_MESSAGE}
            </p>
          )}

          {error && (
            <p className="text-sm text-red-600 bg-red-50 rounded-md px-3 py-2">{error}</p>
          )}

          <Button
            type="submit"
            className="w-full bg-[#FFD000] text-black hover:bg-[#F0C400]"
            disabled={loading}
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Iniciar sesión'}
          </Button>
        </form>

        <p className="text-center text-sm text-muted-foreground">
          ¿Nuevo aquí?{' '}
          <Link href="/signup" className="font-semibold text-black hover:underline">
            Crear organización
          </Link>
        </p>
      </Card>
    </div>
  )
}

export default function PlatformLoginPage() {
  return (
    <Suspense>
      <PlatformLoginForm />
    </Suspense>
  )
}
