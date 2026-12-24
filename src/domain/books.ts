/**
 * Reading the books: what is in stock, what each person has, and what happened.
 *
 * Nothing here is stored. Everything someone has is in one of four pots, and each pot can be checked
 * against the real thing: cash (the notes), bank (PayID and card), listed (the stock list) and bulk
 * (every card that is not on it). Bulk may go below zero: it means a listed card was sold without
 * picking it, and the total is still right.
 */
import type { Expense, Item, ProfileDoc, RawData, Sale } from './records'
import type { Method } from './draft'
import { startOfDay } from './date'
import { cardName } from './card'
import { money, signed } from './money'
import { both, NAME, nobody, PEOPLE, type PerPerson, type Person } from './person'
import { effectiveSticker } from './sticker'

// ---------- stock ----------

export interface StockRow {
  item: Item
  owner: Person
  qty: number
  /** The count before it is held at zero: below zero when the same card was sold twice. */
  net: number
  /** What it is worth, each. */
  worth: number
  /** What it is priced at on the table, each. */
  sticker: number
}

/** How many of each item are on hand: arrived, minus sold, plus or minus corrections. Callers hold it at zero. */
export function onHand(raw: Pick<RawData, 'lots' | 'sales' | 'adjustments'>): Map<string, number> {
  const n = new Map<string, number>()
  const add = (id: string, qty: number) => n.set(id, (n.get(id) ?? 0) + qty)
  for (const l of raw.lots) if (!l.deletedAt) add(l.itemId, l.qty)
  for (const a of raw.adjustments) add(a.itemId, a.qtyDelta)
  for (const s of raw.sales) if (!s.voidedAt) for (const l of s.lines) if (l.qty > 0) add(l.itemId, -l.qty)
  return n
}

const profile = (profiles: ProfileDoc[], p: Person) => profiles.find((x) => x.id === p)?.settings

/** Every listed card that has not been deleted, including ones that have sold out. */
export function stockRows(raw: RawData): StockRow[] {
  const have = onHand(raw)
  const pricing = { p1: profile(raw.profiles, 'p1'), p2: profile(raw.profiles, 'p2') }
  return raw.items
    .filter((i) => !i.deletedAt && i.kind !== 'bulk')
    .map((item) => {
      const s = pricing[item.profileId]
      const net = have.get(item.id) ?? 0
      return {
        item, owner: item.profileId, qty: Math.max(0, net), net, worth: item.marketPriceCents,
        sticker: effectiveSticker(item, s?.multiplierPermille, s?.rounding),
      }
    })
}

// ---------- the four pots ----------

/** An amount in each pot, for each person: what they have, or how much something changed it. */
export interface Pots {
  cash: PerPerson
  bank: PerPerson
  listed: PerPerson
  bulk: PerPerson
}
export type Pot = keyof Pots

const noPots = (): Pots => ({ cash: nobody(), bank: nobody(), listed: nobody(), bulk: nobody() })
const plus = (a: PerPerson, b: PerPerson): PerPerson => ({ p1: a.p1 + b.p1, p2: a.p2 + b.p2 })

export const liquid = (p: Pots): PerPerson => plus(p.cash, p.bank)
export const inventory = (p: Pots): PerPerson => plus(p.listed, p.bulk)
export const worth = (p: Pots): PerPerson => plus(liquid(p), inventory(p))

/** PayID and card takings land in the bank. Records from before the app asked are taken as notes. */
const potFor = (method: string | undefined): 'cash' | 'bank' => (method === 'payid' || method === 'card' ? 'bank' : 'cash')

/** What a deal did. `worthNow` fills in for older deals, which did not note what each card was worth. */
export function dealEffect(s: Pick<Sale, 'lines' | 'payments' | 'tradeIns' | 'looseIn' | 'looseOut'>, worthNow: (itemId: string) => number = () => 0): Pots {
  const e = noPots()
  for (const p of s.payments) if (p.method !== 'trade') e[potFor(p.method)][p.receivedByProfileId] += p.amountCents
  for (const l of s.lines) if (l.qty > 0) e.listed[l.ownerProfileId] -= l.qty * (l.worthCents ?? worthNow(l.itemId))
  for (const t of s.tradeIns ?? []) e.listed[t.ownerProfileId] += t.qty * (t.valueCents ?? t.creditCents)
  if (s.looseOut) e.bulk[s.looseOut.ownerProfileId] -= s.looseOut.valueCents
  if (s.looseIn) e.bulk[s.looseIn.ownerProfileId] += s.looseIn.valueCents
  return e
}

