'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  LayoutDashboard,
  Ticket,
  ShoppingCart,
  Building2,
  Globe,
  Link2,
  Megaphone,
  LogOut,
  Menu,
  MessageSquareQuote,
  CreditCard,
  Users,
  KeyRound,
  Scale,
  Lock,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useEffect, useState } from 'react'
import { useOrgBrand } from '@/components/OrgBrandProvider'
import { FreePlanUpgradeNotice } from '@/components/admin/FreePlanUpgradeNotice'
import { WhatsappHelpPrompt } from '@/components/admin/WhatsappHelpPrompt'
import { rifaloSupportWhatsappUrl } from '@/config/support'
import { planIncludes, type TicketQuota } from '@/lib/billing'
import { freePlanUpgradeNotice } from '@/lib/free-plan-notice'
import { PLAN_LABEL } from '@/lib/plan-upgrade'

type NavItem = {
  href: string
  label: string
  icon: LucideIcon
  requiredPlan?: 'plus' | 'unlimited'
}

const nav: NavItem[] = [
  { href: '/admin', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/admin/raffles', label: 'Rifas', icon: Ticket },
  { href: '/admin/purchases', label: 'Compras', icon: ShoppingCart },
  { href: '/admin/bank-accounts', label: 'Cuentas', icon: Building2 },
  { href: '/admin/testimonials', label: 'Testimonios', icon: MessageSquareQuote },
  { href: '/admin/legal', label: 'Legal', icon: Scale },
  { href: '/admin/billing', label: 'Facturación', icon: CreditCard },
  { href: '/admin/team', label: 'Equipo', icon: Users, requiredPlan: 'unlimited' },
  { href: '/admin/settings', label: 'Sitio web', icon: Globe },
  { href: '/admin/domain', label: 'Dominio', icon: Link2, requiredPlan: 'unlimited' },
  { href: '/admin/ads', label: 'Anuncios', icon: Megaphone, requiredPlan: 'unlimited' },
  { href: '/admin/account', label: 'Cuenta', icon: KeyRound },
]

export function AdminShell({
  children,
  initialQuota = null,
  initialPendingReceipts = 0,
  email = null,
  userId = null,
  whatsappCollected = false,
}: {
  children: React.ReactNode
  initialQuota?: TicketQuota | null
  initialPendingReceipts?: number
  email?: string | null
  userId?: string | null
  whatsappCollected?: boolean
}) {
  const pathname = usePathname()
  const router = useRouter()
  const brand = useOrgBrand()
  const [open, setOpen] = useState(false)
  const [quota, setQuota] = useState<TicketQuota | null>(initialQuota)
  const [pendingReceipts, setPendingReceipts] = useState(initialPendingReceipts)

  useEffect(() => {
    fetch('/api/admin/billing')
      .then((r) => r.json())
      .then((json) => {
        if (json.success && json.data?.quota) setQuota(json.data.quota)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    let ignore = false
    fetch('/api/admin/stats')
      .then((r) => r.json())
      .then((json) => {
        if (ignore) return
        if (json.success && Number.isFinite(json.data?.pendingPurchases)) {
          setPendingReceipts(Number(json.data.pendingPurchases))
        }
      })
      .catch(() => {})
    return () => {
      ignore = true
    }
  }, [pathname])

  const handleLogout = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/admin/login')
    router.refresh()
  }

  const isActive = (href: string) =>
    href === '/admin' ? pathname === '/admin' : pathname.startsWith(href)

  const plan = quota?.plan ?? null
  const upgradeNotice =
    quota == null || pathname.startsWith('/admin/billing')
      ? null
      : freePlanUpgradeNotice({
          plan: quota.plan,
          ticketsUsed: quota.used,
          ticketLimit: quota.limit,
          pendingReceipts,
        })

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 w-64 bg-[#0B2447] text-white flex flex-col transition-transform lg:translate-x-0 lg:sticky lg:top-0 lg:h-screen lg:shrink-0',
          open ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="shrink-0 p-6 border-b border-white/10">
          <p className="text-xs uppercase tracking-wider text-white/60">Admin</p>
          <h1>
            {brand.logo ? (
              <img
                src={brand.logo}
                alt={brand.name}
                className="h-10 w-auto max-w-full object-contain object-left"
              />
            ) : (
              <span className="font-bold text-lg">{brand.name}</span>
            )}
          </h1>
        </div>
        <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 space-y-1 flex flex-col">
          <div className="space-y-1">
            {nav.map((item) => {
              const Icon = item.icon
              const locked =
                item.requiredPlan != null &&
                plan != null &&
                !planIncludes(plan, item.requiredPlan)
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className={cn(
                    'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                    isActive(item.href)
                      ? 'bg-white/15 text-white'
                      : 'text-white/70 hover:bg-white/10 hover:text-white'
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="min-w-0 truncate">{item.label}</span>
                  {locked && item.requiredPlan && (
                    <span
                      data-plan-lock={item.requiredPlan}
                      className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-medium text-white/75"
                    >
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      {PLAN_LABEL[item.requiredPlan]}
                    </span>
                  )}
                </Link>
              )
            })}
          </div>
          {quota && (
            <SidebarQuota quota={quota} onNavigate={() => setOpen(false)} />
          )}
        </nav>
        <div className="shrink-0 p-4 border-t border-white/10 space-y-1">
          <SupportHelpLink
            onClick={() => setOpen(false)}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          />
          {email && (
            <Link
              href="/admin/account"
              onClick={() => setOpen(false)}
              className="block px-3 py-1 text-xs text-white/50 truncate hover:text-white"
              title={email}
            >
              {email}
            </Link>
          )}
          <Button
            variant="ghost"
            className="w-full justify-start text-white/70 hover:text-white hover:bg-white/10"
            onClick={handleLogout}
          >
            <LogOut className="h-4 w-4 mr-2" />
            Cerrar sesión
          </Button>
        </div>
      </aside>

      {open && (
        <div
          className="fixed inset-x-0 top-0 bottom-0 bg-black/40 z-30 lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-white border-b px-4 py-3 flex items-center gap-3 lg:hidden">
          <Button variant="ghost" size="icon" onClick={() => setOpen(true)}>
            <Menu className="h-5 w-5" />
          </Button>
          {brand.logo ? (
            <img
              src={brand.logo}
              alt={brand.name}
              className="h-8 w-auto max-w-[10rem] object-contain"
            />
          ) : (
            <span className="font-semibold text-[#0B2447]">{brand.name}</span>
          )}
          <SupportHelpLink className="ml-auto inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm font-medium text-[#0B2447]/80 hover:bg-slate-100 hover:text-[#0B2447]" />
        </header>
        <main className="flex-1 p-4 md:p-8">
          {upgradeNotice ? <FreePlanUpgradeNotice notice={upgradeNotice} /> : null}
          {children}
        </main>
      </div>
      <WhatsappHelpPrompt userId={userId} collected={whatsappCollected} />
    </div>
  )
}

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <path
        fill="currentColor"
        d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"
      />
    </svg>
  )
}

function SupportHelpLink({
  className,
  onClick,
}: {
  className?: string
  onClick?: () => void
}) {
  return (
    <a
      href={rifaloSupportWhatsappUrl()}
      target="_blank"
      rel="noreferrer"
      onClick={onClick}
      className={className}
    >
      <WhatsAppIcon className="h-4 w-4 shrink-0" />
      Ayuda
    </a>
  )
}

function SidebarQuota({
  quota,
  onNavigate,
}: {
  quota: TicketQuota
  onNavigate: () => void
}) {
  const atLimit = quota.limit != null && (quota.remaining ?? 0) <= 0
  const low =
    quota.limit != null && (quota.remaining ?? 0) > 0 && (quota.remaining ?? 0) <= 25
  const pct =
    quota.limit != null && quota.limit > 0
      ? Math.min(100, Math.round((quota.used / quota.limit) * 100))
      : 0

  return (
    <Link
      href="/admin/billing"
      onClick={onNavigate}
      className="mt-auto block rounded-lg bg-white/10 px-3 py-3 hover:bg-white/15 transition-colors"
    >
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-white/60">Boletos del mes</span>
        <span className="text-white/80">{PLAN_LABEL[quota.plan]}</span>
      </div>
      <p className="mt-1 text-sm font-semibold text-white">
        {quota.limit == null ? `${quota.used} · Ilimitado` : `${quota.used} / ${quota.limit}`}
      </p>
      {quota.limit != null && (
        <div className="mt-2 h-1.5 rounded-full bg-white/15 overflow-hidden">
          <div
            className={cn(
              'h-full rounded-full',
              atLimit ? 'bg-red-400' : low ? 'bg-amber-400' : 'bg-[#64B5F6]'
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
    </Link>
  )
}
