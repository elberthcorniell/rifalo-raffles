import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import {
  confirmErrorPath,
  confirmHashFallbackHtml,
  resolveAuthConfirm,
} from '@/lib/auth-confirm'

/**
 * Confirm signup, invite, and recovery links.
 * `token_hash` is verified here. A PKCE `code` is exchanged for a session.
 * Hash tokens stay in the browser and are forwarded to /auth/handoff.
 */
export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url)
  const tokenHash = requestUrl.searchParams.get('token_hash')
  const type = requestUrl.searchParams.get('type')
  const code = requestUrl.searchParams.get('code')
  const next = requestUrl.searchParams.get('next')

  if (!(tokenHash && type) && !code) {
    return new NextResponse(confirmHashFallbackHtml(next), {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
      },
    })
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!supabaseUrl || !anonKey) {
    return NextResponse.redirect(new URL(confirmErrorPath(), requestUrl.origin))
  }

  const pendingCookies: {
    name: string
    value: string
    options?: Parameters<NextResponse['cookies']['set']>[2]
  }[] = []

  const supabase = createServerClient(supabaseUrl, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          pendingCookies.push({ name, value, options })
        })
      },
    },
  })

  const result = await resolveAuthConfirm(
    { tokenHash, type, code, next },
    {
      verifyOtp: (args) => supabase.auth.verifyOtp(args),
      exchangeCodeForSession: (value) => supabase.auth.exchangeCodeForSession(value),
    }
  )

  const response = NextResponse.redirect(new URL(result.path, requestUrl.origin))
  response.headers.set('cache-control', 'no-store')
  if (result.ok) {
    pendingCookies.forEach(({ name, value, options }) => {
      response.cookies.set(name, value, options)
    })
  }
  return response
}
