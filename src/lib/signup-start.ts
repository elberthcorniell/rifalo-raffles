export type SignupBootInput = {
  validUser: boolean
  completedOrg: boolean
  trial: string | null
  sessionId: string | null
}

export type SignupBootAction =
  | 'account'
  | 'raffle'
  | 'admin'
  | 'trial-success'
  | 'trial-cancel'

/**
 * Logged-out visitors, including a leftover invalid auth cookie, start on Cuenta.
 * A verified session with a finished org goes to the panel. Everyone else who is
 * signed in continues the raffle wizard, including the Stripe trial return URLs.
 */
export function resolveSignupBoot(input: SignupBootInput): SignupBootAction {
  if (!input.validUser) return 'account'
  if (input.completedOrg) return 'admin'
  if (input.trial === 'success' && input.sessionId) return 'trial-success'
  if (input.trial === 'cancel') return 'trial-cancel'
  return 'raffle'
}

/** After the account is created, resume the raffle step they had already reached. */
export function resumeStepAfterAccount(savedStep: number | null | undefined): number {
  if (typeof savedStep === 'number' && savedStep >= 2 && savedStep <= 5) return savedStep
  return 2
}
