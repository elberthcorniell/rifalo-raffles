import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireOrgAdmin } from '@/lib/supabase/require-admin'
import { encryptOwnerCapiToken } from '@/lib/owner-meta-crypto'
import {
  ownerPixelAllowed,
  ownerPixelSettingsView,
  parseOwnerPixelId,
  parseOwnerPixelSave,
} from '@/lib/owner-meta'

async function readRow(admin: SupabaseClient, orgId: string) {
  const { data, error } = await admin
    .from('org_meta_pixels')
    .select('pixel_id, capi_token_ciphertext')
    .eq('org_id', orgId)
    .maybeSingle()
  if (error) return { error }
  return { data }
}

export async function GET() {
  const auth = await requireOrgAdmin()
  if ('error' in auth) return auth.error

  const { admin, org } = auth
  if (!ownerPixelAllowed(org)) {
    return NextResponse.json({
      success: true,
      data: ownerPixelSettingsView({ org, pixelId: null, hasToken: false }),
    })
  }

  const row = await readRow(admin, org.id)
  if (row.error) {
    console.error('Owner pixel read failed', row.error.code || 'unknown')
    return NextResponse.json(
      { success: false, error: 'No se pudo cargar el pixel.' },
      { status: 500 }
    )
  }

  return NextResponse.json({
    success: true,
    data: ownerPixelSettingsView({
      org,
      pixelId: parseOwnerPixelId(row.data?.pixel_id),
      hasToken: typeof row.data?.capi_token_ciphertext === 'string' && row.data.capi_token_ciphertext.length > 0,
    }),
  })
}

export async function PUT(request: Request) {
  const auth = await requireOrgAdmin()
  if ('error' in auth) return auth.error

  const { admin, org } = auth
  if (!ownerPixelAllowed(org)) {
    return NextResponse.json(
      { success: false, error: 'Disponible en el plan Ilimitado.' },
      { status: 403 }
    )
  }

  const body = await request.json().catch(() => null)
  const existing = await readRow(admin, org.id)
  if (existing.error) {
    console.error('Owner pixel read failed', existing.error.code || 'unknown')
    return NextResponse.json(
      { success: false, error: 'No se pudo guardar el pixel.' },
      { status: 500 }
    )
  }

  const parsed = parseOwnerPixelSave(body, {
    hasToken:
      typeof existing.data?.capi_token_ciphertext === 'string' &&
      existing.data.capi_token_ciphertext.length > 0,
  })
  if (parsed.ok === false) {
    return NextResponse.json({ success: false, error: parsed.error }, { status: 400 })
  }

  let ciphertext = existing.data?.capi_token_ciphertext as string | undefined
  if (parsed.token) {
    const encrypted = encryptOwnerCapiToken(parsed.token)
    if (!encrypted) {
      console.error('Owner Meta CAPI token was not saved: encryption key unavailable')
      return NextResponse.json(
        { success: false, error: 'No se pudo guardar el token.' },
        { status: 503 }
      )
    }
    ciphertext = encrypted
  }
  if (!ciphertext) {
    return NextResponse.json({ success: false, error: 'Token inválido' }, { status: 400 })
  }

  const { error } = await admin.from('org_meta_pixels').upsert(
    {
      org_id: org.id,
      pixel_id: parsed.pixelId,
      capi_token_ciphertext: ciphertext,
    },
    { onConflict: 'org_id' }
  )
  if (error) {
    console.error('Owner pixel save failed', error.code || 'unknown')
    return NextResponse.json(
      { success: false, error: 'No se pudo guardar el pixel.' },
      { status: 500 }
    )
  }

  return NextResponse.json({
    success: true,
    data: ownerPixelSettingsView({ org, pixelId: parsed.pixelId, hasToken: true }),
  })
}

export async function DELETE() {
  const auth = await requireOrgAdmin()
  if ('error' in auth) return auth.error

  const { admin, org } = auth
  if (!ownerPixelAllowed(org)) {
    return NextResponse.json(
      { success: false, error: 'Disponible en el plan Ilimitado.' },
      { status: 403 }
    )
  }

  const { error } = await admin.from('org_meta_pixels').delete().eq('org_id', org.id)
  if (error) {
    console.error('Owner pixel delete failed', error.code || 'unknown')
    return NextResponse.json(
      { success: false, error: 'No se pudo quitar el pixel.' },
      { status: 500 }
    )
  }

  return NextResponse.json({
    success: true,
    data: ownerPixelSettingsView({ org, pixelId: null, hasToken: false }),
  })
}
