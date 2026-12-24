import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { memorySource } from '../data/memorySource'
import { importCards, type Ctx } from '../data/writes'
import { balances, inventory, onHand, stockRows } from '../domain/books'
import { parseTable } from './csv'
import { parseSheetGrid } from './sheet'

const rows = parseSheetGrid(parseTable(readFileSync(new URL('./sheet.fixture.csv', import.meta.url), 'utf8'))).rows
let n = 0
const ctx = (now = 1000): Ctx => ({ actor: 'p1', now, newId: () => `id${++n}` })
const load = async (list = rows) => {
  const src = memorySource()
  const change = importCards(ctx(), list, 'sheet.csv')
  await src.commit(change.ops)
  return { src, change }
}

describe('importing the real sheet', () => {
  it('lists every card with an opening lot of unknown cost, and the market totals match the sheet', async () => {
    const { src, change } = await load()
    const raw = src.read()
    const listed = stockRows(raw)
    expect(listed).toHaveLength(47 + 52 + 15) // the two bulk figures are not cards
    expect(change.label).toBe(`Imported ${47 + 52 + 15 + 2}`)
    const value = balances(raw)
    expect(inventory(value)).toEqual({ p1: 357000 + 125400, p2: 696100 + 175000 + 1571000 })
    expect(value.bulk).toEqual({ p1: 125400, p2: 175000 })
    expect(raw.lots.every((l) => l.unitCostCents === null && l.source === 'opening')).toBe(true)
    expect(listed.find((r) => r.item.name === 'Lucario')!.qty).toBe(8)
  })

  it('skips rows the user unticked or that have blocking problems', async () => {
    const edited = rows.map((r, i) => (i === 0 ? { ...r, include: false } : i === 1 ? { ...r, blocking: ['bad'] } : r))
    const { src } = await load(edited)
    expect(src.read().items).toHaveLength(rows.length - 2)
  })

  it('refuses an empty import', () => {
    expect(() => importCards(ctx(), rows.map((r) => ({ ...r, include: false })), 'x.csv')).toThrow('Nothing to import')
  })

  it('undo removes the whole import, and the batch is marked undone', async () => {
    const { src, change } = await load()
    await src.commit(change.undo!(ctx(5000)))
    expect(stockRows(src.read())).toHaveLength(0)
    expect([...onHand(src.read()).values()].filter(Boolean)).toHaveLength(0)
    expect(inventory(balances(src.read()))).toEqual({ p1: 0, p2: 0 })
  })

  it('keeps every item with its lot in the same atom (never split across batches)', () => {
    const change = importCards(ctx(), rows, 'sheet.csv')
    const byAtom = new Map<string, string[]>()
    for (const o of change.ops) if (o.atom) byAtom.set(o.atom, [...(byAtom.get(o.atom) ?? []), o.collection])
    expect(byAtom.size).toBe(rows.length)
    for (const cols of byAtom.values()) expect(cols).toEqual(expect.arrayContaining(['items', 'lots']))
  })
})
