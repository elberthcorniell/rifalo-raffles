import { NextResponse } from 'next/server'
import { requireOrgAdmin } from '@/lib/supabase/require-admin'
import { normalizeWhatsappE164 } from '@/lib/whatsapp'

export async function POST(request: Request) {
  const auth = await requireOrgAdmin()
  if ('error' in auth) return auth.error

  const body = await request.json().catch(() => ({}))
  const raw = typeof body.whatsapp === 'string' ? body.whatsapp : ''
  if (body.consent !== true) {
    return NextResponse.json(
      { success: false, error: 'Necesitamos tu consentimiento para escribirte.' },
      { status: 400 }
    )
  }

  const whatsapp = normalizeWhatsappE164(raw)
  if (!whatsapp) {
    return NextResponse.json(
      { success: false, error: 'Escribe un WhatsApp válido. En República Dominicana usa 809, 829 o 849.' },
      { status: 400 }
    )
  }

  const now = new Date().toISOString()
  const { error } = await auth.admin.from('profile_whatsapp').upsert(
    {
      user_id: auth.user.id,
      whatsapp,
      collected_at: now,
      consent_at: now,
    },
    { onConflict: 'user_id' }
  )

  if (error) {
    return NextResponse.json({ success: false, error: 'No se pudo guardar tu WhatsApp.' }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}
