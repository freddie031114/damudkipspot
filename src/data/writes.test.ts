import { describe, expect, it } from 'vitest'
import { balances, dealEffect, inventory, liquid, logEntries, onHand, stockRows, worth, type Pots } from '../domain/books'
import { asCost, focus, freshDraft, nameCard, pickCard, press, revisit, setPayer, setRate, setWhose, sums, whoseDeal, amounts, type Draft, type Key, type Picked } from '../domain/draft'
import { cashFor, reopen } from '../domain/settle'
import type { RawData, WriteOp } from '../domain/records'
import { both, nobody, PEOPLE, type Person } from '../domain/person'
import { addCard, count, editCard, importCards, listing, logDraft, removeCard, restoreCard, unlist, voidEntry, type Change, type Ctx } from './writes'

// ---------- a small shop to try things on ----------

class Shop {
  raw: RawData = { items: [], lots: [], sales: [], adjustments: [], showExpenses: [], profiles: [] }
  private n = 0
  private clock = 1_000
  ctx = (actor: Person = 'p1'): Ctx => ({ actor, now: ++this.clock, newId: () => `id${++this.n}` })

  write(ops: WriteOp[]) {
    for (const op of ops) {
      const list = (this.raw as unknown as Record<string, { id: string }[]>)[op.collection]
      if (!list) continue // audit and import records are never read
      const i = list.findIndex((x) => x.id === op.id)
      if (op.merge && i < 0) throw new Error(`Changed ${op.collection}/${op.id} before it existed`)
      if (!op.merge && i >= 0) throw new Error(`Created ${op.collection}/${op.id} twice`)
      const doc = { ...(op.merge ? list[i] : {}), ...op.data } as { id: string }
      ;(this.raw as unknown as Record<string, unknown[]>)[op.collection] = i >= 0 ? list.with(i, doc) : [...list, doc]
    }
  }
  do(c: Change | null) { if (c) this.write(c.ops); return c }
  undo(c: Change | null, actor: Person = 'p1') { if (c) this.write(c.undo!(this.ctx(actor))) }
  get now() { return balances(this.raw) }
  row(name: string) { return stockRows(this.raw).find((r) => r.item.name === name)! }
  pick(name: string): Picked {
    const r = this.row(name)
    return { itemId: r.item.id, owner: r.owner, name: `${r.item.name}`, price: r.sticker, worth: r.worth }
  }
}

function shop() {
  const s = new Shop()
  s.do(addCard(s.ctx(), { text: 'Gengar 284/217 NM', owner: 'p1', worthCents: 124000, qty: 1, stickerCents: null }, false))
  s.do(addCard(s.ctx(), { text: 'Lucario SWSH291', owner: 'p2', worthCents: 3200, qty: 8, stickerCents: null }, false))
  s.do(count(s.ctx(), 'p1', 'cash', 120500, nobody()))
  s.do(count(s.ctx('p2'), 'p2', 'cash', 84000, nobody()))
  s.do(count(s.ctx(), 'p1', 'bulk', 125400, nobody()))
  s.do(count(s.ctx(), 'p2', 'bulk', 194000, nobody()))
  return s
}

const type = (d: Draft, keys: string) => {
  let out = d
  for (const k of keys.match(/00|./g) ?? []) out = press(out, (k === '>' ? 'next' : k === '<' ? 'back' : k) as Key)
  return out
}
const start = (keys = '') => type(freshDraft(), keys)
const sale = (s: Shop) => s.raw.sales.at(-1)!

