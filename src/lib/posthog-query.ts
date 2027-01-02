import {
  emptyAnalytics,
  parseRaffleAnalyticsResult,
  raffleAnalyticsQuery,
  type RaffleAnalyticsCounts,
} from '@/lib/raffle-stats'

export const POSTHOG_QUERY_KEY_ENV = 'POSTHOG_PERSONAL_API_KEY'
export const POSTHOG_PROJECT_ID_ENV = 'POSTHOG_PROJECT_ID'
export const POSTHOG_API_HOST_ENV = 'POSTHOG_API_HOST'

const DEFAULT_API_HOST = 'https://us.posthog.com'
const QUERY_TIMEOUT_MS = 12_000
const CACHE_TTL_MS = 60_000

type CacheEntry = { expiresAt: number; value: RaffleAnalyticsCounts }

const cache = new Map<string, CacheEntry>()

export type PostHogQueryCredentials = {
  apiKey: string
  projectId: string
  apiHost: string
}

export function postHogQueryCredentials(
  env: NodeJS.ProcessEnv = process.env
): PostHogQueryCredentials | null {
  const apiKey = env[POSTHOG_QUERY_KEY_ENV]?.trim()
  const projectId = env[POSTHOG_PROJECT_ID_ENV]?.trim()
  if (!apiKey || !projectId) return null
  if (!/^\d+$/.test(projectId)) return null
  const apiHost = (env[POSTHOG_API_HOST_ENV] || DEFAULT_API_HOST).replace(/\/+$/, '')
  return { apiKey, projectId, apiHost }
}

export function clearRaffleAnalyticsCache() {
  cache.clear()
}

export async function queryRaffleAnalytics(input: {
  raffleId: string
  sinceIso: string
  fetchImpl?: typeof fetch
  env?: NodeJS.ProcessEnv
  now?: number
}): Promise<RaffleAnalyticsCounts | null> {
  const credentials = postHogQueryCredentials(input.env)
  if (!credentials) return null

  const cacheKey = `${credentials.projectId}:${input.raffleId}:${input.sinceIso}`
  const now = input.now ?? Date.now()
  const cached = cache.get(cacheKey)
  if (cached && cached.expiresAt > now) return cached.value

  const fetchImpl = input.fetchImpl ?? fetch
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), QUERY_TIMEOUT_MS)

  try {
    const response = await fetchImpl(
      `${credentials.apiHost}/api/projects/${credentials.projectId}/query/`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${credentials.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: {
            kind: 'HogQLQuery',
            query: raffleAnalyticsQuery(input.raffleId, input.sinceIso),
          },
        }),
        signal: controller.signal,
      }
    )
    if (!response.ok) return null
    const payload = await response.json()
    const parsed = parseRaffleAnalyticsResult(payload)
    if (!parsed) return null
    cache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, value: parsed })
    return parsed
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export async function loadRaffleAnalytics(input: {
  raffleId: string
  sinceIso: string
  fetchImpl?: typeof fetch
  env?: NodeJS.ProcessEnv
}): Promise<{
  views: number | null
  paymentsStarted: number | null
  analyticsAvailable: boolean
}> {
  const result = await queryRaffleAnalytics(input)
  if (!result) return emptyAnalytics()
  return {
    views: result.views,
    paymentsStarted: result.paymentsStarted,
    analyticsAvailable: true,
  }
}
