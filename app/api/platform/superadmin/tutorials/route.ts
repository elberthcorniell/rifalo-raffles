import { NextResponse } from 'next/server'
import { requirePlatformAdmin } from '@/lib/supabase/require-platform-admin'
import {
  TUTORIAL_BUCKET,
  tutorialFileError,
  tutorialObjectPath,
} from '@/lib/tutorial-videos'

// The browser uploads the file with the signed token. A Vercel function body
// stops at 4.5 MB, and a tutorial may be up to 50 MB.

export async function GET() {
  const auth = await requirePlatformAdmin()
  if ('error' in auth) return auth.error

  const { data, error } = await auth.admin.storage.from(TUTORIAL_BUCKET).list('', {
    limit: 100,
    sortBy: { column: 'created_at', order: 'desc' },
  })

  if (error || !data) {
    return NextResponse.json(
      { success: false, error: error?.message || 'No se pudieron cargar los videos' },
      { status: 500 }
    )
  }

  const videos = data
    .filter((item) => item.id && item.name.toLowerCase().endsWith('.mp4'))
    .map((item) => ({
      name: item.name,
      path: item.name,
      publicUrl: auth.admin.storage.from(TUTORIAL_BUCKET).getPublicUrl(item.name).data.publicUrl,
      createdAt: item.created_at,
      size: item.metadata?.size ?? null,
    }))

  return NextResponse.json({ success: true, data: videos })
}

export async function POST(request: Request) {
  const auth = await requirePlatformAdmin()
  if ('error' in auth) return auth.error

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ success: false, error: 'Solicitud inválida' }, { status: 400 })
  }

  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : null
  if (!record || typeof record.filename !== 'string' || typeof record.size !== 'number') {
    return NextResponse.json({ success: false, error: 'Elige un archivo MP4' }, { status: 400 })
  }

  const contentType = typeof record.contentType === 'string' ? record.contentType : ''
  const problem = tutorialFileError({
    name: record.filename,
    size: record.size,
    type: contentType,
  })
  if (problem) {
    return NextResponse.json({ success: false, error: problem }, { status: 400 })
  }

  const path = tutorialObjectPath(record.filename)
  const { data, error } = await auth.admin.storage.from(TUTORIAL_BUCKET).createSignedUploadUrl(path)
  if (error || !data) {
    return NextResponse.json(
      { success: false, error: error?.message || 'No se pudo preparar la subida' },
      { status: 500 }
    )
  }

  const { data: published } = auth.admin.storage.from(TUTORIAL_BUCKET).getPublicUrl(data.path)
  return NextResponse.json({
    success: true,
    data: {
      path: data.path,
      token: data.token,
      publicUrl: published.publicUrl,
    },
  })
}