describe('logging what is on the register', () => {
  it('a sale by value moves cash up and bulk down', () => {
    const s = shop()
    s.do(logDraft(s.ctx(), start('45'), 'cash', s.raw))
    expect(s.now.cash).toEqual({ p1: 125000, p2: 84000 })
    expect(s.now.bulk).toEqual({ p1: 120900, p2: 194000 })
    expect(logEntries(s.raw)[0]).toMatchObject({ kind: 'sale', text: 'Sold $45 of cards', method: 'cash', who: 'p1' })
  })
  it('loose cards sold at a haggled price leave bulk at that price, which is about what they were worth', () => {
    const s = shop()
    const c = s.do(logDraft(s.ctx(), start('45+30+20>>85'), 'payid', s.raw))!
    expect(both(liquid(c.effect!))).toBe(8500)
    expect(both(inventory(c.effect!))).toBe(-8500)
    expect(sale(s).looseOut).toEqual({ ownerProfileId: 'p1', valueCents: 8500, amounts: [4500, 3000, 2000] })
    expect(logEntries(s.raw)[0]!.text).toBe('Sold $85 of cards')
  })
  it('a listed card leaves at its worth however hard it was haggled, and only the rest takes the discount', () => {
    const s = shop()
    const d = type(pickCard(start(), s.pick('Lucario')), '+65>>90') // $35 sticker, $32 worth, with $65 of loose cards, all for $90
    const c = s.do(logDraft(s.ctx('p2'), setWhose(d, 'p2'), 'cash', s.raw))!
    expect(c.effect).toEqual({ cash: { p1: 0, p2: 9000 }, bank: nobody(), listed: { p1: 0, p2: -3200 }, bulk: { p1: 0, p2: -5850 } })
  })
  it('cards given away still leave stock', () => {
    const s = shop()
    const c = s.do(logDraft(s.ctx(), start('10>>0'), 'cash', s.raw))!
    expect([both(liquid(c.effect!)), both(inventory(c.effect!))]).toEqual([0, -1000])
  })
  it('a buy adds the cards at what they are worth, not what was paid', () => {
    const s = shop()
    const c = s.do(logDraft(s.ctx(), setRate(start('>45+30+12.50'), 75), 'cash', s.raw))!
    expect([both(liquid(c.effect!)), both(inventory(c.effect!))]).toEqual([-6600, 8750])
    expect(logEntries(s.raw)[0]).toMatchObject({ kind: 'buy', text: 'Bought cards worth $87.50' })
  })
  it('the trade in the brief: a listed card and a loose one out, three in, cash on top', () => {
    const s = shop()
    const d = setRate(type(pickCard(start(), s.pick('Gengar')), '+45>600+350+120'), 85)
    const c = s.do(logDraft(s.ctx(), d, 'cash', s.raw))!
    expect(c.effect).toEqual({ cash: { p1: 49900, p2: 0 }, bank: nobody(), listed: { p1: -124000, p2: 0 }, bulk: { p1: 107000 - 4500, p2: 0 } })
    expect(s.row('Gengar').qty).toBe(0)
    expect(logEntries(s.raw)[0]!.text).toBe('Traded Gengar 284/217 and $45 of cards for cards worth $1,070')
  })
  it('a named card coming in gets its own line on the stock list', () => {
    const s = shop()
    const d = nameCard(setRate(start('>600+350'), 80), 0, 'umbreon 215/203 nm')
    s.do(logDraft(s.ctx(), d, 'cash', s.raw))
    const r = s.row('Umbreon')
    expect(r).toMatchObject({ qty: 1, worth: 60000, owner: 'p1' })
    expect(r.item).toMatchObject({ cardNumber: '215/203', condition: 'NM' })
    // $760 was paid for $950 of cards, so this one cost its share.
    expect(s.raw.lots.at(-1)).toMatchObject({ qty: 1, unitCostCents: 48000, source: 'trade-in', saleId: sale(s).id })
    expect(sale(s).looseIn).toMatchObject({ valueCents: 35000, amounts: [35000] })
    expect(logEntries(s.raw)[0]!.text).toBe('Bought Umbreon 215/203 and cards worth $350')
  })
  it('an even swap has no payment at all', () => {
    const s = shop()
    s.do(logDraft(s.ctx(), start('80>100'), 'cash', s.raw))
    expect(sale(s).payments).toEqual([])
    expect(logEntries(s.raw)[0]!.method).toBeNull()
  })
  it('PayID and card takings go to the bank, not the till', () => {
    const s = shop()
    s.do(logDraft(s.ctx(), start('45'), 'payid', s.raw))
    s.do(logDraft(s.ctx(), start('20'), 'card', s.raw))
    s.do(logDraft(s.ctx(), type(asCost(start(), 'Table'), '30'), 'payid', s.raw))
    s.do(logDraft(s.ctx(), setRate(start('>100'), 80), 'payid', s.raw))
    expect(s.now.cash.p1).toBe(120500)
    expect(s.now.bank.p1).toBe(4500 + 2000 - 3000 - 8000)
    expect(liquid(s.now).p1).toBe(s.now.cash.p1 + s.now.bank.p1)
  })
  it('refuses to log an empty register or one with a question open', () => {
    const s = shop()
    expect(() => logDraft(s.ctx(), start(), 'cash', s.raw)).toThrow()
    expect(() => logDraft(s.ctx(), type(setPayer(start(), 'we'), '50'), 'cash', s.raw)).toThrow()
  })
})

