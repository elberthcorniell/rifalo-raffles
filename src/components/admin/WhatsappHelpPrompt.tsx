'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import PhoneInput from '@/components/ui/phone-input'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { captureClientEvent } from '@/lib/explore-analytics'
import {
  normalizeWhatsappE164,
  whatsappDismissStorageKey,
  whatsappPromptDismissed,
} from '@/lib/whatsapp'

export function WhatsappHelpPrompt({
  userId,
  collected,
}: {
  userId: string | null
  collected: boolean
}) {
  const [open, setOpen] = useState(false)
  const [phone, setPhone] = useState('')
  const [consent, setConsent] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const saved = useRef(false)
  const dismissed = useRef(false)

  useEffect(() => {
    if (!userId || collected) return
    let storedAt: number | null = null
    try {
      const raw = window.localStorage.getItem(whatsappDismissStorageKey(userId))
      storedAt = raw ? Number(raw) : null
    } catch {
      storedAt = null
    }
    if (whatsappPromptDismissed(storedAt)) return
    setOpen(true)
  }, [userId, collected])

  function dismiss() {
    if (!userId || saved.current || dismissed.current) return
    dismissed.current = true
    try {
      window.localStorage.setItem(whatsappDismissStorageKey(userId), String(Date.now()))
    } catch {
      // Still close. The prompt can return on the next visit.
    }
    captureClientEvent('whatsapp_dismissed')
  }

  function onOpenChange(next: boolean) {
    if (saving) return
    if (!next) dismiss()
    setOpen(next)
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    if (!consent) {
      setError('Marca la casilla para que podamos escribirte.')
      return
    }
    const normalized = normalizeWhatsappE164(phone)
    if (!normalized) {
      setError('Escribe un WhatsApp válido. En República Dominicana usa 809, 829 o 849.')
      return
    }

    setSaving(true)
    try {
      const response = await fetch('/api/admin/whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ whatsapp: phone, consent: true }),
      })
      const json = await response.json().catch(() => ({}))
      if (!response.ok || !json.success) {
        setError(typeof json.error === 'string' ? json.error : 'No se pudo guardar tu WhatsApp.')
        return
      }
      saved.current = true
      captureClientEvent('whatsapp_collected', { consent: true })
      setOpen(false)
    } catch {
      setError('No se pudo guardar. Inténtalo de nuevo.')
    } finally {
      setSaving(false)
    }
  }

  if (!userId || collected) return null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-[420px] gap-0 p-0 sm:rounded-xl">
        <form onSubmit={submit}>
          <div className="border-b border-border px-6 pb-5 pt-6 pr-12">
            <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">
              Rifalo
            </p>
            <DialogTitle className="mt-2 text-left text-[1.35rem] font-semibold leading-snug tracking-tight text-[#0B2447]">
              Te ayudamos a vender todos tus boletos
            </DialogTitle>
            <DialogDescription className="mt-2 text-left text-sm leading-relaxed text-slate-600">
              Nuestro equipo revisa tu rifa contigo por WhatsApp y te dice qué cambiar para vender
              más. Es gratis.
            </DialogDescription>
          </div>

          <div className="space-y-4 px-6 py-5">
            <div className="space-y-2">
              <Label htmlFor="owner-whatsapp">Tu WhatsApp</Label>
              <PhoneInput
                defaultCountry="do"
                value={phone}
                onChange={setPhone}
                inputProps={{
                  id: 'owner-whatsapp',
                  name: 'tel',
                  'aria-invalid': Boolean(error) || undefined,
                }}
              />
            </div>

            <div className="flex items-start gap-3">
              <Checkbox
                id="owner-whatsapp-consent"
                checked={consent}
                onCheckedChange={(value) => setConsent(value === true)}
                className="mt-0.5"
              />
              <Label
                htmlFor="owner-whatsapp-consent"
                className="text-sm font-normal leading-snug text-slate-600"
              >
                Acepto que el equipo de Rifalo me escriba por WhatsApp para ayudarme con mis rifas.
              </Label>
            </div>

            {error && (
              <p className="text-sm text-red-700" role="alert">
                {error}
              </p>
            )}

            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="ghost"
                className="text-slate-600"
                onClick={() => onOpenChange(false)}
                disabled={saving}
              >
                Ahora no
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Quiero ayuda
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
