import { NextResponse } from 'next/server'
import { authErrorMessage } from '@/lib/auth-errors'
import { createClient } from '@/lib/supabase/server'

const LOGIN_WINDOW_MS = 10 * 60 * 1000
const IP_LIMIT = 10
const EMAIL_LIMIT = 5
// In-memory per instance, same as the ticket verify limiter. A cold start
// or another serverless instance starts with an empty map.
const attempts = new Map<string, { count: number; resetAt: number }>()

function consumeAttempt(key: string, limit: number): boolean {
  const now = Date.now()
  for (const [k, entry] of attempts) {
    if (entry.resetAt > now) break
    attempts.delete(k)
  }
  const entry = attempts.get(key)
  if (!entry) {
    attempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS })
    return true
  }
  if (entry.count >= limit) return false
  entry.count++
  return true
}

function clientIp(request: Request): string {
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0].trim() ||
    request.headers.get('x-real-ip')?.trim() ||
    'unknown'
  )
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

function logValue(value: string): string {
  return value.replace(/\s+/g, '_')
}

function logAttempt(email: string, ip: string, ok: boolean, reason?: string) {
  const line = `[auth.login] email=${logValue(email)} ip=${logValue(ip)} ok=${ok}${
    reason ? ` reason=${logValue(reason)}` : ''
  }`
  if (ok) console.info(line)
  else console.warn(line)
}

function tooManyAttempts() {
  return NextResponse.json(
    { success: false, error: 'Demasiados intentos. Intenta de nuevo en unos minutos.' },
    { status: 429 }
  )
}

export async function POST(request: Request) {
  const ip = clientIp(request)

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      { success: false, error: 'Correo o contraseña inválidos' },
      { status: 400 }
    )
  }

  const emailRaw =
    body && typeof body === 'object' && 'email' in body ? (body as { email: unknown }).email : ''
  const password =
    body && typeof body === 'object' && 'password' in body
      ? (body as { password: unknown }).password
      : ''

  if (typeof emailRaw !== 'string' || typeof password !== 'string' || !emailRaw.trim() || !password) {
    const email = typeof emailRaw === 'string' ? normalizeEmail(emailRaw) : ''
    if (email) logAttempt(email, ip, false, 'invalid_request')
    return NextResponse.json(
      { success: false, error: 'Correo o contraseña inválidos' },
      { status: 400 }
    )
  }

  const email = normalizeEmail(emailRaw)

  if (!consumeAttempt(`ip:${ip}`, IP_LIMIT)) {
    logAttempt(email, ip, false, 'rate_limited')
    return tooManyAttempts()
  }
  if (!consumeAttempt(`email:${email}`, EMAIL_LIMIT)) {
    logAttempt(email, ip, false, 'rate_limited')
    return tooManyAttempts()
  }

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })

    if (error || !data.session) {
      const reason = error?.code || 'invalid_credentials'
      logAttempt(email, ip, false, reason)
      return NextResponse.json(
        {
          success: false,
          error: authErrorMessage(error),
          code: error?.code || 'invalid_credentials',
        },
        { status: 401 }
      )
    }

    logAttempt(email, ip, true)
    return NextResponse.json({
      success: true,
      session: {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      },
      user: {
        id: data.user?.id || data.session.user?.id || null,
        email: data.user?.email || data.session.user?.email || email,
      },
    })
  } catch (err) {
    logAttempt(email, ip, false, 'server_error')
    console.error('[auth.login] unexpected error', err instanceof Error ? err.message : 'unknown')
    return NextResponse.json(
      { success: false, error: 'Error al iniciar sesión' },
      { status: 500 }
    )
  }
}
