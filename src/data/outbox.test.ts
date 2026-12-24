import { describe, expect, it } from 'vitest'
import { NO_DATA, type RawData, type WriteOp } from '../domain/records'
import { isSaved, openOutbox, type Waiting } from './outbox'

function shelf(initial: Record<string, string> = {}, full = false) {
  const m = new Map(Object.entries(initial))
  return {
    get length() { return m.size },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { if (full) throw new Error('QuotaExceededError'); m.set(k, v) },
    removeItem: (k: string) => void m.delete(k),
  }
}
const op = (id: string, over: Partial<WriteOp> = {}): WriteOp => ({ collection: 'sales', id, data: { id, updatedAt: 5 }, merge: false, ...over })
const waiting = (id: string, at: number, ops = [op(id)]): Waiting => ({ id, label: 'Sold $45 of cards', at, ops })

describe('changes waiting to be confirmed', () => {
  it('are kept oldest first and crossed off one at a time, even from two tabs', () => {
    const s = shelf({ other: 'not ours' })
    const a = openOutbox(s)
    const b = openOutbox(s)
    a.add(waiting('2', 20))
    b.add(waiting('1', 10))
    expect(a.list().map((w) => w.id)).toEqual(['1', '2'])
    b.done('1')
    expect(a.list().map((w) => w.id)).toEqual(['2'])
    expect(s.getItem('other')).toBe('not ours')
  })
  it('a refused change stays, with the reason', () => {
    const o = openOutbox(shelf())
    o.add(waiting('1', 10))
    o.refuse('1', 'permission-denied')
    o.refuse('nothing', 'x')
    expect(o.list()).toEqual([{ ...waiting('1', 10), error: 'permission-denied' }])
  })
  it('copes with damaged entries and full storage', () => {
    expect(openOutbox(shelf({ 'damudkipspot.waiting.x': '{', 'damudkipspot.waiting.y': 'null', 'damudkipspot.waiting.z': '{}' })).list()).toEqual([])
    expect(() => openOutbox(shelf({}, true)).add(waiting('1', 1))).not.toThrow()
  })
})

describe('whether a change from before made it', () => {
  const raw = { ...NO_DATA, sales: [{ id: 'a', updatedAt: 9 }] } as unknown as RawData
  it('a new record has to be there', () => {
    expect(isSaved(waiting('w', 1, [op('a')]), raw)).toBe(true)
    expect(isSaved(waiting('w', 1, [op('a'), op('b')]), raw)).toBe(false)
  })
  it('an edit has to be at least as new', () => {
    expect(isSaved(waiting('w', 1, [op('a', { merge: true, data: { updatedAt: 9 } })]), raw)).toBe(true)
    expect(isSaved(waiting('w', 1, [op('a', { merge: true, data: { updatedAt: 10 } })]), raw)).toBe(false)
  })
  it('records the app never reads are not held against it', () => {
    expect(isSaved(waiting('w', 1, [op('a'), op('zzz', { collection: 'auditLog' })]), raw)).toBe(true)
  })
})
