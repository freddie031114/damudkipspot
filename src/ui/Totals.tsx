import { useEffect, useRef, useState } from 'react'
import { useStore } from '../data/store'
import { listing, unlist, voidEntry, type Change, type Ctx } from '../data/writes'
import { byDay, inventory, liquid, recordsOf, type Entry, type Pot, type Pots } from '../domain/books'
import { cardName } from '../domain/card'
import { money, signed } from '../domain/money'
import { both, NAME, PEOPLE, type Person, type PerPerson } from '../domain/person'
import type { RawData } from '../domain/records'
import { bare, clock, dayMonth, Ops, weekday } from './format'

/** The table is read at a glance, so whole dollars. The count screen and the log keep the cents. */
const whole = (cents: number) => Math.round(cents / 100) * 100
const plain = (cents: number) => money(whole(cents)).replace('$', '')
const DAYS = 14

export type Countable = Exclude<Pot, 'listed'>

interface Props {
  onCount: (pot: Countable, who: Person) => void
  onListed: (who: Person | 'both') => void
  onMore: () => void
  /** Puts a deal or cost back on the register. */
  onFix: (entryId: string) => void
}

/** The two numbers, what they are made of, and what changed them. */
export function Totals({ onCount, onListed, onMore, onFix }: Props) {
  const { balances, log, ready } = useStore()
  const [open, setOpen] = useState<string | null>(null)
  const [shown, setShown] = useState(DAYS)
  const days = byDay(log)

  // Until the records are read there is nothing to show, and nothing to count against.
  const figure = (cents: number) => (ready ? plain(cents) : '…')
  const line = (name: string, values: PerPerson, cls: string, tap?: (p: Person) => void, tapBoth?: () => void) => (
    <div className={`sum ${cls}`} role="row">
      <span role="rowheader">{name}</span>
      {PEOPLE.map((p) => (
        <span key={p} role="cell">
          {tap && ready ? <button onClick={() => tap(p)} aria-label={`${NAME[p]} ${name.toLowerCase()} ${money(values[p])}`}>{plain(values[p])}</button> : figure(values[p])}
        </span>
      ))}
      <span role="cell">
        {tapBoth && ready ? <button onClick={tapBoth} aria-label={`All listed cards ${money(both(values))}`}>{plain(both(values))}</button> : figure(both(values))}
      </span>
    </div>
  )

  return (
    <main className="totals" aria-label="Totals">
      <div className="mast">
        <h1>da<span className="mud">mudkip</span>spot</h1>
        <button onClick={onMore}>More</button>
      </div>
      <div className="scroll">
        <div role="table" aria-label="What we have" className="sums">
          <div className="sum head" role="row">
            <span role="columnheader" />
            {PEOPLE.map((p) => <span key={p} role="columnheader">{NAME[p]}</span>)}
            <span role="columnheader">Both</span>
          </div>
          {line('Liquid', liquid(balances), 'big')}
          {line('Cash', balances.cash, 'sub', (p) => onCount('cash', p))}
          {line('Bank', balances.bank, 'sub', (p) => onCount('bank', p))}
          {line('Inventory', inventory(balances), 'big')}
          {line('Listed', balances.listed, 'sub', (p) => onListed(p), () => onListed('both'))}
          {line('Bulk', balances.bulk, 'sub', (p) => onCount('bulk', p))}
          {line('Total', sumOf(liquid(balances), inventory(balances)), 'total')}
        </div>

        {!ready && <p className="say soft">Loading</p>}
        {ready && log.length === 0 && <p className="say soft">Nothing logged yet.</p>}
        {days.slice(0, shown).map((day) => (
          <section key={day.start} className="day">
            <div className="sum head"><h2>{weekday(day.start)}</h2><span>Liquid</span><span>Inventory</span><span>Up</span></div>
            <div className="sum">
              <h2>{dayMonth(day.start)}</h2>
              <span><Ops text={signed(whole(day.liquid))} /></span>
              <span><Ops text={signed(whole(day.inventory))} /></span>
              <span><Ops text={signed(whole(day.liquid) + whole(day.inventory))} /></span>
            </div>
            {day.entries.map((e) => (
              <Line key={e.id} entry={e} open={open === e.id} onToggle={() => setOpen(open === e.id ? null : e.id)} onFix={onFix} />
            ))}
          </section>
        ))}
        {days.length > shown && <p className="say"><button className="older" onClick={() => setShown(shown + DAYS)}>Show older days</button></p>}
      </div>
    </main>
  )
}

const sumOf = (a: PerPerson, b: PerPerson): PerPerson => ({ p1: a.p1 + b.p1, p2: a.p2 + b.p2 })

/** The one figure that says what a line did: money first, stock when no money moved. */
function headline(e: Entry): { amount: number; how: string } {
  const cash = both(liquid(e.effect))
  if (e.kind === 'count') {
    const bulk = both(e.effect.bulk)
    return bulk !== 0 && cash === 0 ? { amount: bulk, how: 'bulk' } : { amount: cash, how: '' }
  }
  if (e.kind === 'listed') return { amount: both(e.effect.listed), how: both(e.effect.listed) < 0 ? 'to bulk' : 'from bulk' }
  const paid = e.method === 'payid' ? 'PayID' : e.method ?? ''
  return { amount: cash, how: paid }
}

