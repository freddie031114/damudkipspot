import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStore } from '../data/store'
import {
  amounts, asCards, asCost, creditFor, focus, isEmpty, pickCard, press, RATE_CHOICES, setPayer, setRate, setWhose, sums,
  takenCounts, takePercent, typedCents, waysToPay, whoseDeal, type Draft, type Key, type Method, type Side, type Sums,
} from '../domain/draft'
import { moved } from '../domain/books'
import { cardDetail, cardName } from '../domain/card'
import { pricedAt, tagged } from '../domain/find'
import { money } from '../domain/money'
import { NAME, PEOPLE, type Person } from '../domain/person'
import { cashFor } from '../domain/settle'
import { figureCap, fitFigure } from './fit'
import { bare, clock } from './format'
import { Icon } from './Icon'
import { Keypad } from './Keypad'
import { Tape } from './Tape'
import type { Register } from './useRegister'

const CATEGORIES = ['Table', 'Parking', 'Fuel', 'Food', 'Supplies', 'Grading', 'Postage', 'Other']
const OFF = [95, 90, 85, 80, 75, 70]
const METHOD: Record<Method, string> = { cash: 'Cash', payid: 'PayID', card: 'Card' }

/** The words above the figure, and the sum that led to it. */
function words(d: Draft, s: Sums, me: Person): { label: string; note: string } {
  // Whose money it is, when it is not simply yours: the notes go in their pocket, not yours.
  const share = cashFor(d, me)
  const [one, two] = PEOPLE.filter((p) => share[p] !== 0)
  const other = one && !two && one !== me ? NAME[one] : ''
  const they = other ? `They pay ${other}` : 'They pay'
  const we = other ? `${other} pays` : d.cost !== null && d.whose === 'both' ? 'We both pay' : 'We pay'
  const labelled = s.cash > 0 ? they : s.cash < 0 ? we : d.payer === 'we' ? we : d.payer === 'they' ? they : 'Even'
  if (d.cost !== null) return { label: we, note: s.cash === 0 ? 'Type the amount' : '' }
  if (s.kind === 'empty') return { label: d.payer ? labelled : '', note: d.payer ? 'Type the amount' : '' }
  const note =
    s.missing === 'what-for' ? 'For what?'
    : s.missing === 'cards-in' ? 'Type their cards in'
    : s.missing === 'cards-out' ? 'Type our cards out'
    : s.missing === 'amount' ? 'Type the amount'
    : s.kind === 'trade' ? (s.typed ? (s.percent === null ? '' : `${s.percent}% for their cards`) : `${money(s.out)} − ${money(s.credit)}`)
    : s.kind === 'sale' ? (s.typed && s.percent !== null && s.percent !== 100 ? `${s.percent}% of ${money(s.out)}` : '')
    : s.typed ? (s.percent === null ? '' : `${s.percent}% of ${money(s.in)}`)
    : s.inTrade > -s.cash ? `or ${money(s.inTrade)} in trade` : s.rate === 100 ? '' : `${s.rate}% of ${money(s.in)}`
  return { label: labelled, note }
}

function Line({ d, side, rate, onTap }: { d: Draft; side: Side; rate: number; onTap: () => void }) {
  const list = amounts(d, side)
  const on = d.field === side
  const typing = on && (d.typing !== '' || !!d.holding.picked)
  const waiting = on && !typing && !d.open && list.length > 0 && !list.at(-1)!.picked // "+" was pressed: the next card goes here
  const total = list.reduce((n, a) => n + a.cents, 0)
  const nameOf = (a: (typeof list)[number]) => a.picked?.name ?? a.name
  // More than one, with a card among them: one to a line, so each can be checked against what is on the table.
  const cards = list.length > 1 && list.some(nameOf)
  // The small line under the label earns its place only when it says more than the figure beside it.
  const tape = waiting || list.length > 1 || list.some(nameOf)
  const cls = ['line', on && 'on', cards && 'listing', !tape && 'solo'].filter(Boolean).join(' ')
  return (
    <button className={cls} onClick={onTap} aria-label={`${side === 'out' ? 'Cards out' : 'Cards in'} ${money(total)}`} aria-pressed={on}>
      <span className="lab">
        <b>{side === 'out' ? 'Out' : 'In'}</b>
        {side === 'in' && list.length > 0 && <span>at {rate}%</span>}
        {cards && list.length > 2 && <span>{list.length} cards</span>}
      </span>
      {!tape ? null : cards ? (
        <span className="tape">
          {list.slice(waiting ? -2 : -3).map((a, i, shown) => (
            <span key={list.length - shown.length + i} className={typing && i === shown.length - 1 ? 'now' : undefined}>
              <em>{nameOf(a) ?? (side === 'out' ? 'Bulk' : 'Cards')}</em><i>{bare(a.cents)}</i>
            </span>
          ))}
          {waiting && <span>+</span>}
        </span>
      ) : (
        <span className="tape">
          {waiting && <span>+</span>}
          {list.map((a, i) => {
            const text = nameOf(a) ?? bare(a.cents)
            return (
              <span key={i}>
                {i > 0 && '+ '}
                {typing && i === list.length - 1 ? <b>{text}</b> : text}
              </span>
            )
          }).reverse()}
        </span>
      )}
      <span className="amt">{(list.length > 0 || on) && <><i>$</i>{bare(total)}</>}</span>
    </button>
  )
}