/** What a cost or a count did. Give it both halves of a shared cost. */
export function expenseEffect(...list: Pick<Expense, 'kind' | 'amountCents' | 'looseCents' | 'method' | 'paidByProfileId'>[]): Pots {
  const out = noPots()
  for (const e of list) {
    const p = e.paidByProfileId
    out[potFor(e.method)][p] -= e.amountCents
    out.bulk[p] += e.looseCents ?? 0
    if (e.kind === 'listed') out.listed[p] -= e.looseCents ?? 0
  }
  return out
}

type Counted = 'cash' | 'bank' | 'bulk'
const COUNTED: Counted[] = ['cash', 'bank', 'bulk']

/** What the latest count of each pot found, per person, and when. */
function lastCounts(expenses: Expense[]) {
  const last: Record<Counted, Partial<Record<Person, { at: number; cents: number }>>> = { cash: {}, bank: {}, bulk: {} }
  for (const e of expenses) {
    if (e.deletedAt || e.setCents === undefined) continue
    const pot = e.kind === 'loose-count' ? 'bulk' : potFor(e.method)
    const at = e.at ?? e.createdAt
    const before = last[pot][e.paidByProfileId]
    if (!before || at > before.at) last[pot][e.paidByProfileId] = { at, cents: e.setCents }
  }
  return last
}

/**
 * What each person has right now. A counted pot starts from what was found, and only what happened
 * after that moves it: a deal from before the count was already in the tin, even if it was corrected
 * later or the other phone only sent it afterwards.
 */
export function balances(raw: RawData, stock: StockRow[] = stockRows(raw)): Pots {
  const b = noPots()
  const found = lastCounts(raw.showExpenses)
  const since = (pot: Counted, p: Person, at: number) => { const c = found[pot][p]; return !c || at > c.at }
  const add = (e: Pots, at: number) => { for (const pot of COUNTED) for (const p of PEOPLE) if (since(pot, p, at)) b[pot][p] += e[pot][p] }

  for (const p of PEOPLE) {
    b.cash[p] = found.cash[p]?.cents ?? profile(raw.profiles, p)?.openingCashCents ?? 0
    b.bank[p] = found.bank[p]?.cents ?? 0
    b.bulk[p] = found.bulk[p]?.cents ?? 0
  }
  for (const s of raw.sales) if (!s.voidedAt) add(dealEffect(s), s.soldAt)
  for (const e of raw.showExpenses) if (!e.deletedAt) add(expenseEffect(e), e.at ?? e.createdAt)
  // The list is valued as it stands today, not as it was when each card came or went.
  for (const r of stock) b.listed[r.owner] += r.qty * r.worth
  // Older records kept bulk as items: a lump of value each.
  const have = onHand(raw)
  for (const i of raw.items) {
    if (i.kind === 'bulk' && !i.deletedAt && since('bulk', i.profileId, i.createdAt)) b.bulk[i.profileId] += Math.max(0, have.get(i.id) ?? 0) * i.marketPriceCents
  }
  return b
}

