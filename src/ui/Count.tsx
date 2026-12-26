import { useEffect, useState } from 'react'
import { useStore } from '../data/store'
import { count } from '../data/writes'
import { amounts, countNotes, freshDraft, press, type Key } from '../domain/draft'
import { money } from '../domain/money'
import { NAME, PEOPLE, type Person } from '../domain/person'
import { useBack } from '../lib/back'
import { figureCap, fitFigure } from './fit'
import { bare } from './format'
import { Keypad } from './Keypad'
import { potOf, type Countable } from './Totals'

const TITLE: Record<Countable, string> = { cash: 'Cash', bank: 'Bank', bulk: 'Bulk' }
const NOTES = [100, 50, 20, 10, 5]

/**
 * Checks a figure against the real thing: the notes in the tin, the bank app, the bulk box. It never
 * changes what happened, only what we start from. When the money is over or short, the difference can
 * be logged as the deal nobody wrote down.
 */
export function Count({ pot, who: first, onClose, onMissed }: { pot: Countable; who: Person; onClose: () => void; onMissed: (cents: number, who: Person) => void }) {
  const { balances, save, ready, sync } = useStore()
  const [who, setWho] = useState<Person | 'both'>(first)
  const [d, setDraft] = useState(() => freshDraft())
  useBack(true, onClose)

  const list = amounts(d, 'out')
  const should = potOf(balances, pot, who)
  const counted = list.reduce((n, a) => n + a.cents, 0)
  const typed = ready && list.length > 0 // nothing to set it against until the books are read
  const diff = counted - should
  const type = (k: Key) => setDraft((x) => press(x, k))

  const set = () => {
    if (!typed) return
    save((ctx) => count(ctx, who, pot, counted, balances[pot]))
    onClose()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (/^[0-9.]$/.test(e.key)) type(e.key as Key)
      else if (e.key === '+') type('+')
      else if (e.key === 'Backspace') type('back')
      else if (e.key === 'Escape') onClose()
      else if (e.key === 'Enter' && !(e.target as HTMLElement).closest('button')) set()
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  const figure = bare(Math.abs(diff))
  return (
    <>
      <div className="sheet-bg" onClick={onClose} />
      <div className="count" role="dialog" aria-modal="true" aria-label={`Count ${TITLE[pot].toLowerCase()}`}>
        <main className="deal">
          <nav className="who" aria-label="Whose">
            <div className="whose">
              {PEOPLE.map((p) => <button key={p} aria-pressed={who === p} onClick={() => setWho(p)}>{NAME[p]}</button>)}
              <button aria-pressed={who === 'both'} onClick={() => setWho('both')}>Both</button>
            </div>
            <div className="side"><button onClick={onClose}>Cancel</button></div>
          </nav>
          <div className="line solo">
            {/* Without signal the other phone's deals may not be in this figure yet. */}
            <span className="lab"><b>{TITLE[pot]} should be</b>{sync.offline && <span>offline</span>}</span>
            <span className="amt">{ready ? <>{should < 0 && '−'}<i>$</i>{bare(should)}</> : '…'}</span>
          </div>
          <div className={list.length > 1 ? 'line on' : 'line on solo'}>
            <span className="lab"><b>Counted</b></span>
            {list.length > 1 && (
              <span className="tape">
                {list.map((a, i) => <span key={i}>{i > 0 && '+ '}{d.typing !== '' && i === list.length - 1 ? <b>{bare(a.cents)}</b> : bare(a.cents)}</span>).reverse()}
              </span>
            )}
            <span className="amt">{typed && <><i>$</i>{bare(counted)}</>}</span>
          </div>
          {typed ? (
            <div className="cash">
              <span className="lab">{diff > 0 ? 'Over' : diff < 0 ? 'Short' : 'Matches'}</span>
              <span className="note" />
              <span className="fig" style={fitFigure(figure, Math.min(innerWidth, 420) - 56, figureCap())}><i>$</i>{figure}</span>
            </div>
          ) : <div className="cash idle" />}
          {pot === 'cash' ? (
            <div className="strip notes" role="group" aria-label="Count notes">
              {NOTES.map((n) => <button key={n} onClick={() => setDraft((x) => countNotes(x, n))}>×{n}</button>)}
            </div>
          ) : <div className="strip"><p>{pot === 'bank' ? 'What the bank app says' : 'What the box is worth'}</p></div>}
          <Keypad onKey={type} last="Clear" onLast={() => setDraft(freshDraft())} />
          <div className={typed ? (pot !== 'bulk' && diff !== 0 ? 'pay two-keys' : 'pay n1') : 'pay n1 idle'}>
            {typed && pot !== 'bulk' && diff !== 0 && <button className="outline" onClick={() => onMissed(diff, who === 'both' ? first : who)}>Log missed deal</button>}
            <button disabled={!typed} onClick={set}>{typed ? (diff === 0 ? 'Matches. Done' : `Set ${TITLE[pot].toLowerCase()} to ${money(counted)}`) : `Set ${TITLE[pot].toLowerCase()}`}</button>
          </div>
        </main>
      </div>
    </>
  )
}
