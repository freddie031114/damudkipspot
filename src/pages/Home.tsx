import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { setCashOnHand, voidSale, deleteExpense } from '../data/changes'
import { settingsFor } from '../data/derive'
import { useChangeCtx, useStore } from '../data/store'
import type { ProfileId } from '../data/types'
import { formatAud, parseMoney } from '../domain/money'
import { inventoryByProfile, liquidByProfile } from '../domain/liquid'
import { DEFAULT_NAMES, PROFILE_IDS } from '../lib/profile'
import { btnCls, ghostBtn } from '../ui/common'
import { DealCard } from '../ui/DealCard'
import { fmtDate, nameOf } from '../ui/format'
import { useUi } from '../ui/UiContext'

const DOT: Record<ProfileId, string> = { p1: 'bg-brand', p2: 'bg-accent' }

/** Cash a person is holding. Click it and type what is really in the till to correct the books. */
function CashFigure({ p, cents, onSet }: { p: ProfileId; cents: number; onSet: (p: ProfileId, target: number) => void }) {
  const [editing, setEditing] = useState(false)
  const [v, setV] = useState('')
  const done = (commit: boolean) => {
    setEditing(false)
    if (!commit) return
    const c = v.trim() === '' ? null : parseMoney(v)
    if (c !== null) onSet(p, c)
  }
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-xs opacity-70"><span className={`h-2 w-2 rounded-full ${DOT[p]}`} />{DEFAULT_NAMES[p]}</div>
      {editing ? (
        <input autoFocus aria-label={`Cash ${DEFAULT_NAMES[p]} is holding`} inputMode="decimal" className="h-9 w-full rounded-lg border border-brand bg-transparent px-2 text-lg font-semibold !outline-none"
          value={v} onChange={(e) => setV(e.target.value)} onFocus={(e) => e.currentTarget.select()} onBlur={() => done(true)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); done(true) } else if (e.key === 'Escape') { e.stopPropagation(); done(false) } }} />
      ) : (
        <button className="flex min-h-9 items-center truncate text-lg font-semibold hover:underline" aria-label={`Edit cash ${DEFAULT_NAMES[p]} is holding`} title="Tap to set what is really in the till"
          onClick={() => { setV((cents / 100).toFixed(2)); setEditing(true) }}>{formatAud(cents)}</button>
      )}
    </div>
  )
}

