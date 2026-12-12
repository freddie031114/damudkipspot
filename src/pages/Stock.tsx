import { useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { createItem, updateItem } from '../data/changes'
import { bulkValueCents, looseOutByProfile, matchesSearch, type InventoryRow } from '../data/derive'
import { useChangeCtx, useStore } from '../data/store'
import type { ProfileId } from '../data/types'
import { slabLabel } from '../domain/grade'
import { formatAud, parseMoney } from '../domain/money'
import { DEFAULT_NAMES } from '../lib/profile'
import { btnCls, ghostBtn } from '../ui/common'
import { Icon } from '../ui/icons'
import { useUi } from '../ui/UiContext'

type Who = ProfileId | 'all'
const ROW = 64

/** Cards with no list entry, held as one lump value per person. Tap the figure to change it. */
function BulkRow({ who }: { who: Who }) {
  const { rows, raw, apply, notify } = useStore()
  const ctx = useChangeCtx()
  const [editing, setEditing] = useState(false)
  const [v, setV] = useState('')
  const loose = looseOutByProfile(raw.sales)
  const taken = who === 'all' ? loose.p1 + loose.p2 : loose[who]
  const cents = bulkValueCents(rows, loose, who)
  const first = rows.find((r) => r.item.kind === 'bulk' && (who === 'all' || r.item.profileId === who))

  function save() {
    setEditing(false)
    if (who === 'all') return
    const c = v.trim() === '' ? null : parseMoney(v)
    if (c === null || c < 0) return notify('Enter a valid amount', true)
    if (c === cents) return
    // What is recorded is what you typed plus what has gone out by total, so the figure shown is exactly what was typed.
    const recorded = c + taken
    try {
      if (first && first.qty > 0) apply(updateItem(ctx(), first.item, { marketPriceCents: Math.round(recorded / first.qty) }))
      else apply(createItem(ctx(), { profileId: who, name: 'Bulk cards', kind: 'bulk', marketPriceCents: recorded }, { qty: 1, unitCostCents: null, source: 'opening' }))
    } catch (e) {
      notify((e as Error).message, true)
    }
  }

  return (
    <div className="flex items-center justify-between gap-3 border-b border-line px-3 py-2.5" aria-label="Bulk cards">
      <div><p className="font-medium">Bulk cards</p><p className="text-xs opacity-60">Loose cards, counted as one lump value</p></div>
      {editing ? (
        <input autoFocus aria-label="Bulk cards value" inputMode="decimal" className="h-10 w-36 rounded-lg border border-brand bg-transparent px-2 text-right text-lg font-semibold !outline-none" value={v}
          onChange={(e) => setV(e.target.value)} onFocus={(e) => e.currentTarget.select()} onBlur={save}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save() } else if (e.key === 'Escape') { e.stopPropagation(); setEditing(false) } }} />
      ) : (
        <button className="min-h-10 text-lg font-semibold hover:underline disabled:no-underline" disabled={who === 'all'} title={who === 'all' ? 'Pick Freddie or Ferrell to change it' : 'Tap to change'}
          onClick={() => { setV((cents / 100).toFixed(2)); setEditing(true) }}>{formatAud(cents)}</button>
      )}
    </div>
  )
}

