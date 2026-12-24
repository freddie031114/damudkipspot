/**
 * The register: what the keypad does, and what the deal on screen adds up to.
 *
 * A deal is three facts. Cards out (what we are charging for them), cards in (what they are worth,
 * counted at a percentage), and cash. Cash is worked out from the other two until someone types
 * what was really agreed. There are no sale / buy / trade modes: that follows from what was typed.
 *
 * Everything here is pure, so the whole register can be tested key by key.
 */
import { allocate } from './money'
import { PEOPLE, type Person } from './person'

export type Side = 'out' | 'in'
export type Field = Side | 'cash'
export type Method = 'cash' | 'payid' | 'card'
export type Digit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9'
export type Key = Digit | '00' | '.' | '+' | 'back' | 'next'

/** A card taken off the stock list. `price` is its sticker, `worth` what the books carry it at. */
export interface Picked {
  itemId: string
  owner: Person
  name: string
  price: number
  worth: number
}

/**
 * One amount on a side. On its own it is a card that is not on the list, worth what was typed.
 * Going out it can be a card picked from the list; coming in it can be given a name, which lists it.
 */
export interface Amount {
  cents: number
  picked?: Picked
  name?: string
}
type Tag = Pick<Amount, 'picked' | 'name'>

/** Percent of value given for cards coming in: one rate when paying cash, one when trading. */
export interface Rates {
  cash: number
  trade: number
}

export interface Draft {
  field: Field
  /** The digits being typed, exactly as typed ("12.5"). Empty between amounts. */
  typing: string
  /** The card the digits being typed belong to, when an earlier amount is being retyped. */
  holding: Tag
  /** The last amount on this side is waiting to be replaced: the next digit types over it. */
  open: boolean
  out: Amount[]
  in: Amount[]
  /** Cash as agreed, always positive. Null means work it out. */
  agreed: number | null
  /** Who pays, when chosen by hand. Null means whatever the sum says. */
  payer: 'they' | 'we' | null
  rates: Rates
  /** Whose deal it is, when chosen by hand. A cost can be shared by both. */
  whose: Person | 'both' | null
  /** Set when the cash is a cost (table, parking) and no cards are involved. */
  cost: string | null
  /** The logged deal this one replaces. */
  fixes: string | null
}

/** What most vendors give, until these two say otherwise. The last percentage used is remembered. */
export const START_RATES: Rates = { cash: 70, trade: 80 }
/** Six keys fit across the narrowest phone, so none of them is off the edge. Any other figure can be typed as cash. */
export const RATE_CHOICES = [100, 90, 80, 75, 70, 60] as const

export function freshDraft(rates: Rates = START_RATES): Draft {
  return {
    field: 'out', typing: '', holding: {}, open: false, out: [], in: [], agreed: null, payer: null,
    rates, whose: null, cost: null, fixes: null,
  }
}

// ---------- typing ----------

const MAX_DOLLARS = 6 // up to $999,999

export const typedCents = (s: string): number => Math.round(Number(s === '' || s === '.' ? 0 : s) * 100)

/** Cents back into what someone would have typed: 4500 is "45", 1250 is "12.50". */
export const asTyped = (cents: number): string => (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2))

function append(s: string, key: Digit | '00' | '.'): string {
  if (key === '.') return s.includes('.') ? s : (s || '0') + '.'
  let out = s
  for (const digit of key) {
    const [whole = '', part] = out.split('.')
    if (part !== undefined) {
      if (part.length < 2) out += digit
    } else if (whole === '0' || whole === '') {
      out = key === '00' ? out : digit
    } else if (whole.length < MAX_DOLLARS) out += digit
  }
  return out
}

const tagOf = ({ picked, name }: Amount): Tag => ({ ...(picked ? { picked } : {}), ...(name ? { name } : {}) })

/** The amount in progress on a side, or null when nothing is being typed there. */
function live(d: Draft): Amount | null {
  if (d.field === 'cash') return null
  if (d.typing !== '') return { cents: typedCents(d.typing), ...d.holding }
  return d.holding.picked ? { cents: d.holding.picked.price, picked: d.holding.picked } : null
}