describe('whose money it is', () => {
  it('selling the other person\'s card pays them, whoever holds the phone', () => {
    const s = shop()
    s.do(logDraft(s.ctx('p1'), pickCard(start(), s.pick('Lucario')), 'cash', s.raw))
    expect(s.now.cash).toEqual({ p1: 120500, p2: 87500 })
    expect(sale(s)).toMatchObject({ soldByProfileId: 'p1', payments: [{ receivedByProfileId: 'p2', amountCents: 3500 }] })
  })
  it('one sale of both people\'s cards is shared in proportion, to the cent', () => {
    const s = shop()
    const d = type(pickCard(pickCard(start(), s.pick('Gengar')), s.pick('Lucario')), '>>1300')
    expect(cashFor(d, 'p1')).toEqual({ p1: 126748, p2: 3252 })
    s.do(logDraft(s.ctx(), d, 'cash', s.raw))
    expect(logEntries(s.raw)[0]!.who).toBe('both')
  })
  it('trading away the other person\'s card for your own stock pays them for it', () => {
    const s = shop()
    // Ferrell's $35 Lucario plus $65 cash for $100 of cards that Freddie keeps.
    const d = setWhose(setRate(type(pickCard(start(), s.pick('Lucario')), '>100'), 100), 'p1')
    expect(sums(d).cash).toBe(-6500)
    expect(cashFor(d, 'p1')).toEqual({ p1: -10000, p2: 3500 })
  })
  it('a cost can be shared', () => {
    const s = shop()
    const d = type(asCost(start(), 'Table'), '125.01')
    s.do(logDraft(s.ctx(), setWhose(d, 'both'), 'card', s.raw))
    expect(s.now.bank).toEqual({ p1: -6251, p2: -6250 })
    expect(logEntries(s.raw)[0]).toMatchObject({ text: 'Table', who: 'both', method: 'card' })
  })
})

describe('counts', () => {
  it('correct the figure, leave a line in the log, and undo', () => {
    const s = shop()
    const c = s.do(count(s.ctx(), 'p1', 'cash', 121700, s.now.cash))
    expect(s.now.cash.p1).toBe(121700)
    expect(logEntries(s.raw)[0]).toMatchObject({ kind: 'count', text: "Counted Freddie's cash", effect: { cash: { p1: 1200 } } })
    s.undo(c)
    expect(s.now.cash.p1).toBe(120500)
  })
  it('touch only the pot that was counted', () => {
    for (const pot of ['cash', 'bank', 'bulk'] as const) {
      const s = shop()
      const before = s.now
      s.do(count(s.ctx(), 'p2', pot, 5000, before[pot]))
      expect(s.now).toEqual({ ...before, [pot]: { ...before[pot], p2: 5000 } })
      expect(logEntries(s.raw)[0]!.text).toBe(`Counted Ferrell's ${pot}`)
    }
  })
  it('one count can cover both, with the difference shared', () => {
    const s = shop()
    const before = s.now
    const c = s.do(count(s.ctx(), 'both', 'cash', both(before.cash) + 1201, before.cash))
    expect(s.now.cash).toEqual({ p1: before.cash.p1 + 601, p2: before.cash.p2 + 600 })
    expect(logEntries(s.raw)[0]).toMatchObject({ kind: 'count', text: 'Counted the cash', who: 'both' })
    s.undo(c)
    expect(s.now).toEqual(before)
    // One cent cannot be split, but both have still been counted.
    const one = count(s.ctx(), 'both', 'cash', 101, { p1: 100, p2: 0 })!.ops.filter((o) => o.collection === 'showExpenses')
    expect(one.map((o) => o.data.setCents)).toEqual([101, 0])
    expect(one.map((o) => Object.is(o.data.amountCents, -0))).toEqual([false, false])
  })
  it('writes nothing when the books already agree', () => {
    const s = shop()
    expect(count(s.ctx(), 'p1', 'cash', 120500, { p1: 120500, p2: 0 })).toBeNull()
  })
  it('already include what happened before them, however late it arrives', () => {
    const s = shop()
    // The other phone sold $50 for cash with no signal. It is in the tin but not yet in these books.
    const late = logDraft(s.ctx('p2'), start('50'), 'cash', s.raw)
    s.do(count(s.ctx(), 'p2', 'cash', 89000, s.now.cash))
    s.do(late)
    expect(s.now.cash.p2).toBe(89000)
    expect(s.now.bulk.p2).toBe(189000) // bulk was not counted since, so it still moves
    s.do(logDraft(s.ctx('p2'), start('10'), 'cash', s.raw))
    expect(s.now.cash.p2).toBe(90000)
  })
  it('two phones counting the same tin do not add up', () => {
    const s = shop()
    const seen = s.now.cash // neither phone has heard from the other
    s.do(count(s.ctx('p1'), 'p1', 'cash', 130000, seen))
    const second = s.do(count(s.ctx('p2'), 'p1', 'cash', 130000, seen))
    expect(s.now.cash.p1).toBe(130000)
    s.undo(second)
    expect(s.now.cash.p1).toBe(130000)
  })
  it('stand when a deal from before them is corrected or voided', () => {
    const s = shop()
    s.do(logDraft(s.ctx(), start('50'), 'cash', s.raw)) // really it was $60
    const wrong = sale(s).id
    s.do(count(s.ctx(), 'p1', 'cash', 126500, s.now.cash))
    s.do(logDraft(s.ctx(), type(revisit(reopen(s.raw, wrong, freshDraft().rates)!), '60'), 'cash', s.raw))
    expect(s.now.cash.p1).toBe(126500)
    expect(s.now.bulk.p1).toBe(125400 - 6000)
    s.do(voidEntry(s.ctx(), s.raw, sale(s).id))
    expect(s.now.cash.p1).toBe(126500)
    expect(s.now.bulk.p1).toBe(125400)
  })
})