function CashBlock({ d, s, me, status, onTap }: { d: Draft; s: Sums; me: Person; status: string; onTap: () => void }) {
  const ref = useRef<HTMLButtonElement>(null)
  const [width, setWidth] = useState(393)
  const [tall, setTall] = useState(() => window.innerHeight)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    // The block changes size when the phone is turned or a keyboard comes up.
    const measure = () => { setWidth(el.clientWidth); setTall(window.innerHeight) }
    const seen = new ResizeObserver(measure)
    seen.observe(el)
    measure()
    return () => seen.disconnect()
  }, [])
  const { label, note } = words(d, s, me)
  const figure = bare(s.cash)
  const cls = ['cash', d.field === 'cash' && 'on', (s.cash < 0 || (s.cash === 0 && d.payer === 'we')) && 'we'].filter(Boolean).join(' ')
  return (
    <button ref={ref} className={cls} onClick={onTap} aria-label={`${label || 'Cash'} ${money(Math.abs(s.cash))}`} aria-pressed={d.field === 'cash'}>
      <span className="lab">{label}</span>
      <span className="note">{note || status}</span>
      <span className="fig" style={fitFigure(figure, width - 32, figureCap(tall))}><i>$</i>{figure}</span>
    </button>
  )
}

export function Deal({ reg, onFind }: { reg: Register; onFind: () => void }) {
  const { d, aside, logged } = reg
  const { me, stock, last, sync, log, ready } = useStore()
  const [tape, setTape] = useState<{ side: Side; naming?: boolean } | null>(null)
  const s = sums(d)
  const idle = isEmpty(d)
  const cost = d.cost !== null
  const whose = cost && d.whose === 'both' ? 'both' : whoseDeal(d, me)
  const ways = waysToPay(s)
  const canLog = s.kind !== 'empty' && !s.missing
  const justLogged = idle && !!logged && last === logged.change

  const type = (k: Key) => reg.change((x) => press(x, k))

  // A keyboard on the laptop types straight into the register.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement
      if (at.closest('input, textarea, select, [role=dialog]') || e.ctrlKey || e.metaKey || e.altKey) return
      if (/^[0-9.]$/.test(e.key)) type(e.key as Key)
      else if (e.key === '+') type('+')
      else if (e.key === 'Backspace') type('back')
      else if (e.key === 'Escape' && !idle) reg.clear()
      else if (e.key === 'Enter' && !at.closest('button')) {
        if (d.field !== 'cash') type('next')
        else if (canLog) reg.log(ways[0] ?? 'cash')
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const fixing = d.fixes ? log.find((e) => e.id === d.fixes) : undefined
  const status =
    d.fixes ? (fixing ? `Fixing ${clock(fixing.at)}` : 'Fixing')
    : sync.offline ? (sync.waiting ? `Offline, ${sync.waiting} to sync` : 'Offline')
    : sync.waiting ? `${sync.waiting} to sync`
    : !ready ? 'Loading' : ''

  const tapLine = (side: Side) => {
    if (d.field !== side) reg.change((x) => focus(x, side))
    else if (amounts(d, side).length > 0) setTape({ side })
  }

  // ---------- the strip between the figure and the keys ----------
  let strip
  if (reg.problem) {
    strip = <div className="strip"><p className="bad" role="alert">{reg.problem}</p></div>
  } else if (cost) {
    strip = (
      <div className="strip">
        <input value={d.cost ?? ''} placeholder="What for" aria-label="What the cost is for" enterKeyHint="done" autoCorrect="off"
          onChange={(e) => reg.change((x) => ({ ...x, cost: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} />
      </div>
    )
  } else if (s.missing === 'what-for') {
    strip = <div className="strip two"><button onClick={() => reg.change(asCards)}>Cards</button><button onClick={() => reg.change((x) => asCost(x, ''))}>Cost</button></div>
  } else if (idle) {
    strip = (
      <div className="strip two">
        <button onClick={() => reg.change((x) => asCost(x, ''))}><Icon name="cost" />Cost</button>
        <button onClick={onFind}><Icon name="search" />Find card</button>
      </div>
    )
  } else if (d.field === 'in') {
    strip = (
      <div className="strip">
        <div className="rates" aria-label="Percentage for their cards">
          {RATE_CHOICES.map((r) => (
            <button key={r} aria-pressed={s.rate === r} onClick={() => reg.change((x) => setRate(x, r))}>{r}{s.rate === r ? '%' : ''}</button>
          ))}
        </div>
        <button className="fn" disabled={amounts(d, 'in').length === 0} onClick={() => setTape({ side: 'in', naming: true })}>Name</button>
      </div>
    )
  } else if (d.field === 'cash') {
    strip = s.kind === 'sale' && amounts(d, 'in').length === 0 && d.out.length > 0 ? (
      <div className="strip">
        <div className="rates" aria-label="Percentage of the price">
          {OFF.map((p) => <button key={p} aria-pressed={d.agreed === creditFor(s.out, p)} onClick={() => reg.change((x) => takePercent(x, p))}>{p}%</button>)}
        </div>
      </div>
    ) : (
      <div className="strip two">
        <button aria-pressed={s.payer === 'they'} onClick={() => reg.change((x) => setPayer(x, 'they'))}>They pay</button>
        <button aria-pressed={s.payer === 'we'} onClick={() => reg.change((x) => setPayer(x, 'we'))}>We pay</button>
      </div>
    )
  } else {
    const typed = d.typing !== '' && !d.holding.picked ? typedCents(d.typing) : 0
    const hits = typed > 0 ? pricedAt(stock, typed, me, takenCounts(d)).slice(0, 3) : []
    strip = hits.length === 0
      ? <div className="strip"><button className="left" onClick={onFind}><Icon name="search" />Find card</button></div>
      : (
        <div className="strip">
          {hits.map((r) => (
            <button key={r.item.id} className="hit" onClick={() => reg.change((x) => pickCard(x, { itemId: r.item.id, owner: r.owner, name: cardName(r.item), price: r.sticker, worth: r.worth }))}>
              <b>{r.item.name}</b><span>{[tagged(r, typed) !== typed && money(tagged(r, typed)), r.item.cardNumber, cardDetail(r.item)].filter(Boolean).join(' ')}</span>
            </button>
          ))}
          <button className="fn" onClick={onFind}>Find</button>
        </div>
      )
  }

  // ---------- ways to pay ----------
  const keys: Method[] = s.kind === 'empty' || ways.length === 0 ? ['cash', 'payid', 'card'] : ways
  const pay = canLog && ways.length === 0
    ? <div className="pay n1"><button onClick={() => reg.log('cash')}>Log swap</button></div>
    : (
      <div className={`pay n${keys.length}${canLog ? (s.cash < 0 ? ' we' : '') : ' idle'}`} role="group" aria-label="Log it, paid by">
        {keys.map((m) => <button key={m} disabled={!canLog} onClick={() => reg.log(m)}>{METHOD[m]}</button>)}
      </div>
    )

  // With nothing on the register the big space is quiet, or holds the deal that was set aside.
  const kept = idle && aside ? sums(aside) : null

  return (
    <main className={cost ? 'deal costing' : 'deal'} aria-label="Deal">
      <nav className="who" aria-label="Whose deal">
        <div className="whose">
          {PEOPLE.map((p) => <button key={p} aria-pressed={whose === p} onClick={() => reg.change((x) => setWhose(x, p))}>{NAME[p]}</button>)}
          {cost && <button aria-pressed={whose === 'both'} onClick={() => reg.change((x) => setWhose(x, 'both'))}>Both</button>}
        </div>
        <div className="side">
          {status && !cost && <p role="status">{status}</p>}
          {!idle && <button onClick={reg.clear}>{d.fixes ? 'Cancel' : 'Clear'}</button>}
        </div>
      </nav>

      {cost ? (
        <div className="cats" role="group" aria-label="What was it">
          {CATEGORIES.map((c) => (
            <button key={c} aria-pressed={d.cost === c} onClick={() => reg.change((x) => ({ ...x, cost: c === 'Other' ? '' : c }))}>{c}</button>
          ))}
        </div>
      ) : (
        <>
          <Line d={d} side="out" rate={s.rate} onTap={() => tapLine('out')} />
          <Line d={d} side="in" rate={s.rate} onTap={() => tapLine('in')} />
        </>
      )}

      {justLogged ? (
        <div className="cash done">
          <span className="tick"><Icon name="check" /></span>
          <p role="status"><b>Logged</b><span>{logged.change.effect ? moved(logged.change.effect, me) : ''}</span></p>
          <button onClick={reg.undoLogged}>Undo</button>
        </div>
      ) : kept ? (
        <div className="aside">
          <span>Put aside</span>
          <b>{kept.cash > 0 ? `They pay ${money(kept.cash)}` : kept.cash < 0 ? `We pay ${money(-kept.cash)}` : 'Even swap'}</b>
          <button className="drop" onClick={reg.drop}>Drop</button>
          <button className="back" onClick={reg.bringBack}>Bring back</button>
        </div>
      ) : idle ? <div className="cash idle" /> : <CashBlock d={d} s={s} me={me} status={cost ? status : ''} onTap={() => reg.change((x) => focus(x, 'cash'))} />}

      {strip}
      <Keypad onKey={type} />
      {pay}

      {tape && amounts(d, tape.side).length > 0 && <Tape side={tape.side} naming={tape.naming} reg={reg} onClose={() => setTape(null)} />}
    </main>
  )
}

/** What the cards on the register are worth altogether: shown on the tab while adding from stock. */
export const outTotal = (d: Draft): number => (amounts(d, 'out').some((a) => a.picked) ? sums(d).out : 0)
