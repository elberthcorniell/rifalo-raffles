import { createAdminClient } from '@/lib/supabase/admin'

/** Activate a draft raffle and finish onboarding after a trial or paid plan starts. */
export async function publishRaffleForOrg(
  orgId: string,
  raffleId?: string | null
): Promise<{ raffleId: string; title: string } | null> {
  const admin = createAdminClient()

  let targetId = raffleId || null
  if (!targetId) {
    const { data: org } = await admin
      .from('organizations')
      .select('pending_publish_raffle_id')
      .eq('id', orgId)
      .maybeSingle()
    targetId = org?.pending_publish_raffle_id || null
  }

  if (!targetId) {
    const { data: drafts } = await admin
      .from('raffles')
      .select('id, title, status')
      .eq('org_id', orgId)
      .eq('status', 'draft')
      .order('created_at', { ascending: false })
      .limit(1)
    targetId = drafts?.[0]?.id ?? null
  }

  if (!targetId) return null

  const { data: raffle, error } = await admin
    .from('raffles')
    .update({ status: 'active' })
    .eq('id', targetId)
    .eq('org_id', orgId)
    .select('id, title')
    .maybeSingle()

  if (error || !raffle) return null

  const completedAt = new Date().toISOString()
  await admin
    .from('organizations')
    .update({
      pending_publish_raffle_id: null,
      onboarding_completed_at: completedAt,
    })
    .eq('id', orgId)
    .is('onboarding_completed_at', null)

  await admin
    .from('organizations')
    .update({ pending_publish_raffle_id: null })
    .eq('id', orgId)

  return { raffleId: raffle.id, title: raffle.title }
}

export async function markTrialUsed(orgId: string): Promise<boolean> {
  const admin = createAdminClient()
  const { data } = await admin
    .from('organizations')
    .select('trial_used_at')
    .eq('id', orgId)
    .maybeSingle()

  if (data?.trial_used_at) return false

  const { error } = await admin
    .from('organizations')
    .update({ trial_used_at: new Date().toISOString() })
    .eq('id', orgId)
    .is('trial_used_at', null)

  return !error
}