describe('the stock list', () => {
  it('a card that is already in bulk moves across without changing the total', () => {
    const s = shop()
    const before = s.now
    const c = s.do(addCard(s.ctx(), { text: 'umbreon 215/203', owner: 'p1', worthCents: 60000, qty: 1, stickerCents: null }, true))
    expect(worth(s.now)).toEqual(worth(before))
    expect(s.now.listed.p1 - before.listed.p1).toBe(60000)
    expect(logEntries(s.raw)[0]).toMatchObject({ kind: 'listed', text: 'Listed Umbreon 215/203' })
    s.undo(c)
    expect(s.now).toEqual(before)
  })
  it('edits only what changed, and undoes it', () => {
    const s = shop()
    const before = s.now
    const c = s.do(editCard(s.ctx(), s.row('Lucario'), { text: 'Lucario SWSH291 LP', worthCents: 3000, qty: 6, owner: 'p1', stickerCents: 3500 }))!
    const op = c.ops.find((o) => o.collection === 'items')!
    expect(Object.keys(op.data).sort()).toEqual(['condition', 'marketPriceCents', 'marketPriceUpdatedAt', 'profileId', 'stickerOverrideCents', 'updatedAt', 'updatedBy'])
    expect(s.row('Lucario')).toMatchObject({ qty: 6, worth: 3000, owner: 'p1', sticker: 3500 })
    s.undo(c)
    expect(s.row('Lucario')).toMatchObject({ qty: 8, worth: 3200, owner: 'p2', sticker: 3500 })
    expect(s.now).toEqual(before)
    expect(editCard(s.ctx(), s.row('Lucario'), { text: 'Lucario SWSH291', worthCents: 3200, qty: 8, owner: 'p2', stickerCents: null })).toBeNull()
  })
  it('remove and restore', () => {
    const s = shop()
    const before = s.now
    const item = s.row('Gengar').item
    s.do(removeCard(s.ctx(), item))
    expect(s.now.listed.p1).toBe(before.listed.p1 - 124000)
    s.do(restoreCard(s.ctx(), s.raw.items.find((i) => i.id === item.id)!))
    expect(s.now).toEqual(before)
  })
  it('rejects nonsense', () => {
    const s = shop()
    const card = { text: 'X', owner: 'p1' as const, worthCents: 100, qty: 1, stickerCents: null }
    expect(() => addCard(s.ctx(), { ...card, text: '  ' }, false)).toThrow('name')
    expect(() => addCard(s.ctx(), { ...card, worthCents: -1 }, false)).toThrow('worth')
    expect(() => addCard(s.ctx(), { ...card, qty: 0 }, false)).toThrow('whole number')
    expect(() => editCard(s.ctx(), s.row('Gengar'), { qty: 1.5 })).toThrow('whole number')
  })
})

describe('importing', () => {
  const row = { key: '1', profileId: 'p2' as const, include: true, kind: 'single' as const, game: 'Pokémon', name: 'Mew', setName: '', cardNumber: '205/165', language: 'EN', variant: '', condition: '', gradingCompany: '', grade: '', qty: 2, marketCents: 4500, stickerOverrideCents: null, stickeredCents: 4950, costCents: null, notes: [], source: 'Row 1', blocking: [] }
  it('adds stock and the lump of bulk, and takes it all back out', () => {
    const s = new Shop()
    const c = s.do(importCards(s.ctx(), [row, { ...row, key: '2', kind: 'bulk', name: 'Bulk cards', qty: 1, marketCents: 194000 }, { ...row, key: '3', include: false }], 'sheet.csv'))
    expect(s.now.listed.p2).toBe(9000)
    expect(s.now.bulk.p2).toBe(194000)
    expect(stockRows(s.raw)).toHaveLength(1)
    s.undo(c)
    expect(worth(s.now)).toEqual(nobody())
  })
})

