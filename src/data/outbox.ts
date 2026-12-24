/**
 * Changes made on this phone that the server has not confirmed yet.
 *
 * Firestore already keeps its own queue and sends it when the signal comes back. What it does not do
 * is remember a change the server refused, or tell anyone about one refused after the app was closed
 * and reopened. A deal must never disappear like that, so every change is written down here first and
 * crossed off once it is confirmed.
 */
import type { RawData, WriteOp } from '../domain/records'

export interface Waiting {
  id: string
  label: string
  at: number
  ops: WriteOp[]
  /** Why the server refused it. Unset while it is still on its way. */
  error?: string
}

type Shelf = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>
const PREFIX = 'damudkipspot.waiting.'

export function openOutbox(shelf: Shelf) {
  // One key each, so two tabs never overwrite each other's list.
  const put = (w: Waiting) => {
    try {
      shelf.setItem(PREFIX + w.id, JSON.stringify(w))
    } catch {
      /* Storage is full or off. Firestore still has its own queue. */
    }
  }
  const list = (): Waiting[] => {
    const out: Waiting[] = []
    for (let i = 0; i < shelf.length; i++) {
      const key = shelf.key(i)
      if (!key?.startsWith(PREFIX)) continue
      try {
        const w = JSON.parse(shelf.getItem(key) ?? '') as Waiting
        if (typeof w.id === 'string' && Array.isArray(w.ops)) out.push(w)
      } catch {
        /* Damaged entry: nothing useful can be done with it. */
      }
    }
    return out.sort((a, b) => a.at - b.at)
  }
  return {
    list,
    add: put,
    done: (id: string) => shelf.removeItem(PREFIX + id),
    refuse(id: string, error: string) {
      const w = list().find((x) => x.id === id)
      if (w) put({ ...w, error })
    },
  }
}
export type Outbox = ReturnType<typeof openOutbox>

/** Whether a change is in the data. Used for changes left over from before the app was last closed. */
export function isSaved(w: Waiting, raw: RawData): boolean {
  return w.ops.every((op) => {
    const docs = (raw as unknown as Record<string, { id: string; updatedAt?: number }[]>)[op.collection]
    if (!docs) return true // a collection the app never reads back
    const doc = docs.find((d) => d.id === op.id)
    return !!doc && (!op.merge || (doc.updatedAt ?? 0) >= Number(op.data.updatedAt ?? 0))
  })
}
