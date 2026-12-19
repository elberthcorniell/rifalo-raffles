import { headers } from 'next/headers'
import { AdminShell } from '@/components/admin/AdminShell'
import { PATHNAME_HEADER } from '@/lib/tenant-host'
import { requireOrgAdmin } from '@/lib/supabase/require-admin'
import { parseQuotaRow, type TicketQuota } from '@/lib/billing'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = (await headers()).get(PATHNAME_HEADER) || ''
  if (pathname === '/admin/login' || pathname === '/admin/onboarding') {
    return children
  }

  let quota: TicketQuota | null = null
  let pendingReceipts = 0
  let email: string | null = null
  let userId: string | null = null
  let whatsappCollected = false
  const auth = await requireOrgAdmin()
  if (!('error' in auth)) {
    email = auth.user.email ?? null
    userId = auth.user.id
    const [{ data }, contact, pendingResult] = await Promise.all([
      auth.admin.rpc('org_ticket_quota', { p_org_id: auth.org.id }),
      auth.admin.from('profile_whatsapp').select('whatsapp').eq('user_id', auth.user.id).maybeSingle(),
      auth.admin
        .from('purchases')
        .select('*', { count: 'exact', head: true })
        .eq('org_id', auth.org.id)
        .eq('status', 'pending'),
    ])
    quota = parseQuotaRow(data)
    pendingReceipts = pendingResult.count ?? 0
    // Hide the prompt if the table is missing (migration not applied yet)
    // or this user already left a number.
    whatsappCollected = Boolean(contact.error) || Boolean(contact.data?.whatsapp?.trim())
  }

  return (
    <AdminShell
      initialQuota={quota}
      initialPendingReceipts={pendingReceipts}
      email={email}
      userId={userId}
      whatsappCollected={whatsappCollected}
    >
      {children}
    </AdminShell>
  )
}