// ---------- anything anyone could press ----------

/** Small seeded random source, so a failure can be repeated. */
function dice(seed: number) {
  let a = seed
  const next = () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return { next, int: (n: number) => Math.floor(next() * n), of: <T,>(list: readonly T[]): T => list[Math.floor(next() * list.length)]! }
}

const KEYS: Key[] = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '.', '+', '+', 'back', 'next', 'next']

function mash(s: Shop, r: ReturnType<typeof dice>, presses: number): Draft {
  let d = freshDraft({ cash: r.of([100, 80, 75, 65]), trade: r.of([100, 90, 85]) })
  for (let i = 0; i < presses; i++) {
    const what = r.next()
    if (what < 0.78) d = press(d, r.of(KEYS))
    else if (what < 0.84) d = pickCard(d, s.pick(r.of(['Gengar', 'Lucario'])))
    else if (what < 0.87) d = setRate(d, r.of([100, 90, 80, 70]))
    else if (what < 0.9) d = focus(d, r.of(['out', 'in', 'cash'] as const))
    else if (what < 0.92) d = setPayer(d, r.of(['they', 'we'] as const))
    else if (what < 0.94) d = setWhose(d, r.of(['p1', 'p2', 'both'] as const))
    else if (what < 0.97) d = nameCard(d, r.int(3), r.of(['mew 205/165', 'psa 10 pikachu', '']))
    else if (what < 0.98) d = asCost(d, 'Parking')
    else d = revisit(d)
  }
  return d
}

/** The rules on Firebase today, as code: enough of them to fail fast here. The real ones run in rules-tests. */
function breaksLiveRules(op: WriteOp, existing: RawData): string | null {
  const d = op.data as Record<string, any>
  const whole = (n: unknown) => Number.isSafeInteger(n)
  const person = (p: unknown) => p === 'p1' || p === 'p2'
  const before = (existing as any)[op.collection]?.find((x: any) => x.id === op.id)
  const doc = op.merge ? { ...before, ...d } : d
  if (op.collection === 'sales') {
    if (!op.merge) return Array.isArray(d.lines) && d.lines.length > 0 && person(d.soldByProfileId) && d.voidedAt === null ? null : 'deal'
    return before && before.voidedAt === null && Object.keys(d).every((k) => ['voidedAt', 'voidedBy', 'updatedAt', 'updatedBy'].includes(k)) ? null : 'void'
  }
  if (op.collection === 'items') return person(doc.profileId) && whole(doc.marketPriceCents) && doc.marketPriceCents >= 0 ? null : 'item'
  if (op.collection === 'lots') return person(doc.profileId) && whole(doc.qty) && doc.qty > 0 && (doc.unitCostCents === null || (whole(doc.unitCostCents) && doc.unitCostCents >= 0)) ? null : 'lot'
  if (op.collection === 'adjustments') return whole(d.qtyDelta) && d.qtyDelta !== 0 ? null : 'adjustment'
  if (op.collection === 'auditLog') return !op.merge && person(d.actorProfileId) ? null : 'audit'
  return null
}

const minus = (a: Pots, b: Pots, k: keyof Pots) => ({ p1: a[k].p1 - b[k].p1, p2: a[k].p2 - b[k].p2 })

