import type { OrgTheme } from '@/types/org'

/**
 * Wizard draft kept in this browser while the confirmation email is open.
 * The password is never stored. Images stay as blobs so a reload can publish them.
 */
export type SignupDraft = {
  version: 1
  awaitingConfirm: boolean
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
  theme: OrgTheme
  bank: string
  customBank: string
  accountNumber: string
  accountType: string
  holderName: string
  email: string
  logo: Blob | null
  logoName: string
  raffleImage: Blob | null
  raffleImageName: string
}

export type DraftStore = {
  load: () => Promise<SignupDraft | null>
  save: (draft: SignupDraft) => Promise<void>
  clear: () => Promise<void>
}

const DB_NAME = 'rifalo-signup'
const STORE = 'draft'
const KEY = 'current'

export function fileFromStored(blob: Blob | null, name: string): File | null {
  if (!blob || blob.size === 0) return null
  const filename = name || (blob instanceof File && blob.name) || 'image'
  if (blob instanceof File && blob.name === filename) return blob
  return new File([blob], filename, { type: blob.type || 'image/jpeg' })
}

export function isSignupDraft(value: unknown): value is SignupDraft {
  if (!value || typeof value !== 'object') return false
  const draft = value as Partial<SignupDraft>
  return (
    draft.version === 1 &&
    typeof draft.raffleTitle === 'string' &&
    typeof draft.orgName === 'string' &&
    typeof draft.email === 'string' &&
    typeof draft.slug === 'string' &&
    (draft.theme === 'light' || draft.theme === 'dark')
  )
}

export function signupSetupForm(draft: SignupDraft): FormData {
  const form = new FormData()
  const bankName = draft.bank === 'Otro' ? draft.customBank.trim() : draft.bank
  form.set('name', draft.orgName.trim())
  form.set('slug', draft.slug.trim())
  form.set('primaryColor', draft.primaryColor)
  form.set('secondaryColor', draft.secondaryColor)
  form.set('theme', draft.theme)
  form.set('bankName', bankName)
  form.set('accountNumber', draft.accountNumber.trim())
  form.set('accountType', draft.accountType)
  form.set('holderName', draft.holderName.trim())
  form.set('raffleTitle', draft.raffleTitle.trim())
  form.set('raffleDescription', draft.raffleDescription)
  form.set('ticketPrice', draft.ticketPrice)
  form.set('rangeEnd', String(Math.max(1, parseInt(draft.rangeEnd, 10) || 1)))
  if (draft.endDate) form.set('endDate', draft.endDate)
  const logo = fileFromStored(draft.logo, draft.logoName)
  const raffleImage = fileFromStored(draft.raffleImage, draft.raffleImageName)
  if (logo) form.set('logo', logo)
  if (raffleImage) form.set('raffleImage', raffleImage)
  return form
}

export function memoryDraftStore(): DraftStore {
  let current: SignupDraft | null = null
  return {
    async load() {
      return current
    },
    async save(draft) {
      current = draft
    },
    async clear() {
      current = null
    },
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('indexedDB unavailable'))
      return
    }
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('indexedDB'))
  })
}

function idbResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('indexedDB'))
  })
}

export function indexedDbDraftStore(): DraftStore {
  return {
    async load() {
      const db = await openDb()
      try {
        const tx = db.transaction(STORE, 'readonly')
        const done = new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error ?? new Error('indexedDB'))
          tx.onabort = () => reject(tx.error ?? new Error('indexedDB'))
        })
        const stored = await idbResult(tx.objectStore(STORE).get(KEY))
        await done
        return isSignupDraft(stored) ? stored : null
      } finally {
        db.close()
      }
    },
    async save(draft) {
      const db = await openDb()
      try {
        const tx = db.transaction(STORE, 'readwrite')
        tx.objectStore(STORE).put(draft, KEY)
        await new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error ?? new Error('indexedDB'))
          tx.onabort = () => reject(tx.error ?? new Error('indexedDB'))
        })
      } finally {
        db.close()
      }
    },
    async clear() {
      const db = await openDb()
      try {
        const tx = db.transaction(STORE, 'readwrite')
        tx.objectStore(STORE).delete(KEY)
        await new Promise<void>((resolve, reject) => {
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error ?? new Error('indexedDB'))
          tx.onabort = () => reject(tx.error ?? new Error('indexedDB'))
        })
      } finally {
        db.close()
      }
    },
  }
}

let browserStore: DraftStore | null = null

function defaultStore(): DraftStore {
  if (!browserStore) browserStore = indexedDbDraftStore()
  return browserStore
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('draft-timeout')), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      }
    )
  })
}

export async function loadSignupDraft(store: DraftStore = defaultStore()): Promise<SignupDraft | null> {
  return withTimeout(store.load(), 4000)
}

export async function saveSignupDraft(
  draft: SignupDraft,
  store: DraftStore = defaultStore()
): Promise<void> {
  await store.save(draft)
}

export async function clearSignupDraft(store: DraftStore = defaultStore()): Promise<void> {
  await store.clear()
}
