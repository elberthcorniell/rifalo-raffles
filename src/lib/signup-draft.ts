export const SIGNUP_DRAFT_KEY = 'rifalo-signup-draft'

export type SignupDraft = {
  raffleTitle: string
  raffleDescription: string
  ticketPrice: string
  rangeEnd: string
  endDate: string
  orgName: string
  slug: string
  slugTouched: boolean
  primaryColor: string
  secondaryColor: string
  theme: string
  bank: string
  customBank: string
  accountNumber: string
  accountType: string
  holderName: string
  email: string
  whatsapp: string
  resumeStep: number
}

export type DraftStorage = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

function browserStorage(): DraftStorage | null {
  if (typeof window === 'undefined') return null
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function asResumeStep(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 2
}

export function emptySignupDraft(): SignupDraft {
  return {
    raffleTitle: '',
    raffleDescription: '',
    ticketPrice: '100',
    rangeEnd: '100',
    endDate: '',
    orgName: '',
    slug: '',
    slugTouched: false,
    primaryColor: '',
    secondaryColor: '',
    theme: '',
    bank: '',
    customBank: '',
    accountNumber: '',
    accountType: 'Ahorros',
    holderName: '',
    email: '',
    whatsapp: '',
    resumeStep: 2,
  }
}

export function parseSignupDraft(raw: string | null): SignupDraft | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object') return null
    return {
      raffleTitle: asString(parsed.raffleTitle),
      raffleDescription: asString(parsed.raffleDescription),
      ticketPrice: asString(parsed.ticketPrice) || '100',
      rangeEnd: asString(parsed.rangeEnd) || '100',
      endDate: asString(parsed.endDate),
      orgName: asString(parsed.orgName),
      slug: asString(parsed.slug),
      slugTouched: parsed.slugTouched === true,
      primaryColor: asString(parsed.primaryColor),
      secondaryColor: asString(parsed.secondaryColor),
      theme: asString(parsed.theme),
      bank: asString(parsed.bank),
      customBank: asString(parsed.customBank),
      accountNumber: asString(parsed.accountNumber),
      accountType: asString(parsed.accountType) || 'Ahorros',
      holderName: asString(parsed.holderName),
      email: asString(parsed.email),
      whatsapp: asString(parsed.whatsapp),
      resumeStep: asResumeStep(parsed.resumeStep),
    }
  } catch {
    return null
  }
}

export function draftHasRaffleProgress(draft: SignupDraft | null): boolean {
  if (!draft) return false
  return Boolean(
    draft.raffleTitle.trim() ||
      draft.raffleDescription.trim() ||
      draft.orgName.trim() ||
      draft.bank.trim() ||
      draft.accountNumber.trim() ||
      draft.resumeStep > 2
  )
}

export function readSignupDraft(storage: DraftStorage | null = browserStorage()): SignupDraft | null {
  if (!storage) return null
  try {
    return parseSignupDraft(storage.getItem(SIGNUP_DRAFT_KEY))
  } catch {
    return null
  }
}

export function writeSignupDraft(
  draft: SignupDraft,
  storage: DraftStorage | null = browserStorage()
): void {
  if (!storage) return
  try {
    storage.setItem(SIGNUP_DRAFT_KEY, JSON.stringify(draft))
  } catch {
    // Private mode can block storage. The in-memory wizard state still holds the raffle.
  }
}

export function clearSignupDraft(storage: DraftStorage | null = browserStorage()): void {
  if (!storage) return
  try {
    storage.removeItem(SIGNUP_DRAFT_KEY)
  } catch {
    // Ignore storage failures after publish.
  }
}
