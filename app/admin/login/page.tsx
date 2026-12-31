'use client'

import { useState, Suspense } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { authErrorMessage } from '@/lib/auth-errors'
import { FORGOT_PASSWORD_PATH, PASSWORD_UPDATED_MESSAGE, isPasswordResetNotice } from '@/lib/password-reset'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card } from '@/components/ui/card'
import { Loader2 } from 'lucide-react'
import { useOrgBrand } from '@/components/OrgBrandProvider'

function LoginForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const brand = useOrgBrand()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(
    searchParams.get('error') === 'unauthorized'
      ? 'No tienes permisos de administrador para esta organización'
      : null
  )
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

      // Membership is enforced by middleware / requireOrgAdmin
      const me = await fetch('/api/admin/org')
      if (!me.ok) {
        const supabase = createClient()
        await supabase.auth.signOut()
        setError('No tienes permisos de administrador para esta organización')
        return
      }

      const requested = searchParams.get('next') || ''
      const next = /^\/(?!\/|\\)/.test(requested) ? requested : '/admin'
      router.push(next)
      router.refresh()
    } catch {
      setError('Error al iniciar sesión')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <Card className="w-full max-w-md p-8 space-y-6">
        <div className="text-center space-y-1">
          <h1 className="text-2xl font-bold text-[#0B2447]">{brand.name}</h1>
          <p className="text-muted-foreground text-sm">Panel de administración</p>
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
            className="w-full bg-[#1976D2] hover:bg-[#1565C0]"
            disabled={loading}
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Entrar'}
          </Button>
        </form>
      </Card>
    </div>
  )
}

export default function AdminLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  )
}