/** The two numbers that matter: cash on hand and what the stock is worth. */
export function Home() {
  const { raw, rows, apply, notify } = useStore()
  const ctx = useChangeCtx()
  const { openDeal, openAdd } = useUi()

  const liquid = useMemo(() => liquidByProfile({
    opening: { p1: settingsFor(raw.profiles, 'p1').openingCashCents, p2: settingsFor(raw.profiles, 'p2').openingCashCents },
    sales: raw.sales, costs: raw.showExpenses,
  }), [raw])
  const stock = useMemo(() => inventoryByProfile(rows.map((r) => ({ profileId: r.item.profileId, kind: r.item.kind, marketValueCents: r.marketValueCents })), raw.sales), [rows, raw.sales])
  const liquidTotal = liquid.p1 + liquid.p2
  const stockTotal = stock.p1 + stock.p2

  const names = useMemo(() => new Map(raw.items.map((i) => [i.id, [i.name, i.cardNumber].filter(Boolean).join(' ')])), [raw.items])
  const itemName = (id: string) => names.get(id) ?? 'Unknown card'

  // Everything that moved the numbers, newest first.
  const recent = useMemo(() => [
    ...raw.sales.filter((s) => !s.voidedAt).map((s) => ({ at: s.soldAt, sale: s, cost: null })),
    ...raw.showExpenses.filter((e) => !e.deletedAt).map((e) => ({ at: e.createdAt, sale: null, cost: e })),
  ].sort((a, b) => b.at - a.at).slice(0, 8), [raw.sales, raw.showExpenses])

  function setCash(p: ProfileId, target: number) {
    try {
      const doc = raw.profiles.find((x) => x.id === p) ?? { id: p }
      apply(setCashOnHand(ctx(), doc, target, liquid[p]))
    } catch (e) {
      notify((e as Error).message, true)
    }
  }

  return (
    <main className="min-h-0 min-w-0 flex-1 overflow-auto p-5 md:p-8">
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="grid gap-3 md:grid-cols-2">
          <section className="rounded-2xl border border-line border-l-4 border-l-emerald-500 bg-surface p-4 shadow-card" aria-label="Liquid">
            <p className="text-[11px] font-semibold uppercase tracking-wider opacity-60">Liquid · cash on hand</p>
            <p className="mt-1 text-4xl font-semibold tracking-tight" aria-label="Total liquid">{formatAud(liquidTotal)}</p>
            <div className="mt-3 grid grid-cols-2 gap-3 border-t border-line pt-2">
              {PROFILE_IDS.map((p) => <CashFigure key={p} p={p} cents={liquid[p]} onSet={setCash} />)}
            </div>
          </section>
          <section className="rounded-2xl border border-line border-l-4 border-l-brand bg-surface p-4 shadow-card" aria-label="Inventory">
            <p className="text-[11px] font-semibold uppercase tracking-wider opacity-60">Inventory · stock value</p>
            <p className="mt-1 text-4xl font-semibold tracking-tight" aria-label="Total inventory">{formatAud(stockTotal)}</p>
            <div className="mt-3 grid grid-cols-2 gap-3 border-t border-line pt-2">
              {PROFILE_IDS.map((p) => (
                <div key={p}>
                  <div className="flex items-center gap-1.5 text-xs opacity-70"><span className={`h-2 w-2 rounded-full ${DOT[p]}`} />{DEFAULT_NAMES[p]}</div>
                  <p className="flex min-h-9 items-center text-lg font-semibold">{formatAud(stock[p])}</p>
                </div>
              ))}
            </div>
          </section>
        </div>

        <p className="flex items-baseline justify-between rounded-2xl bg-hover/70 px-4 py-2.5 text-sm" aria-label="Total worth">
          <span className="opacity-70">Together you are worth</span><strong className="text-lg">{formatAud(liquidTotal + stockTotal)}</strong>
        </p>

        <div className="grid grid-cols-3 gap-2">
          <Link to="/deals" className={`${btnCls} !py-3`}>Log a deal</Link>
          <Link to="/costs" className={`${ghostBtn} !py-3`}>Add a cost</Link>
          <button className={`${ghostBtn} !py-3`} onClick={openAdd}>Add stock</button>
        </div>

        <section aria-label="Recent">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider">What changed lately</h2>
            <Link to="/deals" className="text-xs underline">All deals</Link>
          </div>
          <ul className="space-y-2">
            {recent.map((r) => r.sale ? (
              <DealCard key={r.sale.id} sale={r.sale} itemName={itemName} onVoid={() => apply(voidSale(ctx(), r.sale), { undoable: false })} />
            ) : (
              <li key={r.cost!.id} className="flex items-center gap-2 rounded-2xl border border-line bg-surface p-3 shadow-card">
                <span className="rounded-full bg-chip px-2 py-0.5 text-[11px] font-semibold text-ink">Cost</span>
                <span className="min-w-0 flex-1 truncate text-sm">{r.cost!.description} <span className="text-xs opacity-60">· {fmtDate(r.cost!.createdAt)} · {nameOf(r.cost!.paidByProfileId)} paid</span></span>
                <strong className="shrink-0 text-accent-ink">−{formatAud(r.cost!.amountCents)}</strong>
                <button className="flex h-8 shrink-0 items-center px-2 text-xs underline" aria-label={`Remove ${r.cost!.description}`} onClick={() => apply(deleteExpense(ctx(), r.cost!))}>Remove</button>
              </li>
            ))}
            {recent.length === 0 && (
              <li className="rounded-2xl border border-dashed border-line p-4 text-sm opacity-70">
                Nothing yet. Tap a cash figure above to set what you are holding, add your stock, then log deals and costs as they happen. <button className="underline" onClick={() => openDeal()}>Log a deal</button>
              </li>
            )}
          </ul>
        </section>
      </div>
    </main>
  )
}
