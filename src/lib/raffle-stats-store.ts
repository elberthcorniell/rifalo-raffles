import type { SupabaseClient } from '@supabase/supabase-js'
import {
  countBuyersWhoSentPayment,
  type PurchaseReceiptRow,
} from '@/lib/raffle-stats'

const PAGE_SIZE = 1000

export async function countRafflePaymentsSent(
  admin: SupabaseClient,
  orgId: string,
  raffleId: string
): Promise<number> {
  const rows: PurchaseReceiptRow[] = []
  let from = 0

  while (true) {
    const { data, error } = await admin
      .from('purchases')
      .select('id, customer_id, kind, voucher_path, notes')
      .eq('org_id', orgId)
      .eq('raffle_id', raffleId)
      .eq('kind', 'paid')
      .order('submitted_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1)

    if (error) throw new Error(error.message)
    const page = (data || []) as PurchaseReceiptRow[]
    rows.push(...page)
    if (page.length < PAGE_SIZE) break
    from += PAGE_SIZE
  }

  return countBuyersWhoSentPayment(rows)
}
