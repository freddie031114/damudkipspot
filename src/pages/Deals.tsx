import { useMemo, useState } from 'react'
import { voidSale } from '../data/changes'
import { useChangeCtx, useStore } from '../data/store'
import { startOfDay } from '../domain/date'
import { formatAud } from '../domain/money'
import { DealCard } from '../ui/DealCard'
import { DealForm } from '../ui/DealForm'

function Stat({ label, value, tone }: { label: string; value: string; tone?: 'in' | 'out' }) {
  return (
    <div className="flex min-w-0 flex-col leading-tight">
      <strong className={`truncate text-xl max-md:text-lg ${tone === 'in' ? 'text-emerald-600 dark:text-emerald-400' : tone === 'out' ? 'text-accent-ink' : ''}`}>{value}</strong>
      <span className="text-[10px] uppercase tracking-wider opacity-60">{label}</span>
    </div>
  )
}

/** Log a deal, with today's cash running at the top and the deals so far beside it. */
export function Deals() {
  const { raw, apply } = useStore()
  const ctx = useChangeCtx()
  const [all, setAll] = useState(false)
  const names = useMemo(() => new Map(raw.items.map((i) => [i.id, [i.name, i.cardNumber].filter(Boolean).join(' ')])), [raw.items])
  const itemName = (id: string) => names.get(id) ?? 'Unknown card'

  const deals = useMemo(() => [...raw.sales].sort((a, b) => b.soldAt - a.soldAt), [raw.sales])
  const today = useMemo(() => {
    const from = startOfDay(Date.now())
    let cashIn = 0, cashOut = 0, count = 0
    for (const s of deals) {
      if (s.voidedAt || s.soldAt < from) continue
      count++
      for (const p of s.payments) if (p.method !== 'trade') { if (p.amountCents >= 0) cashIn += p.amountCents; else cashOut -= p.amountCents }
    }
    return { cashIn, cashOut, count }
  }, [deals])

  const shown = all ? deals.slice(0, 200) : deals.slice(0, 8)
  const history = (
    <section aria-label="Deals so far">
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wider">Deals so far</h2>
      <ul className="space-y-2">
        {shown.map((s) => <DealCard key={s.id} sale={s} itemName={itemName} onVoid={() => apply(voidSale(ctx(), s), { undoable: false })} />)}
        {deals.length === 0 && <li className="rounded-2xl border border-dashed border-line p-4 text-sm opacity-60">No deals yet. Log the first one and it shows up here.</li>}
      </ul>
      {deals.length > 8 && <button className="mt-2 flex min-h-9 items-center text-sm underline" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${deals.length}`}</button>}
    </section>
  )

  return (
    <main className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-5xl">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">Deals</h1>
          <div className="grid grid-cols-4 gap-5" aria-label="Today">
            <Stat label="Cash in today" value={formatAud(today.cashIn)} tone="in" />
            <Stat label="Cash out" value={formatAud(today.cashOut)} tone="out" />
            <Stat label="Net" value={formatAud(today.cashIn - today.cashOut)} />
            <Stat label={today.count === 1 ? 'Deal' : 'Deals'} value={String(today.count)} />
          </div>
        </div>
        <DealForm defaultMode="trade" wide stickySubmit side={history} />
      </div>
    </main>
  )
}
