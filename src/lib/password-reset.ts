import { parseHost } from '@/lib/tenant-host'

/** Same minimum as signup (`minLength={6}`) and the hosted auth setting. */
export const PASSWORD_MIN_LENGTH = 6

export const RESET_SENT_MESSAGE =
  'Si existe una cuenta con ese correo, te enviamos un enlace para cambiar tu contraseña. Revisa tu bandeja y spam.'

export const RESET_LINK_INVALID_MESSAGE =
  'Este enlace no es válido o ya expiró. Pide uno nuevo.'

export const RESET_NETWORK_MESSAGE = 'No se pudo enviar el enlace. Inténtalo de nuevo.'

export const RESET_EMAIL_INVALID_MESSAGE = 'Escribe un correo válido.'

export const PASSWORD_UPDATED_MESSAGE =
  'Tu contraseña ya está actualizada. Ya puedes iniciar sesión.'

export const PASSWORD_TOO_SHORT_MESSAGE = `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`

export const PASSWORD_MISMATCH_MESSAGE = 'Las contraseñas no coinciden'

/** UI resend throttle. Supabase already rate-limits the email itself. */
export const RESET_RESEND_COOLDOWN_SECONDS = 60

/**
 * Floor so a fast "no account" response and a slower send don't look different.
 * Applied on every attempt, whether or not the account exists.
 */
export const RESET_RESPONSE_FLOOR_MS = 600

export const PASSWORD_RESET_PATH = '/auth/reset-password'

export const FORGOT_PASSWORD_PATH = '/auth/forgot-password'

const RECOVERY_TYPES = new Set(['recovery', 'invite'])

export type RecoveryType = 'recovery' | 'invite'

export type RecoveryLink =
  | { kind: 'code'; code: string }
  | { kind: 'token_hash'; tokenHash: string; type: RecoveryType }
  | { kind: 'session'; accessToken: string; refreshToken: string; type: RecoveryType }
  | { kind: 'invalid' }

export function isPlausibleEmail(value: string): boolean {
  const email = value.trim()
  if (email.length > 320) return false
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

export function newPasswordError(password: string, confirm: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) return PASSWORD_TOO_SHORT_MESSAGE
  if (password !== confirm) return PASSWORD_MISMATCH_MESSAGE
  return null
}

export function remainingDelay(elapsedMs: number, floorMs = RESET_RESPONSE_FLOOR_MS): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return floorMs
  return Math.max(0, floorMs - elapsedMs)
}

export function cooldownSecondsLeft(untilMs: number, nowMs: number): number {
  if (!Number.isFinite(untilMs) || !Number.isFinite(nowMs)) return 0
  return Math.max(0, Math.ceil((untilMs - nowMs) / 1000))
}

/** Same origin that requested the email, so the PKCE verifier cookie matches. */
export function passwordResetRedirectUrl(origin: string): string {
  const base = origin.trim().replace(/\/$/, '')
  return `${base}${PASSWORD_RESET_PATH}`
}

export function isPasswordResetNotice(value: string | null | undefined): boolean {
  return value === '1'
}

/** Apex uses the platform login. Tenant subdomains and custom domains use the org panel. */
export function passwordLoginPath(hostname: string, rootDomain?: string | string[]): string {
  return parseHost(hostname, rootDomain).kind === 'apex' ? '/login' : '/admin/login'
}

export function passwordLoginHref(hostname: string, rootDomain?: string | string[]): string {
  return `${passwordLoginPath(hostname, rootDomain)}?reset=1`
}

function recoveryType(value: string | null): RecoveryType | null {
  if (value && RECOVERY_TYPES.has(value)) return value as RecoveryType
  return null
}

function searchParams(search: string): URLSearchParams {
  const raw = search.startsWith('?') ? search.slice(1) : search
  return new URLSearchParams(raw)
}

/** PKCE `code`, email `token_hash`, or implicit hash session. */
export function readRecoveryLink(search: string, hash: string): RecoveryLink {
  const query = searchParams(search)
  const hashParams = new URLSearchParams(hash.replace(/^#/, ''))
  const type = recoveryType(hashParams.get('type') || query.get('type'))

  const accessToken = hashParams.get('access_token')
  const refreshToken = hashParams.get('refresh_token')
  if (accessToken && refreshToken && type) {
    return { kind: 'session', accessToken, refreshToken, type }
  }

  const tokenHash = query.get('token_hash')
  if (tokenHash && type) {
    return { kind: 'token_hash', tokenHash, type }
  }

  const code = query.get('code')
  if (code) return { kind: 'code', code }

  return { kind: 'invalid' }
}

/**
 * Forwards a recovery landing (usually the site root) to the reset page.
 * A bare `code` is only forwarded from `/`, where Supabase falls back when
 * `redirectTo` is the Site URL. Other `code` query params stay put.
 */
export function recoveryRedirectTarget(pathname: string, search: string, hash: string): string | null {
  if (pathname.startsWith(PASSWORD_RESET_PATH)) return null

  const link = readRecoveryLink(search, hash)
  if (link.kind === 'session') {
    const raw = hash.startsWith('#') ? hash : `#${hash}`
    return `${PASSWORD_RESET_PATH}${raw}`
  }
  if (link.kind === 'token_hash') {
    const params = new URLSearchParams()
    params.set('token_hash', link.tokenHash)
    params.set('type', link.type)
    return `${PASSWORD_RESET_PATH}?${params.toString()}`
  }
  if (link.kind === 'code' && (pathname === '/' || pathname === '')) {
    const params = searchParams(search)
    return `${PASSWORD_RESET_PATH}?${params.toString()}`
  }
  return null
}