describe('whatever is pressed, the books stay right', () => {
  it('holds for 20,000 random deals', () => {
    const kinds = new Map<string, number>()
    for (let seed = 1; seed <= 20_000; seed++) {
      const r = dice(seed)
      const s = shop()
      // Plenty of stock, so selling more than there is does not cloud the sums.
      s.do(editCard(s.ctx(), s.row('Gengar'), { qty: 60 }))
      s.do(editCard(s.ctx(), s.row('Lucario'), { qty: 60 }))
      const phone = r.of(PEOPLE)
      const d = mash(s, r, 4 + r.int(26))
      const sum = sums(d)
      const at = `seed ${seed}`
      if (sum.kind === 'empty' || sum.missing) { expect(() => logDraft(s.ctx(phone), d, 'cash', s.raw), at).toThrow(); continue }
      kinds.set(sum.kind, (kinds.get(sum.kind) ?? 0) + 1)

      const before = s.now
      const c = logDraft(s.ctx(phone), d, r.of(['cash', 'payid', 'card'] as const), s.raw)
      for (const op of c.ops) expect(breaksLiveRules(op, s.raw), at).toBeNull()
      s.do(c)
      const after = s.now

      // The books moved by exactly what the log says, and by exactly what the register showed.
      for (const k of ['cash', 'bank', 'listed', 'bulk'] as const) expect(minus(after, before, k), at).toEqual(c.effect![k])
      expect(both(liquid(c.effect!)), at).toBe(sum.cash)
      expect(both(inventory(c.effect!)), at).toBe(sum.kind === 'cost' ? 0 : sum.in - sum.outWorth)

      // Undo puts everything back.
      s.undo(c)
      expect(s.now, at).toEqual(before)

      // Log it again, void it, change your mind.
      const method = r.of(['cash', 'payid', 'card'] as const)
      s.do(logDraft(s.ctx(phone), d, method, s.raw))
      const logged = s.now
      const v = voidEntry(s.ctx(), s.raw, logEntries(s.raw)[0]!.id)
      for (const op of v.ops) expect(breaksLiveRules(op, s.raw), at).toBeNull()
      s.do(v)
      expect(s.now, at).toEqual(before)
      s.undo(v)
      expect(s.now, at).toEqual(logged)

      // Opening it to fix shows the same deal, and logging it unchanged changes nothing.
      const line = logEntries(s.raw)[0]!
      const again = reopen(s.raw, line.id, d.rates)!
      expect(sums(again), at).toMatchObject({ kind: sum.kind, out: sum.out, outWorth: sum.outWorth, in: sum.in, cash: sum.cash })
      s.do(logDraft(s.ctx(phone), again, method, s.raw))
      expect(both(worth(s.now)), at).toBe(both(worth(after)))
      expect(logEntries(s.raw).find((e) => e.kind !== 'count'), at).toMatchObject({ at: line.at, text: line.text })
    }
    // Make sure the test actually saw plenty of each kind.
    for (const k of ['sale', 'buy', 'trade', 'cost']) expect(kinds.get(k) ?? 0, k).toBeGreaterThan(300)
  }, 120_000)

  it('each person is paid for their own cards and charged for the ones they keep', () => {
    for (let seed = 1; seed <= 5_000; seed++) {
      const r = dice(seed)
      const s = shop()
      const d = mash(s, r, 20)
      const sum = sums(d)
      if (sum.kind !== 'trade' || sum.missing) continue
      const phone = r.of(PEOPLE)
      const keeper = whoseDeal(d, phone)
      const cash = cashFor(d, phone)
      const other = keeper === 'p1' ? 'p2' : 'p1'
      const theirs = amounts(d, 'out').filter((a) => a.picked?.owner === other).reduce((n, a) => n + a.cents, 0)
      expect(cash[other], `seed ${seed}`).toBe(theirs)
      expect(cash.p1 + cash.p2, `seed ${seed}`).toBe(sum.cash)
    }
  })
})