/** What a deal or cost did, in words: "Cash +$90, bulk −$45". Names are given when the money is not all yours. */
export function moved(e: Pots, me: Person): string {
  const theirs = PEOPLE.some((p) => p !== me && (e.cash[p] !== 0 || e.bank[p] !== 0))
  const money = (['cash', 'bank'] as const).flatMap((pot) => PEOPLE.filter((p) => e[pot][p] !== 0).map((p) => `${theirs ? `${NAME[p]} ` : ''}${pot} ${signed(e[pot][p])}`))
  const stock = (['listed', 'bulk'] as const).flatMap((pot) => (both(e[pot]) ? [`${pot} ${signed(both(e[pot]))}`] : []))
  const text = [...money, ...stock].join(', ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

// ---------- the log ----------

export interface Entry {
  id: string
  at: number
  kind: 'sale' | 'buy' | 'trade' | 'cost' | 'count' | 'listed'
  text: string
  effect: Pots
  method: Method | null
  /** Whose books it changed. */
  who: Person | 'both'
  by: Person
}

const list = (names: string[]) =>
  names.length <= 2 ? names.join(' and ') : `${names[0]} and ${names.length - 1} more`

/** "Gengar 284/217 and $45 of cards", "cards worth $1,070". */
function describe(names: string[], loose: Sale['looseOut'], verb: 'of' | 'worth'): string {
  const rest = !loose ? '' : verb === 'of' ? `${money(loose.valueCents)} of cards` : `cards worth ${money(loose.valueCents)}`
  return [names.length ? list(names) : '', rest].filter(Boolean).join(names.length > 1 ? ', plus ' : ' and ')
}

export function dealText(s: Pick<Sale, 'lines' | 'tradeIns' | 'looseIn' | 'looseOut'>, nameOf: (itemId: string) => string): { kind: 'sale' | 'buy' | 'trade'; text: string } {
  const names = (parts: { itemId: string; qty: number }[]) => {
    const n = new Map<string, number>()
    for (const p of parts) if (p.qty > 0) n.set(p.itemId, (n.get(p.itemId) ?? 0) + p.qty)
    return [...n].map(([id, qty]) => (qty > 1 ? `${qty} ${nameOf(id)}` : nameOf(id)))
  }
  const out = describe(names(s.lines), s.looseOut, 'of')
  const came = describe(names(s.tradeIns ?? []), s.looseIn, 'worth')
  return out && came ? { kind: 'trade', text: `Traded ${out} for ${came}` } : came ? { kind: 'buy', text: `Bought ${came}` } : { kind: 'sale', text: `Sold ${out}` }
}

function whoOf(e: Pots, fallback: Person): Person | 'both' {
  const touched = PEOPLE.filter((p) => Object.values(e).some((pot: PerPerson) => pot[p] !== 0))
  return touched.length === 2 ? 'both' : (touched[0] ?? fallback)
}

/** Every deal, cost and count that still stands, newest first. */
export function logEntries(raw: RawData): Entry[] {
  const items = new Map(raw.items.map((i) => [i.id, i]))
  const nameOf = (id: string) => { const i = items.get(id); return i ? cardName(i) : 'a card' }
  const worthNow = (id: string) => items.get(id)?.marketPriceCents ?? 0
  const out: Entry[] = []
  for (const s of raw.sales) {
    if (s.voidedAt) continue
    const effect = dealEffect(s, worthNow)
    const paid = s.payments.find((p) => p.method !== 'trade' && p.amountCents !== 0)
    out.push({
      id: s.id, at: s.soldAt, ...dealText(s, nameOf), effect, method: paid ? (paid.method as Method) : null,
      who: whoOf(effect, s.soldByProfileId), by: s.soldByProfileId,
    })
  }
  const shares = new Set<string>()
  for (const e of raw.showExpenses) {
    if (e.deletedAt || (e.shareId && shares.has(e.shareId))) continue
    if (e.shareId) shares.add(e.shareId)
    const halves = e.shareId ? raw.showExpenses.filter((x) => x.shareId === e.shareId && !x.deletedAt) : [e]
    const effect = expenseEffect(...halves)
    const kind = e.kind === 'listed' ? 'listed' : e.kind === 'cash-count' || e.kind === 'loose-count' ? 'count' : 'cost'
    out.push({
      id: e.id, at: e.at ?? e.createdAt, kind, effect, method: kind === 'cost' ? (e.method ?? null) : null, who: whoOf(effect, e.paidByProfileId), by: e.createdBy,
      text: kind === 'cost' ? e.description : kind === 'listed' ? ((e.looseCents ?? 0) > 0 ? `${nameOf(e.itemId ?? '')} back to bulk` : `Listed ${nameOf(e.itemId ?? '')}`)
        : `Counted ${e.shareId ? 'the' : `${NAME[e.paidByProfileId]}'s`} ${e.kind === 'loose-count' ? 'bulk' : potFor(e.method)}`,
    })
  }
  return out.sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : -1))
}

/** The records behind a line in the log: a deal, or a cost or count (two halves when it was shared). */
export function recordsOf(raw: Pick<RawData, 'sales' | 'showExpenses'>, entryId: string): { sale?: Sale; expenses: Expense[] } {
  const sale = raw.sales.find((s) => s.id === entryId)
  if (sale) return { sale, expenses: [] }
  const e = raw.showExpenses.find((x) => x.id === entryId)
  return { expenses: !e ? [] : e.shareId ? raw.showExpenses.filter((x) => x.shareId === e.shareId) : [e] }
}

export interface Day {
  /** Midnight at the start of the day. */
  start: number
  entries: Entry[]
  /** What deals and costs did. Counts correct the books, so they are not a gain or a loss. */
  liquid: number
  inventory: number
}

export function byDay(entries: Entry[]): Day[] {
  const days = new Map<number, Day>()
  for (const e of entries) {
    const start = startOfDay(e.at)
    const d = days.get(start) ?? { start, entries: [], liquid: 0, inventory: 0 }
    d.entries.push(e)
    if (e.kind !== 'count') {
      d.liquid += both(liquid(e.effect))
      d.inventory += both(inventory(e.effect))
    }
    days.set(start, d)
  }
  return [...days.values()].sort((a, b) => b.start - a.start)
}