/** Everything on a side, including the amount still being typed. */
export function amounts(d: Draft, side: Side): Amount[] {
  const now = d.field === side ? live(d) : null
  return now ? [...d[side], now] : d[side]
}

/** Finishes the amount being typed and puts it on its side. */
function settle(d: Draft): Draft {
  const now = live(d)
  const rest = { ...d, typing: '', holding: {} }
  if (d.field === 'cash' || !now || (now.cents === 0 && !now.picked)) return rest
  return { ...rest, [d.field]: [...d[d.field], now] }
}

/**
 * A deal put back on the register, to correct it. The figure most likely to be wrong is selected, so
 * the next digit types over it: the one amount there is, or else the cash.
 */
export function revisit(d: Draft): Draft {
  const s = { ...focus(d, 'cash'), typing: '' }
  const side: Side | null = s.out.length === 1 && s.in.length === 0 ? 'out' : s.in.length === 1 && s.out.length === 0 ? 'in' : null
  return s.agreed === null && s.cost === null && side ? { ...s, field: side, open: true } : s
}

/** Moves to a row. Tapping a row that holds one amount lets you type straight over it. */
export function focus(d: Draft, field: Field): Draft {
  if (field === d.field && (d.typing !== '' || d.holding.picked)) return d
  const s = settle(d)
  return { ...s, field, open: field !== 'cash' && s[field].length === 1, cost: field === 'cash' ? s.cost : null }
}

export function press(d: Draft, key: Key): Draft {
  if (key === 'next') return focus(d, d.field === 'out' ? 'in' : d.field === 'in' ? 'cash' : 'out')
  if (key === '+') return plus(d)
  if (key === 'back') return back(d)

  const typing = append(d.typing, key)
  if (typing === d.typing) return d
  if (d.field === 'cash') return { ...d, typing, agreed: typedCents(typing) }
  if (d.open && d.typing === '') {
    const last = d[d.field].at(-1)
    // Figures typed after picking a card are its price, unless there is more in the deal: then they are
    // what was agreed for the lot, and no card is quietly repriced.
    if (last?.picked && d.out.length + d.in.length > 1) return { ...d, field: 'cash', typing, agreed: typedCents(typing), holding: {}, open: false }
    return { ...d, [d.field]: d[d.field].slice(0, -1), holding: last ? tagOf(last) : {}, open: false, typing }
  }
  return { ...d, typing }
}

/** Finishes this amount and starts the next. Pressed again straight away it repeats the last one, like an adding machine. */
function plus(d: Draft): Draft {
  if (d.field === 'cash') return d
  if (d.open) return { ...d, open: false } // a selected amount: this only starts the next one
  const before = d[d.field]
  const s = { ...settle(d), open: false }
  if (s[d.field].length > before.length) return s
  const last = before.at(-1)
  return last && !last.picked && !last.name ? { ...s, [d.field]: [...before, { cents: last.cents }] } : s
}

function back(d: Draft): Draft {
  if (d.typing !== '') {
    const typing = d.typing.slice(0, -1)
    return { ...d, typing, ...(d.field === 'cash' ? { agreed: typing === '' ? null : typedCents(typing) } : {}) }
  }
  // Nothing left to rub out on the cash row: go back to the worked-out figure.
  if (d.field === 'cash') return { ...d, agreed: null, payer: d.cost === null ? null : d.payer }
  if (d.holding.picked || d.holding.name) return { ...d, holding: {}, open: false }
  const list = d[d.field]
  const last = list.at(-1)
  if (!last) return d
  const rest = { ...d, [d.field]: list.slice(0, -1), open: false }
  return last.picked ? rest : { ...rest, typing: asTyped(last.cents).slice(0, -1), holding: tagOf(last) }
}

