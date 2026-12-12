import { describe, expect, it } from 'vitest'
import { inventoryByProfile, liquidByProfile } from './liquid'
import type { SalePayment } from './sale'

const pay = (method: SalePayment['method'], amountCents: number, by: 'p1' | 'p2'): SalePayment => ({ method, amountCents, receivedByProfileId: by })
const sale = (payments: SalePayment[], voidedAt: number | null = null) => ({ payments, voidedAt })
const cost = (amountCents: number, paidByProfileId: 'p1' | 'p2', deletedAt: number | null = null) => ({ amountCents, paidByProfileId, deletedAt })
const zero = { p1: 0, p2: 0 }

describe('liquidByProfile', () => {
  it('starts from the opening cash', () => {
    expect(liquidByProfile({ opening: { p1: 5000, p2: 2000 }, sales: [], costs: [] })).toEqual({ p1: 5000, p2: 2000 })
  })
  it('adds money taken in and subtracts money paid out, for whoever handled it', () => {
    const r = liquidByProfile({ opening: zero, costs: [], sales: [sale([pay('cash', 10000, 'p1')]), sale([pay('trade', 8000, 'p1'), pay('cash', -3000, 'p2')])] })
    expect(r).toEqual({ p1: 10000, p2: -3000 })
  })
  it('trade credit is not money, but card and PayID are', () => {
    const r = liquidByProfile({ opening: zero, costs: [], sales: [sale([pay('trade', 9000, 'p1'), pay('card', 500, 'p1'), pay('payid', 700, 'p1')])] })
    expect(r.p1).toBe(1200)
  })
  it('costs come out of whoever paid', () => {
    expect(liquidByProfile({ opening: { p1: 10000, p2: 0 }, sales: [], costs: [cost(12000, 'p1'), cost(500, 'p2')] })).toEqual({ p1: -2000, p2: -500 })
  })
  it('ignores voided deals and removed costs', () => {
    const r = liquidByProfile({ opening: zero, sales: [sale([pay('cash', 5000, 'p1')], 9)], costs: [cost(900, 'p1', 9)] })
    expect(r).toEqual(zero)
  })
})

describe('inventoryByProfile', () => {
  const rows = [
    { profileId: 'p1' as const, kind: 'single', marketValueCents: 10000 },
    { profileId: 'p1' as const, kind: 'bulk', marketValueCents: 175000 },
    { profileId: 'p2' as const, kind: 'graded', marketValueCents: 6000 },
  ]
  it('adds items and bulk cards per person', () => {
    expect(inventoryByProfile(rows, [])).toEqual({ p1: 185000, p2: 6000 })
  })
  it('takes cards that went out by total off the bulk figure, never below zero', () => {
    const s = [{ voidedAt: null, looseOut: { ownerProfileId: 'p1' as const, valueCents: 25000 } }, { voidedAt: 5, looseOut: { ownerProfileId: 'p1' as const, valueCents: 99999 } }]
    expect(inventoryByProfile(rows, s).p1).toBe(10000 + 150000)
    expect(inventoryByProfile(rows, [{ voidedAt: null, looseOut: { ownerProfileId: 'p2' as const, valueCents: 500 } }]).p2).toBe(6000)
  })
})