function Line({ entry, open, onToggle, onFix }: { entry: Entry; open: boolean; onToggle: () => void; onFix: (id: string) => void }) {
  const { me, raw, save } = useStore()
  const { amount, how } = headline(entry)
  const whose = entry.who === me ? '' : entry.who === 'both' ? 'both' : NAME[entry.who]
  const box = useRef<HTMLDivElement>(null)
  // The buttons of an entry near the foot of the screen would otherwise open out of sight.
  useEffect(() => { if (open) box.current?.scrollIntoView({ block: 'nearest' }) }, [open])
  return (
    <div ref={box} className={open ? 'entry open' : 'entry'}>
      <button className="ln" onClick={onToggle} aria-expanded={open}>
        <time>{clock(entry.at)}</time>
        <span className="did">{entry.text}</span>
        {/* A card moving between bulk and the list gains and loses nothing: no sign, and no orange. */}
        <span className={amount < 0 && entry.kind !== 'listed' ? 'amt minus' : 'amt'}><Ops text={entry.kind === 'listed' ? money(Math.abs(amount)) : amount === 0 ? '$0' : signed(amount)} /></span>
        <span className="how">{[how, whose].filter(Boolean).join(', ')}</span>
      </button>
      {open && (
        <>
          <Details entry={entry} raw={raw} />
          <Actions entry={entry} raw={raw} save={save} onFix={onFix} />
        </>
      )}
    </div>
  )
}

type Save = ReturnType<typeof useStore>['save']

/** What can be done about a line. Voiding takes two taps: it sits beside Fix and cannot be taken back for long. */
function Actions({ entry, raw, save, onFix }: { entry: Entry; raw: RawData; save: Save; onFix: (id: string) => void }) {
  const [sure, setSure] = useState(false)
  const [problem, setProblem] = useState('')
  const act = (make: (ctx: Ctx) => Change) => {
    try {
      save(make)
    } catch (e) {
      setProblem((e as Error).message)
    }
  }
  if (entry.kind === 'listed') {
    if (both(entry.effect.listed) < 0) return null // already the way back
    return listing(raw, entry.id)
      ? <div className="acts one"><button onClick={() => act((ctx) => unlist(ctx, raw, entry.id))}>Back to bulk</button></div>
      : <p className="say soft">No longer on the list.</p>
  }
  return (
    <>
      {problem && <p className="say bad" role="alert">{problem}</p>}
      <div className={entry.kind === 'count' ? 'acts one' : 'acts'}>
        {entry.kind !== 'count' && <button onClick={() => onFix(entry.id)}>Fix</button>}
        <button className={sure ? 'sure' : undefined} onClick={() => (sure ? act((ctx) => ({ ...voidEntry(ctx, raw, entry.id), label: `Voided: ${entry.text}` })) : setSure(true))}>
          {sure ? 'Tap again to void' : 'Void'}
        </button>
      </div>
    </>
  )
}

/** A deal laid out as a sum: what went, what came, what changed hands. */
function Details({ entry, raw }: { entry: Entry; raw: RawData }) {
  const { sale, expenses } = recordsOf(raw, entry.id)
  const name = (id: string) => { const i = raw.items.find((x) => x.id === id); return i ? cardName(i) : 'Deleted card' }
  const rows: [string, string, number][] = []
  if (sale) {
    const out: [string, number][] = sale.lines.filter((l) => l.qty > 0).map((l) => [l.qty > 1 ? `${l.qty} ${name(l.itemId)}` : name(l.itemId), l.qty * l.unitPriceCents])
    if (sale.looseOut) out.push(['Bulk', sale.looseOut.valueCents])
    out.forEach(([what, n], i) => rows.push([i === 0 ? 'Out' : '', what, n]))
    const came: [string, number][] = (sale.tradeIns ?? []).map((t) => [name(t.itemId), t.qty * (t.valueCents ?? t.creditCents)])
    if (sale.looseIn) came.push(['Cards', sale.looseIn.valueCents])
    came.forEach(([what, n], i) => rows.push([i === 0 ? 'In' : '', i === 0 && sale.rate !== undefined ? `${what}, counted at ${sale.rate}%` : what, n]))
    const paid = sale.payments.filter((p) => p.method !== 'trade').reduce((n, p) => n + p.amountCents, 0)
    rows.push([paid > 0 ? 'They paid' : paid < 0 ? 'We paid' : 'No money', '', Math.abs(paid)])
  } else {
    // A count shows what was found, a listed card what moved.
    const label = entry.kind === 'cost' ? 'Paid by' : entry.kind === 'count' ? 'Found' : 'Whose'
    expenses.forEach((e, i) => rows.push([i === 0 ? label : '', NAME[e.paidByProfileId],
      entry.kind === 'cost' ? e.amountCents : entry.kind === 'count' ? (e.setCents ?? 0) : Math.abs(e.looseCents ?? 0)]))
  }
  return (
    <dl className={sale ? 'deal-sum' : undefined}>
      {rows.map(([label, what, n], i) => (
        <div key={i} style={{ display: 'contents' }}>
          <dt>{label}</dt>
          <dd className="what-col">{what}</dd>
          <dd className="num">{n < 0 ? '−' : ''}{bare(n)}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Records behind a total, for the count screen. */
export const potOf = (b: Pots, pot: Countable, who: Person | 'both'): number => (who === 'both' ? both(b[pot]) : b[pot][who])