/** Counting the till: "7" then "x100" is seven hundred-dollar notes. With nothing typed it counts one. */
export function countNotes(d: Draft, dollars: number): Draft {
  const cents = Math.round((d.typing === '' ? 1 : Number(d.typing)) * dollars) * 100
  return cents > 0 ? { ...d, typing: '', open: false, out: [...d.out, { cents }] } : d
}

// ---------- everything that is not a digit ----------

/**
 * Takes a card off the stock list, at its sticker, and the next digits type over that. A figure typed
 * just before becomes its price, if it could be: "10" and then a $180 card are two different things.
 */
export function pickCard(d: Draft, card: Picked): Draft {
  const at = d.field === 'out' ? d : focus(d, 'out')
  const typed = at.holding.picked ? 0 : typedCents(at.typing)
  if (typed > 0 && (card.price === 0 || (typed >= card.price * 0.6 && typed <= card.price * 1.4))) return { ...at, out: [...at.out, { cents: typed, picked: card }], typing: '', open: false, cost: null }
  const s = settle(at)
  return { ...s, out: [...s.out, { cents: card.price, picked: card }], open: true, cost: null }
}

/** Removes one amount. `index` counts the amount being typed as the last one. */
export function dropAmount(d: Draft, side: Side, index: number): Draft {
  const list = d[side]
  if (index < list.length) return { ...d, [side]: list.filter((_, i) => i !== index), open: false }
  return d.field === side ? { ...d, typing: '', holding: {}, open: false } : d
}

/** Names a card coming in, which puts it on the stock list. An empty name takes it off again. */
export function nameCard(d: Draft, index: number, name: string): Draft {
  const s = d.field === 'in' ? settle(d) : d
  const clean = name.trim()
  return { ...s, open: false, in: s.in.map((a, i) => (i === index ? { cents: a.cents, ...(clean ? { name: clean } : {}) } : a)) }
}

/** Choosing a percentage works the cash out again, even if a figure had been typed over it. */
export function setRate(d: Draft, percent: number): Draft {
  const which = sumAmounts(amounts(d, 'out')) > 0 ? 'trade' : 'cash'
  return { ...d, rates: { ...d.rates, [which]: percent }, agreed: null, payer: null }
}

export function setPayer(d: Draft, payer: 'they' | 'we'): Draft {
  return { ...focus(d, 'cash'), payer, cost: payer === 'we' ? d.cost : null }
}

export const setWhose = (d: Draft, whose: Person | 'both'): Draft => ({ ...d, whose })

/** "Would you take 90?" Sets the cash to a percentage of what is being charged. */
export function takePercent(d: Draft, percent: number): Draft {
  const s = focus(d, 'cash')
  return { ...s, typing: '', payer: 'they', agreed: creditFor(sums(s).out, percent) }
}

/** Cash that turned up, or went missing, when the till was counted: a deal nobody logged. */
export function missedDeal(cents: number, rates: Rates): Draft {
  return { ...freshDraft(rates), field: 'cash', agreed: Math.abs(cents), payer: cents < 0 ? 'we' : 'they' }
}

/** Turns the cash on screen into a cost. Cards and costs do not mix. */
export function asCost(d: Draft, label: string): Draft {
  const s = focus(d, 'cash')
  return { ...s, out: [], in: [], payer: 'we', cost: label }
}

/** "We paid $450, for cards": the cash typed is also what the cards are worth. */
export function asCards(d: Draft): Draft {
  const cents = d.agreed ?? 0
  return { ...d, cost: null, payer: 'we', in: cents > 0 ? [{ cents }] : [], typing: '', field: cents > 0 ? 'cash' : 'in' }
}

/** Wipes the deal but keeps the percentages, which stay put from one deal to the next. */
export const clearDraft = (d: Draft): Draft => freshDraft(d.rates)

export const isEmpty = (d: Draft): boolean =>
  d.typing === '' && !d.holding.picked && d.out.length === 0 && d.in.length === 0 && d.agreed === null && d.cost === null

// ---------- adding it up ----------

