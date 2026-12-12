import type { RawData } from './derive'
import type { DataSource } from './source'
import type { AuditEntry, WriteOp } from './types'

/** In-memory data source: same contract as Firestore, used for demos and UI tests. */
export function memorySource(initial?: Partial<RawData>): DataSource & { data: RawData; audit: AuditEntry[] } {
  const data: RawData = { items: [], lots: [], sales: [], adjustments: [], showExpenses: [], profiles: [], ...initial }
  const audit: AuditEntry[] = []
  const listeners = new Set<(d: RawData) => void>()
  const lists: Record<string, Record<string, unknown>[]> = {
    ...(data as unknown as Record<string, Record<string, unknown>[]>),
    auditLog: audit as unknown as Record<string, unknown>[],
  }
  return {
    data,
    audit,
    subscribe(onData) {
      // Fresh arrays on every change, like Firestore's snapshots, so anything memoised on them updates.
      const push = (d: RawData) => onData({ items: [...d.items], lots: [...d.lots], sales: [...d.sales], adjustments: [...d.adjustments], showExpenses: [...d.showExpenses], profiles: [...d.profiles] }, { pending: false })
      listeners.add(push)
      push(data)
      return () => listeners.delete(push)
    },
    async commit(ops: WriteOp[]) {
      for (const op of ops) {
        const list = lists[op.collection]
        if (!list) continue
        const i = list.findIndex((x) => x.id === op.id)
        if (i >= 0) list[i] = op.merge ? { ...list[i], ...op.data } : op.data
        else list.push(op.data)
      }
      listeners.forEach((l) => l(data))
    },
  }
}
