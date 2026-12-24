import { describe, expect, it } from 'vitest'
import { balances, byDay, inventory, liquid, logEntries, stockRows } from './books'
import { NO_DATA, type RawData } from './records'

const base = { createdAt: 1, updatedAt: 1, createdBy: 'p1', updatedBy: 'p1' }
const item = (id: string, profileId: 'p1' | 'p2', marketPriceCents: number, extra: object = {}) => ({
  ...base, id, profileId, marketPriceCents, kind: 'single', name: id, cardNumber: '', setName: '', variant: '', language: 'EN', condition: '',
  gradingCompany: '', grade: '', game: 'Pokémon', marketPriceUpdatedAt: 1, stickerOverrideCents: null, stickeredPriceCents: null, notes: '',
  importBatchId: null, deletedAt: null, ...extra,
})
const lot = (itemId: string, qty: number, extra: object = {}) => ({
  ...base, id: `l-${itemId}`, itemId, profileId: 'p1', qty, unitCostCents: null, acquiredAt: 1, source: 'opening', note: '', importBatchId: null, deletedAt: null, ...extra,
})
const line = (itemId: string, ownerProfileId: 'p1' | 'p2', qty: number, price: number) => ({ itemId, ownerProfileId, qty, stickerPriceCents: price, unitPriceCents: price })
const sale = (id: string, soldAt: number, extra: object) => ({
  ...base, id, soldByProfileId: 'p1', soldAt, lines: [], payments: [], voidedAt: null, voidedBy: null, ...extra,
})

/** Books as the version before this one saved them: no kinds, no methods on costs, no worth on lines. */
const old = {
  ...NO_DATA,
  profiles: [{ id: 'p1', settings: { openingCashCents: 50000 } }, { id: 'p2', settings: { openingCashCents: 20000 } }],
  items: [
    item('gengar', 'p1', 124000), item('lucario', 'p2', 3200), item('bulk1', 'p1', 125400, { kind: 'bulk' }), item('bulk2', 'p2', 175000, { kind: 'bulk' }),
    item('gone', 'p1', 9999, { deletedAt: 5 }), item('lot', 'p1', 5000),
  ],
  lots: [lot('gengar', 1), lot('lucario', 8), lot('bulk1', 1), lot('bulk2', 1), lot('gone', 2), lot('lot', 1, { source: 'trade-in', saleId: 's2' })],
  adjustments: [{ ...base, id: 'a1', itemId: 'lucario', profileId: 'p2', qtyDelta: -1, reason: 'damaged', note: '' }],
  sales: [
    sale('s1', 10, { lines: [line('gengar', 'p1', 1, 130000)], payments: [{ method: 'cash', amountCents: 130000, receivedByProfileId: 'p1' }] }),
    sale('s2', 20, {
      lines: [line('lucario', 'p2', 2, 3500)],
      tradeIns: [{ itemId: 'lot', ownerProfileId: 'p1', qty: 1, creditCents: 5000, lotId: 'l-lot', createdItem: true }],
      payments: [{ method: 'trade', amountCents: 5000, receivedByProfileId: 'p1' }, { method: 'cash', amountCents: 2000, receivedByProfileId: 'p1' }],
    }),
    sale('s3', 30, { soldByProfileId: 'p2', looseOut: { ownerProfileId: 'p2', valueCents: 4500 }, payments: [{ method: 'payid', amountCents: 4500, receivedByProfileId: 'p2' }] }),
    sale('s4', 40, { voidedAt: 5, voidedBy: 'p1', lines: [line('lucario', 'p2', 1, 3500)], payments: [{ method: 'cash', amountCents: 3500, receivedByProfileId: 'p2' }] }),
  ],
  showExpenses: [
    { ...base, id: 'e1', createdAt: 50, description: 'Table', amountCents: 8000, paidByProfileId: 'p1', deletedAt: null },
    { ...base, id: 'e2', createdAt: 60, description: 'Undone', amountCents: 1000, paidByProfileId: 'p1', deletedAt: 5 },
  ],
} as unknown as RawData

describe('books from before this version', () => {
  it('give the same liquid and inventory the old screens showed', () => {
    const b = balances(old)
    expect(liquid(b)).toEqual({ p1: 174000, p2: 24500 })
    expect(inventory(b)).toEqual({ p1: 130400, p2: 186500 })
    expect(b.cash).toEqual({ p1: 174000, p2: 20000 })
    expect(b.bank).toEqual({ p1: 0, p2: 4500 })
    expect(b.listed).toEqual({ p1: 5000, p2: 16000 })
    expect(b.bulk).toEqual({ p1: 125400, p2: 170500 })
  })

  it('leave deleted cards and bulk lumps off the stock list', () => {
    expect(stockRows(old).map((r) => [r.item.id, r.qty]).sort()).toEqual([['gengar', 0], ['lot', 1], ['lucario', 5]])
  })

  it('read as a log, newest first, without the voided or removed', () => {
    const log = logEntries(old)
    expect(log.map((e) => e.id)).toEqual(['e1', 's3', 's2', 's1'])
    expect(log.map((e) => e.text)).toEqual(['Table', 'Sold $45 of cards', 'Traded 2 lucario for lot', 'Sold gengar'])
    expect(log.map((e) => e.who)).toEqual(['p1', 'p2', 'both', 'p1'])
  })

  it('total a day from what was done, not from counts', () => {
    const [day] = byDay(logEntries(old))
    expect(day!.entries).toHaveLength(4)
    expect(day!.liquid).toBe(130000 + 2000 + 4500 - 8000)
  })
})
