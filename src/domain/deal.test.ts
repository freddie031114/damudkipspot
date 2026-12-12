import { describe, expect, it } from 'vitest'
import { cashLabel, quickDealToDraft, quickNumbers, solveQuick, summarizeDeal, type QuickDealInput } from './deal'
import { saleTotals, validateSale } from './sale'

describe('solveQuick (cards out = cards in + cash)', () => {
  const t = (o: number, i: number, c: number) => ({ outCents: o, inCents: i, cashCents: c })
  it('works out the cash from the two card values', () => {
    expect(solveQuick({ out: 10000, in: 8000 }, ['out', 'in'])).toMatchObject({ ...t(10000, 8000, 2000), calculated: 'cash' })
    expect(solveQuick({ out: 5000, in: 8000 }, ['out', 'in'])).toMatchObject(t(5000, 8000, -3000))
  })
  it('works out what came in from what went out and the cash', () => {
    expect(solveQuick({ out: 10000, cash: 2000 }, ['out', 'cash'])).toMatchObject({ ...t(10000, 8000, 2000), calculated: 'in' })
    expect(solveQuick({ out: 5000, cash: -3000 }, ['out', 'cash'])).toMatchObject(t(5000, 8000, -3000))
  })
  it('works out what went out from what came in and the cash', () => {
    expect(solveQuick({ in: 8000, cash: 2000 }, ['in', 'cash'])).toMatchObject({ ...t(10000, 8000, 2000), calculated: 'out' })
  })
  it('only the last two typed boxes count, so typing a third recalculates the oldest', () => {
    // out typed first, then cash, then in: out becomes the calculated one
    expect(solveQuick({ out: 99999, in: 8000, cash: 2000 }, ['out', 'cash', 'in'])).toMatchObject({ ...t(10000, 8000, 2000), calculated: 'out' })
  })
  it('one box alone gives a sale (out), a buy (in) or either (cash)', () => {
    expect(solveQuick({ out: 7000 }, ['out'])).toMatchObject(t(7000, 0, 7000))
    expect(solveQuick({ in: 4000 }, ['in'])).toMatchObject(t(0, 4000, -4000))
    expect(solveQuick({ cash: 3000 }, ['cash'])).toMatchObject(t(3000, 0, 3000))
    expect(solveQuick({ cash: -3000 }, ['cash'])).toMatchObject(t(0, 3000, -3000))
    expect(solveQuick({}, [])).toMatchObject(t(0, 0, 0))
  })
  it('never goes negative: cash above the value out, or a buy typed as in + cash', () => {
    expect(solveQuick({ out: 5000, cash: 8000 }, ['out', 'cash']).inCents).toBe(0)
    expect(solveQuick({ in: 4000, cash: -9000 }, ['in', 'cash']).outCents).toBe(0)
  })
})

