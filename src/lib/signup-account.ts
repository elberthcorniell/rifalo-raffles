import { isNewlyCreatedAuthUser } from '@/lib/signup-user'

export const PENDING_WELCOME_KEY = 'rifalo_pending_welcome'

export type SignUpUser = {
  id?: string | null
  identities?: unknown[] | null
} | null

/** What the signup wizard should do with one signUp response. */
export type SignUpOutcome =
  | { kind: 'error' }
  | { kind: 'sign-in' }
  | { kind: 'session'; report: boolean }
  | { kind: 'confirm-email'; report: boolean }

type StorageLike = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
  removeItem: (key: string) => void
}

/**
 * `confirm-email` is the no-session branch: Supabase created (or hid) the
 * user and is waiting for the confirmation link. A session means confirmations
 * are off and the wizard can continue. `sign-in` is an existing account.
 */
export function classifySignUp(input: {
  errorMessage?: string | null
  user?: SignUpUser
  hasSession: boolean
}): SignUpOutcome {
  if (input.errorMessage) {
    if (input.errorMessage.toLowerCase().includes('already')) return { kind: 'sign-in' }
    return { kind: 'error' }
  }

  const report = isNewlyCreatedAuthUser(input.user ?? null)
  if (input.hasSession) return { kind: 'session', report }
  if (input.user) return { kind: 'confirm-email', report }
  return { kind: 'error' }
}

export function markPendingWelcome(storage: Pick<StorageLike, 'setItem'> | null, userId: string) {
  try {
    storage?.setItem(PENDING_WELCOME_KEY, userId)
  } catch {
    // Private mode can block storage. The in-memory flag still covers this page.
  }
}

export function hasPendingWelcome(
  storage: Pick<StorageLike, 'getItem'> | null,
  userId: string
): boolean {
  try {
    return storage?.getItem(PENDING_WELCOME_KEY) === userId
  } catch {
    return false
  }
}

export function clearPendingWelcome(storage: Pick<StorageLike, 'removeItem'> | null) {
  try {
    storage?.removeItem(PENDING_WELCOME_KEY)
  } catch {
    // Ignore.
  }
}
