import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import {
  isValidSlug,
  RESERVED_SLUGS,
} from '@/lib/constants'
import { orgAdminPath, ONBOARDING_PATH } from '@/lib/onboarding'
import { ORG_ID_HEADER, ORG_SLUG_HEADER, PATHNAME_HEADER, parseHost } from '@/lib/tenant-host'
import { isTenantContentPath } from '@/lib/storefront-paths'
import { isBlogUnsubscribePath, isMarketingBlogPath } from '@/lib/blog-paths'
import { isSuperadminEmail, isSuperadminPath } from '@/lib/superadmin'
import { effectiveOrgPlan } from '@/lib/billing'
import { readTenantRow, TenantLookupError, TENANT_UNAVAILABLE_BODY } from '@/lib/tenant-lookup'

function createServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

type ServiceClient = NonNullable<ReturnType<typeof createServiceClient>>

type TenantOrg = {
  id: string
  slug: string
  onboarding_completed_at: string | null
}

/** Left-most label, ignoring a leading www. Used when the host is not a known tenant subdomain. */
function assumeTenantSlug(host: string): string | null {
  const bare = host.replace(/^www\./, '')
  if (bare === 'localhost' || bare === '127.0.0.1') return null
  const [label, ...rest] = bare.split('.')
  if (!label || rest.length === 0 || label === 'www') return null
  return label
}

async function lookupOrgByCustomDomain(service: ServiceClient, host: string): Promise<TenantOrg | null> {
  const domains = host.startsWith('www.') ? [host, host.slice(4)] : [host]
  for (const domain of domains) {
    const data = readTenantRow(
      await service
        .from('organizations')
        .select('id, slug, plan, plan_override, custom_domain, onboarding_completed_at')
        .eq('custom_domain', domain)
        .maybeSingle()
    )

    if (data && effectiveOrgPlan(data) === 'unlimited') return data
  }
  return null
}

async function lookupOrgBySlug(service: ServiceClient, slug: string): Promise<TenantOrg | null> {
  if (!isValidSlug(slug) || (RESERVED_SLUGS as readonly string[]).includes(slug)) return null
  return readTenantRow(
    await service
      .from('organizations')
      .select('id, slug, onboarding_completed_at')
      .eq('slug', slug)
      .maybeSingle()
  )
}

/** Preserve subdomain when redirecting (nextUrl may use the bind host). */
function tenantRedirect(request: NextRequest, pathname: string, search?: Record<string, string>) {
  const host = request.headers.get('host') || 'localhost:3000'
  const proto = host.includes('localhost') || host.startsWith('127.') ? 'http' : 'https'
  const url = new URL(`${proto}://${host}${pathname}`)
  if (search) {
    for (const [k, v] of Object.entries(search)) {
      url.searchParams.set(k, v)
    }
  }
  return NextResponse.redirect(url)
}

async function continueAsTenant(
  request: NextRequest,
  requestHeaders: Headers,
  pathname: string,
  service: ServiceClient,
  org: TenantOrg
) {
  if (
    isMarketingBlogPath(pathname) ||
    isBlogUnsubscribePath(pathname) ||
    pathname === '/sitemap.xml'
  ) {
    return new NextResponse('Not Found', { status: 404 })
  }

  requestHeaders.set(ORG_ID_HEADER, org.id)
  requestHeaders.set(ORG_SLUG_HEADER, org.slug)

  let supabaseResponse = NextResponse.next({
    request: { headers: requestHeaders },
  })

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !anonKey) {
    return supabaseResponse
  }

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        supabaseResponse = NextResponse.next({
          request: { headers: requestHeaders },
        })
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        )
      },
    },
  })

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const isAdminRoute = pathname.startsWith('/admin')
  const isLoginRoute = pathname === '/admin/login'
  const isOnboardingRoute = pathname === ONBOARDING_PATH

  if (isAdminRoute && !isLoginRoute) {
    if (!user) {
      return tenantRedirect(request, '/admin/login', { next: pathname })
    }

    const { data: membership } = await service
      .from('org_members')
      .select('role')
      .eq('org_id', org.id)
      .eq('user_id', user.id)
      .maybeSingle()

    if (!membership) {
      return tenantRedirect(request, '/admin/login', { error: 'unauthorized' })
    }

    if (!isOnboardingRoute && !org.onboarding_completed_at) {
      return tenantRedirect(request, ONBOARDING_PATH)
    }
  }

  if (isLoginRoute && user) {
    const { data: membership } = await service
      .from('org_members')
      .select('role')
      .eq('org_id', org.id)
      .eq('user_id', user.id)
      .maybeSingle()

    if (membership) {
      return tenantRedirect(request, orgAdminPath(org))
    }
  }

  if (
    pathname.startsWith('/platform') ||
    pathname.startsWith('/superadmin') ||
    pathname === '/signup' ||
    pathname === '/login'
  ) {
    return new NextResponse('Not Found', { status: 404 })
  }

  return supabaseResponse
}

const MISSING_ORG_PATH = '/platform/missing'

