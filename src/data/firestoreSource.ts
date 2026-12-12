import { collection, doc, onSnapshot, writeBatch, type Firestore } from 'firebase/firestore'
import type { RawData } from './derive'
import { chunkOps } from './chunk'
import type { DataSource } from './source'

const BATCH_LIMIT = 400 // Firestore allows 500 writes per batch; leave headroom.

const NAMES = ['items', 'lots', 'sales', 'adjustments', 'showExpenses', 'profiles'] as const

export function firestoreSource(db: Firestore): DataSource {
  return {
    subscribe(onData, onError) {
      const data: RawData = { items: [], lots: [], sales: [], adjustments: [], showExpenses: [], profiles: [] }
      const pending: Record<string, boolean> = {}
      const ready: Record<string, boolean> = {}
      const emit = () => {
        if (!NAMES.every((n) => ready[n])) return
        onData({ ...data }, { pending: Object.values(pending).some(Boolean) })
      }
      const unsubs = NAMES.map((name) =>
        onSnapshot(
          collection(db, name),
          (snap) => {
            ;(data as unknown as Record<string, unknown[]>)[name] = snap.docs.map((d) => d.data())
            pending[name] = snap.metadata.hasPendingWrites
            ready[name] = true
            emit()
          },
          onError,
        ),
      )
      return () => unsubs.forEach((u) => u())
    },

    async commit(ops) {
      const batches: Promise<void>[] = []
      for (const group of chunkOps(ops, BATCH_LIMIT)) {
        const batch = writeBatch(db)
        for (const op of group) batch.set(doc(db, op.collection, op.id), op.data, { merge: op.merge })
        batches.push(batch.commit())
      }
      await Promise.all(batches)
    },
  }
}
