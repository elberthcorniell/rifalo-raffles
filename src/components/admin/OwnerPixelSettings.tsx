'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card } from '@/components/ui/card'
import { Loader2 } from 'lucide-react'

const TITLE = 'Tu pixel de Meta'
const INTRO =
  'Conecta el pixel de tu cuenta de anuncios. Rifalo le manda a tu pixel lo que pasa en tu rifa, y la venta solo cuando tú apruebas el comprobante.'
const PIXEL_LABEL = 'ID del pixel'
const TOKEN_LABEL = 'Token de Conversions API'
const TOKEN_NOTE = 'se guarda encriptado y no lo volvemos a mostrar'
const EVENTS = [
  'Alguien abre tu rifa: ViewContent',
  'Alguien toca Comprar Boletos: InitiateCheckout',
  'Tú apruebas el comprobante: Purchase, con el total de los boletos en DOP. El valor del premio no se envía.',
]
const APPROVAL_NOTE = 'El Purchase sale cuando tú apruebas, no cuando suben el comprobante.'
const HELP =
  'El ID y el token los sacas en Events Manager de Meta, en tu pixel. Rifalo no crea el pixel por ti.'

export function OwnerPixelSettings() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [enabled, setEnabled] = useState(false)
  const [pixelId, setPixelId] = useState('')
  const [hasToken, setHasToken] = useState(false)
  const [accessToken, setAccessToken] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch('/api/admin/meta-pixel')
        const json = await res.json()
        if (cancelled) return
        if (!json.success) {
          setError(json.error || 'No se pudo cargar el pixel')
          return
        }
        setEnabled(json.data.enabled === true)
        setPixelId(json.data.pixelId || '')
        setHasToken(json.data.hasToken === true)
      } catch {
        if (!cancelled) setError('No se pudo cargar el pixel')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      const res = await fetch('/api/admin/meta-pixel', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pixelId,
          ...(accessToken.trim() ? { accessToken } : {}),
        }),
      })
      const json = await res.json()
      if (!json.success) {
        setError(json.error || 'No se pudo guardar el pixel')
        return
      }
      setPixelId(json.data.pixelId || '')
      setHasToken(json.data.hasToken === true)
      setAccessToken('')
      setSuccess('Pixel guardado.')
    } catch {
      setError('No se pudo guardar el pixel')
    } finally {
      setSaving(false)
    }
  }

  const handleRemove = async () => {
    setRemoving(true)
    setError(null)
    setSuccess(null)
    try {
      const res = await fetch('/api/admin/meta-pixel', { method: 'DELETE' })
      const json = await res.json()
      if (!json.success) {
        setError(json.error || 'No se pudo quitar el pixel')
        return
      }
      setPixelId('')
      setAccessToken('')
      setHasToken(false)
      setSuccess('Pixel quitado.')
    } catch {
      setError('No se pudo quitar el pixel')
    } finally {
      setRemoving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-6">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    )
  }

  if (!enabled) {
    return (
      <Card className="p-6 space-y-2">
        <h2 className="text-lg font-semibold text-[#0B2447]">{TITLE}</h2>
        <p className="text-sm text-muted-foreground">
          Disponible en el plan Ilimitado.{' '}
          <Link href="/admin/billing" className="text-[#1976D2] hover:underline">
            Mejorar plan
          </Link>
        </p>
      </Card>
    )
  }

  return (
    <Card className="p-6">
      <form onSubmit={handleSave} className="space-y-5">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-[#0B2447]">{TITLE}</h2>
          <p className="text-sm text-muted-foreground">{INTRO}</p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="metaPixelId">{PIXEL_LABEL}</Label>
          <Input
            id="metaPixelId"
            value={pixelId}
            onChange={(e) => setPixelId(e.target.value)}
            inputMode="numeric"
            autoComplete="off"
            spellCheck={false}
            className="font-mono"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="metaCapiToken">{TOKEN_LABEL}</Label>
          <Input
            id="metaCapiToken"
            type="password"
            value={accessToken}
            onChange={(e) => setAccessToken(e.target.value)}
            autoComplete="new-password"
            spellCheck={false}
          />
          <p className="text-xs text-muted-foreground">{TOKEN_NOTE}</p>
        </div>

        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          {EVENTS.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
        <p className="text-sm text-muted-foreground">{APPROVAL_NOTE}</p>
        <p className="text-xs text-muted-foreground">{HELP}</p>

        {error && (
          <p className="text-sm text-red-600 bg-red-50 rounded-md px-3 py-2">{error}</p>
        )}
        {success && (
          <p className="text-sm text-green-700 bg-green-50 rounded-md px-3 py-2">{success}</p>
        )}

        <div className="flex flex-wrap gap-3">
          <Button type="submit" className="bg-[#1976D2] hover:bg-[#1565C0]" disabled={saving || removing}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Guardar pixel'}
          </Button>
          {(hasToken || pixelId.trim()) && (
            <Button
              type="button"
              variant="outline"
              onClick={handleRemove}
              disabled={saving || removing}
            >
              {removing ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Quitar pixel'}
            </Button>
          )}
        </div>
      </form>
    </Card>
  )
}
