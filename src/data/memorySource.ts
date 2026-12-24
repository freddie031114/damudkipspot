import { NO_DATA, type RawData } from '../domain/records'
import type { Source } from './source'

type Doc = Record<string, unknown>

/** The same contract as Firestore, kept in memory: for the demo and for tests. */
export function memorySource(initial: Partial<RawData> = {}): Source & { read: () => RawData } {
  let data = { ...NO_DATA, ...initial } as unknown as Record<string, Doc[]>
  const listeners = new Set<() => void>()
  const read = () => data as unknown as RawData
  return {
    read,
    subscribe(onData) {
      const tell = () => onData(read())
      listeners.add(tell)
      tell()
      return () => void listeners.delete(tell)
    },
    async commit(ops) {
      for (const op of ops) {
        const list = data[op.collection]
        if (!list) continue
        const i = list.findIndex((x) => x.id === op.id)
        const doc = op.merge ? { ...list[i], ...op.data } : op.data
        data = { ...data, [op.collection]: i < 0 ? [...list, doc] : list.with(i, doc) }
      }
      listeners.forEach((tell) => tell())
    },
    settled: async () => {},
  }
}
