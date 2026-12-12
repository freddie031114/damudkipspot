import type { ProfileId } from './sale'
import type { LooseOut, SalePayment } from './sale'

export interface LiquidSale { payments: SalePayment[]; voidedAt: number | null }
export interface LiquidCost { amountCents: number; paidByProfileId: ProfileId; deletedAt: number | null }

/**
 * Cash each person is holding: what they started with, plus money they took in, minus money they
 * paid out to customers and costs they paid. Trade credit is not money. Card and PayID count as
 * cash. Voided deals and removed costs are ignored.
 */
export function liquidByProfile(input: { opening: Record<ProfileId, number>; sales: LiquidSale[]; costs: LiquidCost[] }): Record<ProfileId, number> {
  const out: Record<ProfileId, number> = { p1: input.opening.p1, p2: input.opening.p2 }
  for (const s of input.sales) {
    if (s.voidedAt) continue
    for (const p of s.payments) if (p.method !== 'trade') out[p.receivedByProfileId] += p.amountCents
  }
  for (const c of input.costs) if (!c.deletedAt) out[c.paidByProfileId] -= c.amountCents
  return out
}

export interface StockRow { profileId: ProfileId; kind: string; marketValueCents: number }

/**
 * What each person's stock is worth: every item at its value times how many are on hand, plus
 * their bulk cards, less the value of cards that went out by total (see LooseOut).
 */
export function inventoryByProfile(rows: StockRow[], sales: { looseOut?: LooseOut; voidedAt: number | null }[]): Record<ProfileId, number> {
  const out: Record<ProfileId, number> = { p1: 0, p2: 0 }
  const bulk: Record<ProfileId, number> = { p1: 0, p2: 0 }
  for (const r of rows) (r.kind === 'bulk' ? bulk : out)[r.profileId] += r.marketValueCents
  for (const s of sales) if (!s.voidedAt && s.looseOut) bulk[s.looseOut.ownerProfileId] -= s.looseOut.valueCents
  return { p1: out.p1 + Math.max(0, bulk.p1), p2: out.p2 + Math.max(0, bulk.p2) }
}