describe('fixing', () => {
  it('a cost can be reopened, corrected and keeps its time', () => {
    const s = shop()
    s.do(logDraft(s.ctx(), type(asCost(start(), 'Parking'), '18'), 'cash', s.raw))
    const old = logEntries(s.raw)[0]!
    const d = type(reopen(s.raw, old.id, freshDraft().rates)!, '28')
    s.do(logDraft(s.ctx(), d, 'cash', s.raw))
    expect(s.now.cash.p1).toBe(120500 - 2800)
    expect(logEntries(s.raw)[0]).toMatchObject({ text: 'Parking', at: old.at })
  })
  it('a shared cost is one line, reopened and voided as one', () => {
    const s = shop()
    const before = s.now
    s.do(logDraft(s.ctx(), setWhose(type(asCost(start(), 'Table'), '180'), 'both'), 'cash', s.raw))
    const line = logEntries(s.raw)[0]!
    expect(line).toMatchObject({ text: 'Table', who: 'both', effect: { cash: { p1: -9000, p2: -9000 } } })
    s.do(logDraft(s.ctx(), type(reopen(s.raw, line.id, freshDraft().rates)!, '200'), 'cash', s.raw))
    expect(s.now.cash).toEqual({ p1: 120500 - 10000, p2: 84000 - 10000 })
    s.do(voidEntry(s.ctx(), s.raw, logEntries(s.raw)[0]!.id))
    expect(s.now).toEqual(before)
  })
  it('fixing a buy after its card was sold leaves it sold, and one repriced keeps its price', () => {
    const s = shop()
    s.do(logDraft(s.ctx(), nameCard(start('>600+350'), 0, 'Pikachu XY95'), 'cash', s.raw))
    const buy = sale(s)
    s.do(logDraft(s.ctx(), nameCard(start('>100'), 0, 'Mew 151/165'), 'cash', s.raw))
    s.do(logDraft(s.ctx(), type(pickCard(start(), s.pick('Pikachu')), '>>700'), 'cash', s.raw))
    s.do(editCard(s.ctx(), s.row('Mew'), { worthCents: 12000 }))
    const before = s.now
    // Only the money was wrong: we paid $500, not $665.
    const fixed = s.do(logDraft(s.ctx(), type(reopen(s.raw, buy.id, freshDraft().rates)!, '>>500'), 'cash', s.raw))
    expect(onHand(s.raw).get(s.row('Pikachu').item.id)).toBe(0)
    expect(s.now.listed).toEqual(before.listed)
    expect(s.now.bulk).toEqual(before.bulk)
    expect(s.now.cash.p1).toBe(before.cash.p1 + 16500)
    expect(stockRows(s.raw).filter((r) => r.item.name === 'Pikachu')).toHaveLength(1)
    s.undo(fixed)
    expect(s.now).toEqual(before)
  })
  it('a corrected spelling or value changes the same card', () => {
    const s = shop()
    s.do(logDraft(s.ctx(), nameCard(start('>600'), 0, 'Pikacu XY95'), 'cash', s.raw))
    const id = s.row('Pikacu').item.id
    const before = s.now
    const again = nameCard(type(reopen(s.raw, sale(s).id, freshDraft().rates)!, ''), 0, 'Pikachu XY95')
    again.in[0]!.cents = 65000
    const fixed = s.do(logDraft(s.ctx(), again, 'cash', s.raw))
    expect(s.row('Pikachu').item.id).toBe(id)
    expect(s.row('Pikachu').qty).toBe(1)
    expect(s.row('Pikachu').worth).toBe(65000)
    expect(s.now.listed.p1).toBe(before.listed.p1 + 5000)
    s.undo(fixed)
    expect(s.now).toEqual(before)
    expect(s.row('Pikacu').worth).toBe(60000)
  })
  it('a card taken off a buy while fixing it leaves the list', () => {
    const s = shop()
    s.do(logDraft(s.ctx(), nameCard(nameCard(start('>600+350'), 0, 'Pikachu XY95'), 1, 'Mew 151/165'), 'cash', s.raw))
    const d = reopen(s.raw, sale(s).id, freshDraft().rates)!
    s.do(logDraft(s.ctx(), { ...d, in: d.in.slice(1), agreed: null }, 'cash', s.raw))
    expect(stockRows(s.raw).map((r) => r.item.name)).not.toContain('Pikachu')
    expect(s.row('Mew').qty).toBe(1)
  })
  it('counts cannot be reopened, only voided', () => {
    const s = shop()
    expect(reopen(s.raw, logEntries(s.raw).find((e) => e.kind === 'count')!.id, freshDraft().rates)).toBeNull()
    expect(reopen(s.raw, 'nothing', freshDraft().rates)).toBeNull()
  })
  it('linking a card to a sale logged by value moves the loss to the list', () => {
    const s = shop()
    s.do(logDraft(s.ctx(), start('1364'), 'cash', s.raw))
    const d = pickCard(type(reopen(s.raw, sale(s).id, freshDraft().rates)!, '<<<<'), s.pick('Gengar'))
    s.do(logDraft(s.ctx(), d, 'cash', s.raw))
    expect(s.now.listed.p1).toBe(0)
    expect(s.now.bulk.p1).toBe(125400)
    expect(onHand(s.raw).get(s.row('Gengar').item.id)).toBe(0)
  })
  it('keeps what a card was worth on the day, even if it has been repriced since', () => {
    const s = shop()
    s.do(logDraft(s.ctx(), pickCard(start(), s.pick('Lucario')), 'cash', s.raw))
    s.do(editCard(s.ctx(), s.row('Lucario'), { worthCents: 9900 }))
    expect(sums(reopen(s.raw, sale(s).id, freshDraft().rates)!).outWorth).toBe(3200)
    expect(logEntries(s.raw)[0]!.effect.listed.p2).toBe(-3200)
  })
  it('refuses to log over one that is already gone, rather than counting the deal twice', () => {
    const s = shop()
    s.do(logDraft(s.ctx(), start('45'), 'cash', s.raw))
    const draft = type(revisit(reopen(s.raw, sale(s).id, freshDraft().rates)!), '50')
    // Just after opening the app, before anything has been read.
    expect(() => logDraft(s.ctx(), draft, 'cash', { items: [], sales: [], showExpenses: [] })).toThrow('already changed or voided')
    s.do(logDraft(s.ctx('p2'), draft, 'cash', s.raw)) // the other phone fixes it first
    const before = s.now
    expect(() => logDraft(s.ctx(), draft, 'cash', s.raw)).toThrow('already changed or voided')
    expect(s.now).toEqual(before)
    expect(logEntries(s.raw).filter((e) => e.kind === 'sale')).toHaveLength(1)
  })
})