const sumAmounts = (list: Amount[]) => list.reduce((n, a) => n + a.cents, 0)

export type Kind = 'empty' | 'sale' | 'buy' | 'trade' | 'cost'

export interface Sums {
  kind: Kind
  /** What we are charging for the cards going out. */
  out: number
  /** What leaves the books with them: listed cards at their worth, the rest at what they were sold for. */
  outWorth: number
  /** What the cards coming in are worth, and how many amounts were typed. */
  in: number
  inCount: number
  /** The percentage set for cards in, and what they count for at that percentage. */
  rate: number
  credit: number
  /** What the same cards would count for in a trade, while only cards in have been typed. */
  inTrade: number
  /** Cash that will be logged: positive when they pay, negative when we pay. */
  cash: number
  payer: 'they' | 'we' | 'nobody'
  /** Cash was typed rather than worked out. */
  typed: boolean
  /** The real percentage once cash has been typed over. Null when there is nothing to compare. */
  percent: number | null
  /** What still has to be answered before this can be logged. Null when it can. */
  missing: 'amount' | 'what-for' | 'cards-in' | 'cards-out' | null
}

/**
 * What the unlisted cards going out really went for. In a haggled sale the discount is shared over
 * everything, so $95 of stickers sold for $85 takes $85 out of bulk: that is about what they were
 * worth. Cards traded or given away leave at the price that was put on them.
 */
export function looseWentFor(d: Draft): number {
  const list = amounts(d, 'out')
  const loose = sumAmounts(list.filter((a) => !a.picked))
  const paid = d.agreed !== null && d.payer !== 'we' && amounts(d, 'in').length === 0 ? d.agreed : 0
  return paid > 0 ? allocate(paid, [loose, sumAmounts(list) - loose])[0]! : loose
}

/** What cards worth `cents` count for at a percentage. Offers are made in whole dollars. */
export const creditFor = (cents: number, rate: number): number => (rate === 100 ? cents : Math.round((cents * rate) / 10_000) * 100)

export function sums(d: Draft): Sums {
  const outs = amounts(d, 'out')
  const ins = amounts(d, 'in')
  let out = sumAmounts(outs)
  let outWorth = outs.reduce((n, a) => n + (a.picked?.worth ?? 0), 0) + looseWentFor(d)
  const inn = sumAmounts(ins)
  const hasOut = outs.length > 0
  const hasIn = ins.length > 0
  const rate = out > 0 ? d.rates.trade : d.rates.cash
  const credit = creditFor(inn, rate)
  const auto = out - credit
  const typed = d.agreed !== null

  const natural = auto > 0 ? 'they' : auto < 0 ? 'we' : hasIn && !hasOut ? 'we' : 'they'
  const side = d.payer ?? natural
  // Flipping who pays without saying how much leaves the amount blank rather than guessing.
  const size = typed ? d.agreed! : side === natural ? Math.abs(auto) : 0
  const cash = side === 'they' ? size : -size || 0

  const base = { out, outWorth, in: inn, inCount: ins.length, rate, credit, inTrade: creditFor(inn, d.rates.trade), cash, typed, payer: cash > 0 ? 'they' : cash < 0 ? 'we' : 'nobody' } as const

  if (d.cost !== null) return { ...base, kind: 'cost', payer: 'we', percent: null, missing: cash === 0 ? 'amount' : null }

  if (!hasOut && !hasIn) {
    if (!typed) return { ...base, kind: 'empty', payer: side, percent: null, missing: d.payer ? 'amount' : null }
    // Only cash was typed. They paid: the cards were worth that. We paid: could be cards or a cost, so ask.
    if (side === 'they') { out = cash; outWorth = cash; return { ...base, out, outWorth, kind: 'sale', percent: null, missing: cash === 0 ? 'amount' : null } }
    return { ...base, kind: 'buy', payer: 'we', percent: null, missing: 'what-for' }
  }

  const kind: Kind = hasOut && hasIn ? 'trade' : hasOut ? 'sale' : 'buy'
  const missing =
    side !== natural && !typed ? 'amount'
    : kind === 'sale' && cash < 0 ? 'cards-in'
    : kind === 'buy' && cash > 0 ? 'cards-out'
    : null
  const ratio = kind === 'sale' ? (out > 0 ? cash / out : null) : inn > 0 ? (out - cash) / inn : null
  return { ...base, kind, percent: typed && ratio !== null ? Math.round(ratio * 100) : null, missing }
}