/** Subdomain (or custom domain) that was supposed to be an organization, but none exists. */
function continueAsMissingOrg(request: NextRequest, pathname: string) {
  if (pathname.startsWith('/api')) {
    return NextResponse.json({ error: 'Organización no encontrada' }, { status: 404 })
  }

  const rewriteUrl = request.nextUrl.clone()
  rewriteUrl.pathname = MISSING_ORG_PATH
  return NextResponse.rewrite(rewriteUrl)
}

/** Apex and any host that does not resolve to an organization. */
async function continueAsPlatform(
  request: NextRequest,
  requestHeaders: Headers,
  pathname: string
) {
  // Platform hosts never resolve an org; drop client-supplied org headers.
  requestHeaders.delete(ORG_ID_HEADER)
  requestHeaders.delete(ORG_SLUG_HEADER)
  let supabaseResponse = NextResponse.next({
    request: { headers: requestHeaders },
  })

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  let user: { email?: string | null } | null = null
  if (url && anonKey) {
    const supabase = createServerClient(url, anonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({
            request: { headers: requestHeaders },
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    })
    try {
      const { data } = await supabase.auth.getUser()
      user = data.user
    } catch {
      user = null
    }
  }

  // Rewrite home, auth, and the public catalog under /platform
  // (URL stays /, /signup, /login, /explore)
  if (pathname === '/' || pathname === '') {
    const rewriteUrl = request.nextUrl.clone()
    rewriteUrl.pathname = '/platform'
    return NextResponse.rewrite(rewriteUrl, {
      request: { headers: requestHeaders },
    })
  }

  if (
    pathname === '/signup' ||
    pathname === '/login' ||
    pathname === '/explore' ||
    pathname.startsWith('/explore/')
  ) {
    const rewriteUrl = request.nextUrl.clone()
    rewriteUrl.pathname = `/platform${pathname}`
    return NextResponse.rewrite(rewriteUrl, {
      request: { headers: requestHeaders },
    })
  }

  if (isSuperadminPath(pathname)) {
    if (!user) {
      return tenantRedirect(request, '/login', { next: '/superadmin' })
    }
    if (!isSuperadminEmail(user.email)) {
      const rewriteUrl = request.nextUrl.clone()
      rewriteUrl.pathname = '/platform/not-found'
      return NextResponse.rewrite(rewriteUrl)
    }
    return supabaseResponse
  }

  // Block tenant-only routes on the platform site
  if (
    pathname.startsWith('/admin') ||
    pathname.startsWith('/raffles') ||
    pathname.startsWith('/verify-tickets') ||
    isTenantContentPath(pathname)
  ) {
    const rewriteUrl = request.nextUrl.clone()
    rewriteUrl.pathname = '/platform/not-found'
    return NextResponse.rewrite(rewriteUrl)
  }

  return supabaseResponse
}

export async function updateSession(request: NextRequest) {
  const pathname = request.nextUrl.pathname

  // Skip static assets (but never skip `/`)
  if (
    pathname !== '/' &&
    (pathname.startsWith('/_next') ||
      pathname.startsWith('/favicon') ||
      /\.(?:svg|png|jpg|jpeg|gif|webp|ico)$/i.test(pathname))
  ) {
    return NextResponse.next({ request })
  }

  const hostname = request.headers.get('host') || 'localhost:3000'
  const resolved = parseHost(hostname)
  const requestHeaders = new Headers(request.headers)
  requestHeaders.set(PATHNAME_HEADER, pathname)

  if (resolved.kind === 'apex' || resolved.slug === 'www') {
    return continueAsPlatform(request, requestHeaders, pathname)
  }

  const service = createServiceClient()
  if (service) {
    try {
      return await routeTenantHost(request, requestHeaders, pathname, service, resolved)
    } catch (error) {
      if (!(error instanceof TenantLookupError)) throw error
      console.error('tenant_lookup_failed', {
        host: resolved.host,
        status: error.status,
        code: error.code,
        message: error.message,
      })
      return new NextResponse(TENANT_UNAVAILABLE_BODY, {
        status: 503,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'retry-after': '60',
        },
      })
    }
  }

  return continueAsPlatform(request, requestHeaders, pathname)
}

async function routeTenantHost(
  request: NextRequest,
  requestHeaders: Headers,
  pathname: string,
  service: ServiceClient,
  resolved: ReturnType<typeof parseHost>
) {
  const orgFromDomain = await lookupOrgByCustomDomain(service, resolved.host)
  if (orgFromDomain) {
    return continueAsTenant(request, requestHeaders, pathname, service, orgFromDomain)
  }

  const slug =
    resolved.kind === 'tenant' && resolved.slug ? resolved.slug : assumeTenantSlug(resolved.host)

  if (slug === 'www') {
    return continueAsPlatform(request, requestHeaders, pathname)
  }

  if (slug && isValidSlug(slug) && !(RESERVED_SLUGS as readonly string[]).includes(slug)) {
    const org = await lookupOrgBySlug(service, slug)
    if (org) {
      return continueAsTenant(request, requestHeaders, pathname, service, org)
    }
    if (resolved.kind === 'tenant') {
      return continueAsMissingOrg(request, pathname)
    }
  }

  return continueAsPlatform(request, requestHeaders, pathname)
}
