import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { isTrialFunnelStep, logTrialFunnel } from '@/lib/trial-funnel'

const CLIENT_STEPS = new Set([
  'signup_page_view',
  'account_created',
  'wizard_step_completed',
  'publish_clicked',
  'plan_step_viewed',
  'plan_selected',
  'stripe_returned',
])

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}))
  const step = body?.step
  if (!isTrialFunnelStep(step) || !CLIENT_STEPS.has(step)) {
    return NextResponse.json({ success: false, error: 'Paso inválido' }, { status: 400 })
  }

  let userId: string | null = typeof body.userId === 'string' ? body.userId : null
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (user?.id) userId = user.id
  } catch {
    // Anonymous signup page views still get a server log.
  }

  await logTrialFunnel(step, {
    distinctId: userId || (typeof body.distinctId === 'string' ? body.distinctId : null),
    orgId: typeof body.orgId === 'string' ? body.orgId : null,
    userId,
    raffleId: typeof body.raffleId === 'string' ? body.raffleId : null,
    plan: typeof body.plan === 'string' ? body.plan : null,
    sessionId: typeof body.sessionId === 'string' ? body.sessionId : null,
    result: typeof body.result === 'string' ? body.result : null,
    reason: typeof body.reason === 'string' ? body.reason : null,
    wizardStep:
      typeof body.wizardStep === 'number' || typeof body.wizardStep === 'string'
        ? body.wizardStep
        : null,
    trial: typeof body.trial === 'boolean' ? body.trial : null,
  })

  return NextResponse.json({ success: true })
}
