import { useMemo, useState, type FormEvent } from 'react'
import { addExpense, deleteExpense } from '../data/changes'
import { useChangeCtx, useStore } from '../data/store'
import type { ProfileId } from '../data/types'
import { formatAud, parseMoney } from '../domain/money'
import { DEFAULT_NAMES, PROFILE_IDS, useActingProfile } from '../lib/profile'
import { btnCls, inputCls } from '../ui/common'
import { fmtDate } from '../ui/format'

/** Money spent on the business (table fees, travel, supplies). It comes out of whoever paid. */
export function Costs() {
  const { raw, apply, notify } = useStore()
  const ctx = useChangeCtx()
  const { acting } = useActingProfile()
  const [what, setWhat] = useState('')
  const [amount, setAmount] = useState('')
  const [by, setBy] = useState<ProfileId>(acting ?? 'p1')
  const [all, setAll] = useState(false)

  const costs = useMemo(() => raw.showExpenses.filter((e) => !e.deletedAt).sort((a, b) => b.createdAt - a.createdAt), [raw.showExpenses])
  const shown = all ? costs : costs.slice(0, 15)
  const total = costs.reduce((n, e) => n + e.amountCents, 0)

  function add(e: FormEvent) {
    e.preventDefault()
    try {
      const cents = parseMoney(amount)
      if (cents === null) throw new Error('Enter how much it cost')
      apply(addExpense(ctx(), null, { description: what.trim() || 'Cost', amountCents: cents, paidBy: by }))
      setWhat(''); setAmount('')
    } catch (err) {
      notify((err as Error).message, true)
    }
  }

  return (
    <main className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-xl space-y-4">
        <div className="flex items-end justify-between">
          <h1 className="text-2xl font-semibold tracking-tight">Costs</h1>
          <p className="text-right text-xs opacity-70">Total spent<br /><strong className="text-lg opacity-100">{formatAud(total)}</strong></p>
        </div>

        <form onSubmit={add} className="grid grid-cols-6 gap-2 rounded-2xl border border-line bg-surface p-3 shadow-card" aria-label="Add cost">
          <input className={`${inputCls} col-span-6 sm:col-span-4`} aria-label="What was it for" placeholder="What for? (table fee, parking…)" value={what} onChange={(e) => setWhat(e.target.value)} />
          <input className={`${inputCls} col-span-6 sm:col-span-2`} aria-label="Amount" inputMode="decimal" placeholder="$ 0.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <div className="col-span-6 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm"><span className="opacity-70">Paid by</span>
              <div className="flex gap-1 rounded-xl bg-hover p-1" role="radiogroup" aria-label="Paid by">
                {PROFILE_IDS.map((p) => <button type="button" key={p} role="radio" aria-checked={by === p} onClick={() => setBy(p)} className={`h-8 rounded-lg px-3 text-sm ${by === p ? 'bg-surface font-semibold shadow-sm' : 'opacity-70'}`}>{DEFAULT_NAMES[p]}</button>)}
              </div>
            </div>
            <button className={btnCls}>Add cost</button>
          </div>
        </form>

        <ul className="space-y-2" aria-label="Costs">
          {shown.map((e) => (
            <li key={e.id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2.5 shadow-card">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{e.description}</p>
                <p className="text-xs opacity-60">{fmtDate(e.createdAt)} · {DEFAULT_NAMES[e.paidByProfileId]} paid</p>
              </div>
              <strong className="shrink-0">{formatAud(e.amountCents)}</strong>
              <button className="flex h-9 shrink-0 items-center px-2 text-xs underline" aria-label={`Remove ${e.description}`} onClick={() => apply(deleteExpense(ctx(), e))}>Remove</button>
            </li>
          ))}
          {costs.length === 0 && <li className="rounded-2xl border border-dashed border-line p-4 text-sm opacity-60">No costs yet. Add the table fee or anything else you pay for.</li>}
        </ul>
        {costs.length > 15 && <button className="flex min-h-9 items-center text-sm underline" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${costs.length}`}</button>}
      </div>
    </main>
  )
}
