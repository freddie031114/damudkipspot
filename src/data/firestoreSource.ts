import { collection, doc, onSnapshot, waitForPendingWrites, writeBatch, type Firestore } from 'firebase/firestore'
import { NO_DATA, type RawData } from '../domain/records'
import { chunkOps } from './chunk'
import type { Source } from './source'

const BATCH_LIMIT = 400 // Firestore allows 500 writes in one batch.
const NAMES = Object.keys(NO_DATA) as (keyof RawData)[]

export function firestoreSource(db: Firestore): Source {
  return {
    subscribe(onData, onError) {
      const data: Partial<RawData> = {}
      const stops = NAMES.map((name) => onSnapshot(collection(db, name), (snap) => {
        Object.assign(data, { [name]: snap.docs.map((d) => d.data()) })
        // Nothing is shown until every collection has answered, so totals are never half right.
        if (NAMES.every((n) => data[n])) onData({ ...data } as RawData)
      }, onError))
      return () => stops.forEach((stop) => stop())
    },
    async commit(ops) {
      await Promise.all(chunkOps(ops, BATCH_LIMIT).map((group) => {
        const batch = writeBatch(db)
        for (const op of group) batch.set(doc(db, op.collection, op.id), op.data, { merge: op.merge })
        return batch.commit()
      }))
    },
    settled: () => waitForPendingWrites(db),
  }
}