describe('what a mistake costs', () => {
  it('voiding a sale brings back its card even if it was deleted since', () => {
    const s = shop()
    const start_ = s.now
    s.do(logDraft(s.ctx(), pickCard(start(), s.pick('Gengar')), 'cash', s.raw))
    const sold = s.now
    s.do(removeCard(s.ctx(), s.row('Gengar').item))
    const v = s.do(voidEntry(s.ctx(), s.raw, sale(s).id))
    expect(s.now).toEqual(start_)
    s.undo(v)
    expect(s.now).toEqual(sold)
    expect(stockRows(s.raw).map((r) => r.item.name)).not.toContain('Gengar')
  })
  it('a listed card goes back to bulk, and is never counted twice', () => {
    const s = shop()
    const before = s.now
    s.do(addCard(s.ctx(), { text: 'umbreon 215/203', owner: 'p1', worthCents: 60000, qty: 1, stickerCents: null }, true))
    const line = logEntries(s.raw)[0]!.id
    expect(() => voidEntry(s.ctx(), s.raw, line)).toThrow('back to bulk')
    const back = s.do(unlist(s.ctx(), s.raw, line))
    expect(s.now).toEqual(before)
    expect(logEntries(s.raw)[0]!.text).toBe('Umbreon 215/203 back to bulk')
    expect(() => unlist(s.ctx(), s.raw, line)).toThrow('sold or removed')
    s.undo(back)
    expect(s.row('Umbreon').qty).toBe(1)
    expect(worth(s.now)).toEqual(worth(before))
    expect(s.now.listed.p1).toBe(before.listed.p1 + 60000)
  })
  it('the way back to bulk closes once the card is sold, and works after bulk has been counted', () => {
    const s = shop()
    s.do(addCard(s.ctx(), { text: 'umbreon 215/203', owner: 'p1', worthCents: 60000, qty: 1, stickerCents: null }, true))
    const line = logEntries(s.raw)[0]!.id
    s.do(count(s.ctx(), 'p1', 'bulk', 50000, s.now.bulk))
    s.do(unlist(s.ctx(), s.raw, line))
    expect(s.now.bulk.p1).toBe(110000)

    s.do(addCard(s.ctx(), { text: 'mew 151/165', owner: 'p1', worthCents: 1000, qty: 1, stickerCents: null }, true))
    const second = logEntries(s.raw)[0]!.id
    s.do(logDraft(s.ctx(), pickCard(start(), s.pick('Mew')), 'cash', s.raw))
    expect(listing(s.raw, second)).toBeNull()
  })
  it('a card sold on both phones can still be set right', () => {
    const s = shop()
    const one = logDraft(s.ctx('p1'), pickCard(start(), s.pick('Gengar')), 'cash', s.raw)
    const two = logDraft(s.ctx('p2'), pickCard(start(), s.pick('Gengar')), 'cash', s.raw)
    s.do(one)
    s.do(two)
    expect(s.row('Gengar')).toMatchObject({ qty: 0, net: -1 })
    s.do(editCard(s.ctx(), s.row('Gengar'), { qty: 1 }))
    expect(s.row('Gengar').qty).toBe(1)
  })
  it('a name that reads as all detail still logs', () => {
    for (const name of ['promo', 'sealed', 'PSA 10', 'JP', 'NM']) {
      const s = shop()
      s.do(logDraft(s.ctx(), nameCard(start('>100'), 0, name), 'cash', s.raw))
      expect(s.row(name), name).toMatchObject({ qty: 1, worth: 10000 })
    }
  })
  it('says what was logged and whose money it was', () => {
    const s = shop()
    const c = logDraft(s.ctx('p1'), pickCard(start(), s.pick('Lucario')), 'cash', s.raw)
    expect(c.label).toMatch(/^Sold Lucario\. Ferrell cash \+\$35, listed .\$32$/)
  })
})

describe('effects of older deals', () => {
  it('fall back to what the card is worth now, and ignore trade credit as cash', () => {
    const e = dealEffect({
      lines: [{ itemId: 'a', ownerProfileId: 'p1', qty: 2, stickerPriceCents: 1100, unitPriceCents: 1100 }],
      payments: [{ method: 'trade', amountCents: 1500, receivedByProfileId: 'p1' }, { method: 'cash', amountCents: 700, receivedByProfileId: 'p1' }],
      tradeIns: [{ itemId: 'b', ownerProfileId: 'p1', qty: 3, creditCents: 500, lotId: 'l', createdItem: true }],
    }, () => 1000)
    expect(e).toEqual({ cash: { p1: 700, p2: 0 }, bank: nobody(), listed: { p1: 1500 - 2000, p2: 0 }, bulk: nobody() })
  })
})