describe('quickDealToDraft', () => {
  const base: Omit<QuickDealInput, 'totals'> = { by: 'p1', picks: [], method: 'cash', stockOf: 'p1', lot: { label: '', count: 1 } }
  const q = (o: number, i: number, c: number, extra: Partial<QuickDealInput> = {}) => quickDealToDraft({ ...base, totals: { outCents: o, inCents: i, cashCents: c }, ...extra })

  it('a sale by value: cash in, cards out carried against bulk, no lot made', () => {
    const d = q(10000, 0, 8000)
    expect(validateSale(d)).toEqual([])
    expect(d.looseOut).toEqual({ ownerProfileId: 'p1', valueCents: 10000 })
    expect(d.lines).toEqual([])
    expect(d.tradeIns).toBeUndefined()
    expect(saleTotals(d).totalCents).toBe(8000)
    expect(d.payments).toEqual([{ method: 'cash', amountCents: 8000, receivedByProfileId: 'p1' }])
  })

  it('a trade by value: one lot comes in at its value, the cash makes up the rest', () => {
    const d = q(10000, 8000, 2000, { lot: { label: "Dan's binder", count: 40 } })
    expect(validateSale(d)).toEqual([])
    expect(d.looseOut!.valueCents).toBe(10000)
    expect(saleTotals(d).totalCents).toBe(10000)
    expect(d.payments.map((p) => [p.method, p.amountCents])).toEqual([['trade', 8000], ['cash', 2000]])
    expect(d.tradeIns).toHaveLength(1)
    expect(d.tradeIns![0]).toMatchObject({ itemId: null, qty: 40, totalCreditCents: 8000 })
    expect(d.tradeIns![0]!.item).toMatchObject({ name: "Dan's binder", marketPriceCents: 200 })
  })

  it('a trade where we add cash', () => {
    const d = q(5000, 8000, -3000)
    expect(validateSale(d)).toEqual([])
    expect(d.payments.map((p) => [p.method, p.amountCents])).toEqual([['trade', 8000], ['cash', -3000]])
    expect(d.tradeIns![0]!.item!.name).toBe('Trade lot')
  })

  it('a straight swap with no cash', () => {
    const d = q(6000, 6000, 0)
    expect(validateSale(d)).toEqual([])
    expect(d.payments.map((p) => [p.method, p.amountCents])).toEqual([['trade', 6000]])
  })

  it('a buy costs what was paid, even when the cards are worth more', () => {
    const d = q(0, 10000, -4000)
    expect(validateSale(d)).toEqual([])
    expect(d.lines).toEqual([])
    expect(d.looseOut).toBeUndefined()
    expect(saleTotals(d).totalCents).toBe(0)
    expect(d.tradeIns![0]).toMatchObject({ totalCreditCents: 4000 })
    expect(d.tradeIns![0]!.item!.marketPriceCents).toBe(10000)
  })

  it('picked cards go out as lines, weighted by sticker, and the deal still adds up', () => {
    const d = q(10000, 3000, 7000, { picks: [{ itemId: 'A', ownerProfileId: 'p2', qty: 1, stickerPriceCents: 6000 }, { itemId: 'B', ownerProfileId: 'p2', qty: 1, stickerPriceCents: 4000 }] })
    expect(validateSale(d)).toEqual([])
    expect(d.looseOut).toBeUndefined()
    expect(saleTotals(d).totalCents).toBe(10000)
    expect(d.tradeIns![0]!.ownerProfileId).toBe('p2')
  })

  it('the cash can exceed the value given (sold above value)', () => {
    const d = q(5000, 0, 8000)
    expect(validateSale(d)).toEqual([])
    expect(saleTotals(d).totalCents).toBe(8000)
  })

  it('refuses nonsense', () => {
    expect(() => q(0, 0, 0)).toThrow('Enter what went out')
    expect(() => q(0, 0, 5000)).toThrow('nothing went out')
    expect(() => q(5000, 0, -2000)).toThrow('Check the value of the cards that came in')
    expect(() => q(0, 5000, -5000, { lot: { label: '', count: 0 } })).toThrow('How many cards')
  })

  it('quickNumbers: revenue is what came back, cost of a buy is the cash paid', () => {
    expect(quickNumbers({ outCents: 10000, inCents: 8000, cashCents: 2000 }, false)).toMatchObject({ revenueCents: 10000, tradeValueCents: 8000 })
    expect(quickNumbers({ outCents: 0, inCents: 9000, cashCents: -4000 }, false)).toMatchObject({ revenueCents: 0, tradeValueCents: 4000 })
  })
})

describe('summarizeDeal', () => {
  const q = (o: number, i: number, c: number) => quickDealToDraft({ by: 'p1', picks: [], method: 'cash', stockOf: 'p1', lot: { label: '', count: 1 }, totals: { outCents: o, inCents: i, cashCents: c } })
  const saved = (d: ReturnType<typeof q>) => ({ lines: d.lines, payments: d.payments, looseOut: d.looseOut, tradeIns: (d.tradeIns ?? []).map((t) => ({ itemId: 'n', ownerProfileId: t.ownerProfileId, qty: t.qty, creditCents: t.creditCents, lotId: 'l', createdItem: true })) })
  it('tells a sale, a trade and a buy apart, with the cash and the value of cards in', () => {
    expect(summarizeDeal(saved(q(10000, 0, 12000)))).toEqual({ kind: 'sale', cashCents: 12000, tradeValueCents: 0 })
    expect(summarizeDeal(saved(q(10000, 8000, 2000)))).toEqual({ kind: 'trade', cashCents: 2000, tradeValueCents: 8000 })
    expect(summarizeDeal(saved(q(0, 5000, -3000)))).toEqual({ kind: 'buy', cashCents: -3000, tradeValueCents: 3000 })
  })
})

describe('cashLabel', () => {
  const fmt = (c: number) => `$${(c / 100).toFixed(2)}`
  it('shows the direction of the money', () => {
    expect(cashLabel(2000, fmt)).toBe('+$20.00')
    expect(cashLabel(-3000, fmt)).toBe('−$30.00')
    expect(cashLabel(0, fmt)).toBe('No cash')
  })
})