/** What is in stock and what it is worth. Tap a row to change it. */
export function Stock() {
  const { rows, ready } = useStore()
  const { openItem, openDeal, openAdd, openImport } = useUi()
  const [who, setWho] = useState<Who>('all')
  const [q, setQ] = useState('')

  const visible = useMemo(() => rows
    .filter((r) => r.item.kind !== 'bulk' && (who === 'all' || r.item.profileId === who) && matchesSearch(r.item, q) && (q.trim() !== '' || r.qty > 0))
    .sort((a, b) => b.marketValueCents - a.marketValueCents || a.item.name.localeCompare(b.item.name)), [rows, who, q])
  const units = visible.reduce((n, r) => n + r.qty, 0)
  const total = visible.reduce((n, r) => n + r.marketValueCents, 0)

  const parentRef = useRef<HTMLDivElement>(null)
  const virt = useVirtualizer({ count: visible.length, getScrollElement: () => parentRef.current, estimateSize: () => ROW, overscan: 10 })

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="mx-auto w-full max-w-3xl shrink-0 space-y-2 px-4 pb-2 pt-4 md:px-6 md:pt-6">
        <div className="flex items-center gap-2">
          <h1 className="mr-auto text-2xl font-semibold tracking-tight">Stock</h1>
          <button className={ghostBtn} onClick={openImport}>{Icon.upload(15)}<span className="hidden sm:inline">Import</span></button>
          <button className={btnCls} onClick={openAdd}>{Icon.plus(16)}Add</button>
        </div>
        <div className="relative">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 opacity-50">{Icon.search(18)}</span>
          <input type="search" aria-label="Search stock" placeholder="Search name, number, set…" value={q} onChange={(e) => setQ(e.target.value)}
            className="h-11 w-full rounded-xl border border-transparent bg-hover pl-10 pr-3 outline-none placeholder:opacity-60 focus:border-brand focus:bg-surface" />
        </div>
        <div className="flex items-center gap-1 rounded-xl bg-hover p-1" role="group" aria-label="Whose stock">
          {([['all', 'Both'], ['p1', DEFAULT_NAMES.p1], ['p2', DEFAULT_NAMES.p2]] as const).map(([id, label]) => (
            <button key={id} aria-pressed={who === id} onClick={() => setWho(id)} className={`h-9 flex-1 rounded-lg text-sm transition-colors ${who === id ? 'bg-surface font-semibold shadow-sm' : 'opacity-70'}`}>{label}</button>
          ))}
        </div>
        <p className="flex justify-between px-1 text-sm" aria-label="Totals"><span className="opacity-70">{visible.length} items · {units} cards{q.trim() ? ' matching' : ''}</span><strong>{formatAud(total)}</strong></p>
      </div>

      <div ref={parentRef} className="min-h-0 flex-1 overflow-y-auto border-t border-line bg-surface" data-testid="stock-scroll">
        <div className="mx-auto max-w-3xl">
          {!q.trim() && <BulkRow who={who} />}
          {!ready && <p className="p-4">Loading stock…</p>}
          {ready && visible.length === 0 && <p className="p-4 opacity-70">{q.trim() ? 'Nothing matches.' : <>No stock yet. Tap Add, or <button className="underline" onClick={openImport}>import your spreadsheet</button>.</>}</p>}
          <div style={{ height: virt.getTotalSize(), position: 'relative' }}>
            {virt.getVirtualItems().map((v) => {
              const r: InventoryRow = visible[v.index]!
              const it = r.item
              const slab = slabLabel(it)
              return (
                <div key={it.id} role="row" onClick={() => openItem(it.id)} className="absolute left-0 flex w-full cursor-pointer items-center gap-3 border-b border-line/70 px-3 hover:bg-hover/60 active:bg-hover"
                  style={{ height: v.size, transform: `translateY(${v.start}px)` }}>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {who === 'all' && <span className={`shrink-0 rounded-full px-1.5 text-[10px] font-semibold ${it.profileId === 'p1' ? 'bg-brand/15 text-brand' : 'bg-accent/20 text-accent-ink'}`}>{DEFAULT_NAMES[it.profileId]}</span>}
                      <span className="truncate font-medium">{it.name}</span>
                      {slab && <span className="shrink-0 rounded bg-chip px-1.5 text-[11px] font-semibold">{slab}</span>}
                    </div>
                    <p className="truncate text-xs opacity-60">{[it.cardNumber, !slab && it.condition, it.variant, it.setName].filter(Boolean).join(' · ') || '—'}</p>
                  </div>
                  <div className="shrink-0 text-right leading-tight">
                    <p className="font-semibold">{formatAud(r.marketValueCents)}</p>
                    <p className="text-xs opacity-60">{r.qty === 0 ? 'out of stock' : `${r.qty} × ${formatAud(it.marketPriceCents)}`}</p>
                  </div>
                  <button aria-label={`Deal ${it.name}`} disabled={r.qty < 1} onClick={(e) => { e.stopPropagation(); openDeal(r) }}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-[#2b1600] shadow-sm active:scale-95 disabled:opacity-30">{Icon.cash(18)}</button>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
