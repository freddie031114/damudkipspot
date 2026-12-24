import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { balances, logEntries, stockRows, type Entry, type Pots, type StockRow } from '../domain/books'
import type { Person } from '../domain/person'
import { NO_DATA, type RawData, type WriteOp } from '../domain/records'
import { isSaved, openOutbox, type Waiting } from './outbox'
import type { Source } from './source'
import type { Change, Ctx } from './writes'

/** How long a change may take before the screen says it is still waiting. */
const PATIENCE = 4_000
const UNDO_FOR = 10_000

export interface Sync {
  offline: boolean
  /** Changes on their way that are taking longer than they should. */
  waiting: number
  /** Changes the server would not take. */
  refused: Waiting[]
  retry: (w: Waiting) => void
  discard: (w: Waiting) => void
}

interface Store {
  /** False until the records have been read for the first time. */
  ready: boolean
  /** Why they could not be read. */
  trouble: string | null
  raw: RawData
  stock: StockRow[]
  balances: Pots
  log: Entry[]
  me: Person
  /** Makes a change and saves it. Returns null when there was nothing to change. Throws, in plain words, when it makes no sense. */
  save: (make: (ctx: Ctx) => Change | null) => Change | null
  /** The last change, while it is fresh enough to offer undoing it. */
  last: Change | null
  /** Undoes the given change, or the latest one. */
  undo: (change?: Change) => void
  sync: Sync
}

const StoreContext = createContext<Store | null>(null)

/** `source` is null while Firebase is still loading. The register works straight away and anything logged is sent once it is there. */
export function StoreProvider({ source, me, children }: { source: Source | null; me: Person; children: ReactNode }) {
  const [raw, setRaw] = useState<RawData | null>(null)
  const [trouble, setTrouble] = useState<string | null>(null)
  const [last, setLast] = useState<Change | null>(null)
  const outbox = useMemo(() => openOutbox(localStorage), [])
  const [waiting, setWaiting] = useState<Waiting[]>(() => outbox.list())
  const undoable = useRef<Change[]>([])
  const unsent = useRef<Waiting[]>([])
  const latest = useRef(raw)
  latest.current = raw

  // ---------- reading ----------
  useEffect(() => source?.subscribe(
    (d) => { setRaw(d); setTrouble(null) },
    (e) => setTrouble(e.code === 'permission-denied' ? 'not-allowed' : e.message),
  ), [source])

  // ---------- writing ----------
  const send = useCallback((w: Waiting) => {
    if (!source) { unsent.current.push(w); return }
    source.commit(w.ops).then(() => outbox.done(w.id), (e: Error & { code?: string }) => outbox.refuse(w.id, e.code ?? e.message)).finally(() => setWaiting(outbox.list()))
  }, [source, outbox])

  const write = useCallback((label: string, ops: WriteOp[]) => {
    if (ops.length === 0) return
    const w: Waiting = { id: crypto.randomUUID(), label, at: Date.now(), ops }
    outbox.add(w)
    setWaiting(outbox.list())
    send(w)
  }, [outbox, send])

  // Whatever was left over when the app was last closed: cross it off if it made it, send it again if not.
  const ready = raw !== null
  useEffect(() => {
    if (!source || !ready) return
    let gone = false
    for (const w of unsent.current.splice(0)) send(w)
    const old = outbox.list().filter((w) => !w.error && w.at < performance.timeOrigin)
    if (old.length > 0) void source.settled().then(async () => {
      await new Promise((r) => setTimeout(r, 1_000)) // let the answer reach the records
      if (gone || !latest.current) return
      for (const w of old) if (isSaved(w, latest.current)) outbox.done(w.id); else send(w)
      setWaiting(outbox.list())
    })
    return () => { gone = true }
  }, [source, ready, send, outbox])

  const ctx = useCallback((): Ctx => ({ actor: me, now: Date.now(), newId: () => crypto.randomUUID() }), [me])

  const save = useCallback((make: (ctx: Ctx) => Change | null) => {
    const change = make(ctx())
    if (!change) return null
    write(change.label, change.ops)
    undoable.current = [...undoable.current.slice(-49), change]
    setLast(change)
    return change
  }, [ctx, write])

  const undo = useCallback((change = undoable.current.at(-1)) => {
    if (!change || !undoable.current.includes(change)) return
    undoable.current = undoable.current.filter((c) => c !== change)
    setLast(null)
    write(`Undo: ${change.label}`, change.undo?.(ctx()) ?? [])
  }, [ctx, write])

  useEffect(() => {
    if (!last) return
    const t = setTimeout(() => setLast(null), UNDO_FOR)
    return () => clearTimeout(t)
  }, [last])

  // ---------- signal ----------
  const [offline, setOffline] = useState(() => !navigator.onLine)
  useEffect(() => {
    const look = () => setOffline(!navigator.onLine)
    const tabs = () => setWaiting(outbox.list())
    window.addEventListener('online', look)
    window.addEventListener('offline', look)
    window.addEventListener('storage', tabs)
    return () => { window.removeEventListener('online', look); window.removeEventListener('offline', look); window.removeEventListener('storage', tabs) }
  }, [outbox])

  const going = useMemo(() => waiting.filter((w) => !w.error), [waiting])
  const [clock, tick] = useState(() => Date.now())
  const oldest = going[0]?.at
  useEffect(() => {
    if (oldest === undefined) return
    const t = setTimeout(() => tick(Date.now()), Math.max(0, oldest + PATIENCE - Date.now()) + 50)
    return () => clearTimeout(t)
  }, [oldest])

  const sync: Sync = {
    offline,
    waiting: offline || (oldest !== undefined && clock - oldest >= PATIENCE) ? going.length : 0,
    refused: useMemo(() => waiting.filter((w) => w.error), [waiting]),
    retry: (w) => { outbox.add({ id: w.id, label: w.label, at: w.at, ops: w.ops }); setWaiting(outbox.list()); send(w) },
    discard: (w) => { outbox.done(w.id); setWaiting(outbox.list()) },
  }

  const data = raw ?? NO_DATA
  const stock = useMemo(() => stockRows(data), [data])
  const totals = useMemo(() => balances(data, stock), [data, stock])
  const log = useMemo(() => logEntries(data), [data])

  return <StoreContext.Provider value={{ ready, trouble, raw: data, stock, balances: totals, log, me, save, last, undo, sync }}>{children}</StoreContext.Provider>
}

export function useStore(): Store {
  const v = useContext(StoreContext)
  if (!v) throw new Error('useStore outside StoreProvider')
  return v
}
