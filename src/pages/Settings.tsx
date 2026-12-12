import { useMemo } from 'react'
import { restoreItems } from '../data/changes'
import { useChangeCtx, useStore } from '../data/store'
import { toCsv } from '../domain/csv'
import { summarizeDeal } from '../domain/deal'
import { formatAud } from '../domain/money'
import { DEFAULT_NAMES, PROFILE_IDS, useActingProfile } from '../lib/profile'
import { toggleTheme } from '../lib/theme'
import { ghostBtn } from '../ui/common'
import { downloadText, fmtDateTime, methodLabel, nameOf } from '../ui/format'

const box = 'rounded-2xl border border-line bg-surface p-4 shadow-card'

export function Settings({ email, onSignOut }: { email: string; onSignOut?: () => void }) {
  const { raw, rows, apply } = useStore()
  const ctx = useChangeCtx()
  const { acting, setActing } = useActingProfile()
  const day = new Date().toISOString().slice(0, 10)
  const deleted = useMemo(() => raw.items.filter((i) => i.deletedAt).sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0)), [raw.items])
  const names = useMemo(() => new Map(raw.items.map((i) => [i.id, i.name])), [raw.items])

  const stockCsv = () => downloadText(`stock-${day}.csv`, toCsv([
    ['Owner', 'Name', 'Number', 'Qty', 'Worth each (AUD)', 'Total (AUD)'],
    ...rows.map((r) => [DEFAULT_NAMES[r.item.profileId], r.item.name, r.item.cardNumber, r.qty, (r.item.marketPriceCents / 100).toFixed(2), (r.marketValueCents / 100).toFixed(2)]),
  ]))
  const dealsCsv = () => downloadText(`deals-${day}.csv`, toCsv([
    ['When', 'Type', 'Logged by', 'Cards out', 'Cards in', 'Cash in/out (AUD)', 'Paid by', 'Cards in worth (AUD)', 'Voided'],
    ...[...raw.sales].sort((a, b) => b.soldAt - a.soldAt).map((d) => {
      const s = summarizeDeal(d)
      return [
        fmtDateTime(d.soldAt), s.kind, nameOf(d.soldByProfileId),
        [...d.lines.map((l) => `${l.qty} x ${names.get(l.itemId) ?? 'card'}`), ...(d.looseOut ? [`cards worth ${(d.looseOut.valueCents / 100).toFixed(2)}`] : [])].join('; '),
        (d.tradeIns ?? []).map((t) => `${t.qty} x ${names.get(t.itemId) ?? 'card'}`).join('; '),
        (s.cashCents / 100).toFixed(2), [...new Set(d.payments.filter((p) => p.method !== 'trade').map((p) => methodLabel[p.method]))].join('+'),
        (s.tradeValueCents / 100).toFixed(2), d.voidedAt ? 'Yes' : 'No',
      ]
    }),
  ]))
  const everything = () => downloadText(`damudkipspot-backup-${day}.json`, JSON.stringify({ exportedAt: new Date().toISOString(), ...raw }, null, 2), 'application/json')

  return (
    <main className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 md:p-6">
      <div className="mx-auto max-w-xl space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>

        <section className={box} aria-label="Using as">
          <h2 className="mb-1 font-semibold">Who is using this {typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches ? 'phone' : 'laptop'}?</h2>
          <p className="mb-2 text-sm opacity-70">Every deal and cost is recorded under this person, and cash they take in counts as theirs.</p>
          <div className="flex gap-1 rounded-xl bg-hover p-1" role="radiogroup" aria-label="Using as">
            {PROFILE_IDS.map((p) => <button key={p} role="radio" aria-checked={acting === p} onClick={() => setActing(p)} className={`h-10 flex-1 rounded-lg text-sm ${acting === p ? 'bg-surface font-semibold shadow-sm' : 'opacity-70'}`}>{DEFAULT_NAMES[p]}</button>)}
          </div>
        </section>

        <section className={box} aria-label="Backup">
          <h2 className="mb-1 font-semibold">Back up your data</h2>
          <p className="mb-3 text-sm opacity-70">Firebase keeps your data. A copy of your own is a good idea, especially before tax time.</p>
          <div className="flex flex-wrap gap-2">
            <button className={ghostBtn} onClick={stockCsv}>Stock (CSV)</button>
            <button className={ghostBtn} onClick={dealsCsv}>Deals (CSV)</button>
            <button className={ghostBtn} onClick={everything}>Everything (JSON)</button>
          </div>
        </section>

        <details className={box}>
          <summary className="flex min-h-9 cursor-pointer items-center font-semibold">Deleted stock{deleted.length > 0 && <span className="ml-2 rounded-full bg-chip px-2 text-xs font-normal text-ink">{deleted.length}</span>}</summary>
          {deleted.length === 0 ? <p className="mt-2 text-sm opacity-70">Nothing deleted.</p> : (
            <ul className="mt-2 divide-y divide-line">
              {deleted.map((i) => (
                <li key={i.id} className="flex items-center gap-2 py-2 text-sm">
                  <span className="min-w-0 flex-1 truncate">{i.name} <span className="opacity-60">{nameOf(i.profileId)} · {formatAud(i.marketPriceCents)}</span></span>
                  <button className={ghostBtn} onClick={() => apply(restoreItems(ctx(), [i]))}>Restore</button>
                </li>
              ))}
            </ul>
          )}
        </details>

        <section className={`${box} flex flex-wrap items-center gap-2`} aria-label="Appearance and account">
          <button className={ghostBtn} onClick={toggleTheme}>Light / dark</button>
          {onSignOut && <button className={ghostBtn} onClick={onSignOut}>Sign out</button>}
          <span className="ml-auto truncate text-xs opacity-60">{email}</span>
        </section>
      </div>
    </main>
  )
}
