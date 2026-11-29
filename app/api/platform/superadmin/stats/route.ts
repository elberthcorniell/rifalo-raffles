import { NextResponse } from 'next/server'
import { requirePlatformAdmin } from '@/lib/supabase/require-platform-admin'
import { loadSuperadminDashboard } from '@/lib/superadmin-dashboard'

export async function GET() {
  const auth = await requirePlatformAdmin()
  if ('error' in auth) return auth.error

  try {
    const data = await loadSuperadminDashboard(auth.admin)
    return NextResponse.json({ success: true, data })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Error'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