/** Whose deal this is: chosen by hand, else whoever owns the picked cards, else whoever holds the phone. */
export function whoseDeal(d: Draft, phoneOwner: Person): Person {
  if (d.whose && d.whose !== 'both') return d.whose
  const owners = new Set(amounts(d, 'out').flatMap((a) => (a.picked ? [a.picked.owner] : [])))
  return owners.size === 1 ? [...owners][0]! : phoneOwner
}

/** How many of each card are already in this deal, so the same single card is not offered twice. */
export function takenCounts(d: Draft): Map<string, number> {
  const m = new Map<string, number>()
  for (const a of amounts(d, 'out')) if (a.picked) m.set(a.picked.itemId, (m.get(a.picked.itemId) ?? 0) + 1)
  return m
}

/** The ways this deal can be paid. Empty when no money changes hands. We cannot pay a customer by card. */
export function waysToPay(s: Sums): Method[] {
  if (s.payer === 'nobody' && s.kind !== 'empty') return []
  return s.payer === 'we' && s.kind !== 'cost' ? ['cash', 'payid'] : ['cash', 'payid', 'card']
}

// ---------- remembering it ----------

/** The percentages last used on this phone. */
export function reviveRates(json: string | null): Rates {
  try {
    const v = JSON.parse(json ?? 'null') as Partial<Rates> | null
    return { cash: isRate(v?.cash) ? v.cash : START_RATES.cash, trade: isRate(v?.trade) ? v.trade : START_RATES.trade }
  } catch {
    return START_RATES
  }
}

const isRate = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0 && (n as number) <= 100

/** Rebuilds a draft saved on this phone. Anything unexpected is thrown away rather than trusted. */
export function reviveDraft(json: string | null, rates: Rates): Draft {
  const blank = freshDraft(rates)
  if (!json) return blank
  try {
    const v = JSON.parse(json) as Partial<Draft>
    const person = (x: unknown): x is Person => PEOPLE.includes(x as Person)
    const cents = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0
    const picked = (x: unknown): x is Picked => {
      const p = x as Picked | null
      return !!p && typeof p.itemId === 'string' && typeof p.name === 'string' && person(p.owner) && cents(p.price) && cents(p.worth)
    }
    const tag = (x: unknown): x is Tag => {
      const t = x as Tag | null
      return !!t && typeof t === 'object' && (t.picked === undefined || picked(t.picked)) && (t.name === undefined || typeof t.name === 'string')
    }
    const list = (x: unknown): x is Amount[] => Array.isArray(x) && x.every((a: Amount) => tag(a) && cents(a.cents))
    const ok =
      (v.field === 'out' || v.field === 'in' || v.field === 'cash') && typeof v.typing === 'string' && /^\d{0,6}(\.\d{0,2})?$/.test(v.typing) &&
      tag(v.holding) && list(v.out) && list(v.in) && (v.agreed === null || cents(v.agreed)) &&
      (v.payer === null || v.payer === 'they' || v.payer === 'we') && (v.whose === null || v.whose === 'both' || person(v.whose)) &&
      (v.cost === null || typeof v.cost === 'string') && (v.fixes === null || typeof v.fixes === 'string')
    // A saved deal keeps the percentages it was being done at, which for an old deal are not today's.
    const own = v.rates && isRate(v.rates.cash) && isRate(v.rates.trade) ? v.rates : rates
    return ok ? { ...blank, ...v, open: v.open === true, rates: own } as Draft : blank
  } catch {
    return blank
  }
}
