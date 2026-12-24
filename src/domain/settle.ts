/**
 * Between the register and the books: whose cash a deal is, and turning a logged deal back into one
 * that can be corrected.
 */
import { dealEffect, liquid, recordsOf } from './books'
import { cardName, cardText } from './card'
import { amounts, freshDraft, sums, whoseDeal, type Amount, type Draft, type Rates } from './draft'
import { allocate } from './money'
import { both, nobody, PEOPLE, type PerPerson, type Person } from './person'
import type { RawData, Sale } from './records'

/**
 * Whose cash it is. The money follows the cards: each person is paid for what was theirs, and
 * whoever keeps the cards that came in is charged for them. The parts always add up to the cash
 * that changed hands. A cost comes out of whoever paid, or half each.
 */
export function cashFor(d: Draft, phone: Person): PerPerson {
  const s = sums(d)
  const out = nobody()
  if (s.kind === 'cost') {
    if (d.whose !== 'both') out[d.whose ?? phone] = s.cash
    else [out.p1, out.p2] = allocate(s.cash, [1, 1]) as [number, number]
    return out
  }
  const person = whoseDeal(d, phone)
  const sold = nobody()
  for (const a of amounts(d, 'out')) sold[a.picked?.owner ?? person] += a.cents
  if (s.kind === 'trade') {
    for (const p of PEOPLE) out[p] = sold[p]
    out[person] -= s.out - s.cash
  } else if (both(sold) > 0) [out.p1, out.p2] = allocate(s.cash, [sold.p1, sold.p2]) as [number, number]
  else out[person] = s.cash
  return out
}

/** Puts a deal or a cost from the log back on the register as it was typed. Logging it again replaces the old one. */
export function reopen(raw: RawData, entryId: string, rates: Rates): Draft | null {
  const { sale, expenses } = recordsOf(raw, entryId)
  if (sale) return reopenDeal(sale, raw, rates)
  const [first] = expenses
  if (!first || (first.kind ?? 'cost') !== 'cost') return null
  return {
    ...freshDraft(rates), field: 'cash', agreed: expenses.reduce((n, e) => n + e.amountCents, 0), payer: 'we', cost: first.description,
    whose: expenses.length > 1 ? 'both' : first.paidByProfileId, fixes: entryId,
  }
}

function reopenDeal(s: Sale, raw: RawData, rates: Rates): Draft {
  const item = (id: string) => raw.items.find((i) => i.id === id)
  const out: Amount[] = s.lines.flatMap((l) => {
    const i = item(l.itemId)
    const picked = {
      itemId: l.itemId, owner: l.ownerProfileId, name: i ? cardName(i) : 'Deleted card',
      price: l.stickerPriceCents, worth: l.worthCents ?? i?.marketPriceCents ?? l.unitPriceCents,
    }
    return Array.from({ length: l.qty }, () => ({ cents: l.unitPriceCents, picked }))
  })
  out.push(...(s.looseOut ? (s.looseOut.amounts ?? [s.looseOut.valueCents]) : []).map((cents) => ({ cents })))

  const came: Amount[] = (s.tradeIns ?? []).flatMap((t) => {
    const i = item(t.itemId)
    return Array.from({ length: t.qty }, () => ({ cents: t.valueCents ?? t.creditCents, name: i ? cardText(i) : 'Deleted card' }))
  })
  came.push(...(s.looseIn ? (s.looseIn.amounts ?? [s.looseIn.valueCents]) : []).map((cents) => ({ cents })))

  const rate = s.rate ?? 100
  const d: Draft = {
    ...freshDraft(came.length > 0 ? { ...rates, [out.length > 0 ? 'trade' : 'cash']: rate } : rates),
    out, in: came, fixes: s.id,
    whose: s.looseIn?.ownerProfileId ?? s.tradeIns?.[0]?.ownerProfileId ?? s.looseOut?.ownerProfileId ?? null,
  }
  // Cash only counts as typed when it is not what the sum gives anyway.
  const cash = both(liquid(dealEffect(s)))
  return sums(d).cash === cash ? d : { ...d, agreed: Math.abs(cash), payer: cash < 0 ? 'we' : 'they' }
}
