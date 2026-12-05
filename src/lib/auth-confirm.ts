import type { EmailOtpType } from '@supabase/supabase-js'

/** Same-origin relative path used when `next` is missing or unsafe. */
export const CONFIRM_FALLBACK_PATH = '/signup'

export const CONFIRM_ERROR_CODE = 'confirm'

export const CONFIRM_ERROR_MESSAGE =
  'No se pudo confirmar el enlace. Pide uno nuevo.'

/** Signup emails return the person to the wizard. */
export const SIGNUP_CONFIRM_PATH = '/auth/confirm?next=/signup'

/** Invite and recovery emails land on the password screen after confirmation. */
export const INVITE_CONFIRM_PATH = '/auth/confirm?next=/auth/reset-password'

const CONFIRM_OTP_TYPES = [
  'signup',
  'invite',
  'magiclink',
  'recovery',
  'email_change',
  'email',
] as const satisfies readonly EmailOtpType[]

export type ConfirmOtpType = (typeof CONFIRM_OTP_TYPES)[number]

export function confirmErrorPath(): string {
  return `${CONFIRM_FALLBACK_PATH}?error=${CONFIRM_ERROR_CODE}`
}

export function signupEmailRedirectTo(origin: string): string {
  const base = origin.replace(/\/$/, '')
  return `${base}${SIGNUP_CONFIRM_PATH}`
}

export function isConfirmOtpType(value: string | null): value is ConfirmOtpType {
  return !!value && (CONFIRM_OTP_TYPES as readonly string[]).includes(value)
}

/**
 * Accept only a same-origin relative path.
 * Absolute URLs and protocol-relative paths are open redirects.
 */
export function safeRelativeNext(
  next: string | null | undefined,
  fallback = CONFIRM_FALLBACK_PATH
): string {
  if (!next) return fallback
  const value = next.trim()
  if (!value.startsWith('/') || value.startsWith('//')) return fallback
  if (value.includes('\\') || value.includes('\0')) return fallback

  let decoded = value
  try {
    decoded = decodeURIComponent(value)
  } catch {
    return fallback
  }

  if (!decoded.startsWith('/') || decoded.startsWith('//')) return fallback
  if (decoded.includes('\\') || decoded.includes('://')) return fallback
  if (/[\u0000-\u001F\u007F]/.test(decoded)) return fallback

  try {
    const url = new URL(decoded, 'https://rifalo.do')
    if (url.origin !== 'https://rifalo.do') return fallback
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return fallback
  }
}

export type ConfirmAuth = {
  verifyOtp: (args: {
    token_hash: string
    type: ConfirmOtpType
  }) => Promise<{ error: { message?: string } | null }>
  exchangeCodeForSession: (code: string) => Promise<{ error: { message?: string } | null }>
}

export type ConfirmParams = {
  tokenHash: string | null
  type: string | null
  code: string | null
  next: string | null
}

export type ConfirmResult = {
  ok: boolean
  path: string
}

/**
 * Decide where /auth/confirm sends the browser after token_hash or a PKCE code.
 * A bad `next` falls back to /signup. Failures use the friendly error path.
 */
export async function resolveAuthConfirm(
  params: ConfirmParams,
  auth: ConfirmAuth
): Promise<ConfirmResult> {
  const nextPath = safeRelativeNext(params.next)
  try {
    if (params.tokenHash && params.type) {
      if (!isConfirmOtpType(params.type)) {
        return { ok: false, path: confirmErrorPath() }
      }
      const { error } = await auth.verifyOtp({
        token_hash: params.tokenHash,
        type: params.type,
      })
      if (error) return { ok: false, path: confirmErrorPath() }
      return { ok: true, path: nextPath }
    }

    if (params.code) {
      const { error } = await auth.exchangeCodeForSession(params.code)
      if (error) return { ok: false, path: confirmErrorPath() }
      return { ok: true, path: nextPath }
    }
  } catch {
    return { ok: false, path: confirmErrorPath() }
  }

  return { ok: false, path: confirmErrorPath() }
}

/**
 * Implicit links put the session in the hash, which the server never sees.
 * The page forwards those tokens to the existing handoff route and otherwise
 * sends the person to signup with the friendly error.
 */
export function confirmHashFallbackHtml(next: string | null): string {
  const payload = JSON.stringify({
    next: safeRelativeNext(next),
    error: confirmErrorPath(),
  }).replace(/</g, '\\u003c')

  return `<!DOCTYPE html>
<html lang="es">
<head><meta charset="utf-8"><title>Confirmando…</title></head>
<body>
<p>Confirmando…</p>
<script>
(function () {
  var dest = ${payload};
  var hash = window.location.hash || "";
  var params = new URLSearchParams(hash.replace(/^#/, ""));
  if (params.get("access_token") && params.get("refresh_token")) {
    window.location.replace("/auth/handoff?next=" + encodeURIComponent(dest.next) + hash);
    return;
  }
  window.location.replace(dest.error);
})();
</script>
</body>
</html>`
}
