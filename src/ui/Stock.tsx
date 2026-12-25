import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useStore } from '../data/store'
import { editCard, type CardEdit } from '../data/writes'
import type { StockRow } from '../domain/books'
import { cardDetail, cardName, cardText } from '../domain/card'
import { amounts, dropAmount, pickCard, takenCounts, type Draft } from '../domain/draft'
import { searchStock } from '../domain/find'
import { money, parseMoney } from '../domain/money'
import { NAME, PEOPLE, type Person } from '../domain/person'
import { CardSheet } from './CardSheet'
import { bare } from './format'
import { Icon } from './Icon'
import type { Register } from './useRegister'

const pick = (d: Draft, r: StockRow) => pickCard(d, { itemId: r.item.id, owner: r.owner, name: cardName(r.item), price: r.sticker, worth: r.worth })

/** Takes the last copy of a card back off the register. */
const unpick = (d: Draft, itemId: string): Draft => {
  const i = amounts(d, 'out').map((a) => a.picked?.itemId).lastIndexOf(itemId)
  return i < 0 ? d : dropAmount(d, 'out', i)
}

const prices = (r: StockRow) => (r.qty > 1 ? `${r.qty} at ${bare(r.worth)}` : bare(r.worth))

interface Props {
  reg: Register
  query: string
  onQuery: (q: string) => void
  whose: Person | 'both'
  onWhose: (who: Person | 'both') => void
  /** Finding a card for the deal: tapping a row takes it, and what it is worth stays hidden. */
  picking: boolean
  onPicked: () => void
  /** A laptop gets columns that can be typed into. */
  wide: boolean
  onImport: () => void
}

export function Stock({ reg, query, onQuery, whose, onWhose, picking, onPicked, wide, onImport }: Props) {
  const { stock, ready } = useStore()
  const [card, setCard] = useState<{ row?: StockRow } | null>(null)
  const found = useMemo(() => searchStock(stock, query), [stock, query])
  // Sold-out cards only show when looked for.
  const rows = (query ? found : found.filter((r) => r.qty > 0)).filter((r) => whose === 'both' || r.owner === whose)
  const taken = takenCounts(reg.d)

  const put = (r: StockRow) => reg.change((d) => ((takenCounts(d).get(r.item.id) ?? 0) >= r.qty ? unpick(d, r.item.id) : pick(d, r)))

  const header = (
    <>
      <nav className="who" aria-label="Whose stock">
        <div className="whose">
          <button aria-pressed={whose === 'both'} onClick={() => onWhose('both')}>Both</button>
          {PEOPLE.map((p) => <button key={p} aria-pressed={whose === p} onClick={() => onWhose(p)}>{NAME[p]}</button>)}
        </div>
        <div className="side">{!picking && <button onClick={() => setCard({})}><Icon name="plus" />Add card</button>}</div>
      </nav>
      <div className="find">
        <Icon name="search" />
        <input type="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder="Search" aria-label="Search stock"
          autoFocus={picking} autoCapitalize="none" autoCorrect="off" enterKeyHint="search" />
      </div>
    </>
  )
  const nothing = !ready ? <p className="empty">Loading</p>
    : stock.length === 0 ? (
      <div className="empty">
        <p>No cards on the list yet.</p>
        <button onClick={onImport}>Import the spreadsheet</button>
        <button onClick={() => setCard({})}>Add a card</button>
      </div>
    )
    : rows.length === 0 ? <p className="empty">Nothing matches.</p> : null
  const sheet = card && <CardSheet row={card.row} onClose={() => setCard(null)} />

  if (wide && !picking) return <Ledger rows={rows} header={header} nothing={nothing} sheet={sheet} taken={taken} put={put} onOpen={(row) => setCard({ row })} />

  return (
    <main className="stock" aria-label="Stock">
      {header}
      <div className="shead" aria-hidden="true">
        <div><span>Card</span><span>{picking ? '' : 'Worth'}</span><span>Sticker</span></div>
        <span>{picking ? '' : 'Out'}</span>
      </div>
      <ul className="list">
        {nothing}
        {rows.map((r) => {
          const n = taken.get(r.item.id) ?? 0
          const inner = (
            <>
              <span className="what">
                <b>{r.item.name}</b>
                <span className="meta">
                  {cardDetail(r.item) && <span className="grade">{cardDetail(r.item)}</span>}
                  {r.item.cardNumber && <span className="num">{r.item.cardNumber}</span>}
                  {(whose === 'both' || r.qty === 0) && <span className="owner">{r.qty === 0 ? 'Sold' : NAME[r.owner]}</span>}
                </span>
              </span>
              <span className="prices">
                <span>{picking ? '' : prices(r)}</span>
                <span className="sticker">{bare(r.sticker)}</span>
              </span>
            </>
          )
          const label = `${cardName(r.item)}, ${money(r.sticker)}`
          return picking ? (
            <li key={r.item.id} className={r.qty === 0 ? 'row sold' : 'row'} style={{ gridTemplateColumns: '1fr' }}>
              <button className="pickrow" disabled={r.qty <= n} aria-label={label} onClick={() => { reg.change((d) => pick(d, r)); onPicked() }}>{inner}</button>
            </li>
          ) : (
            <li key={r.item.id} className={r.qty === 0 ? 'row sold' : 'row'}>
              <button className="pickrow" aria-label={`Edit ${label}`} onClick={() => setCard({ row: r })}>{inner}</button>
              <button className={n > 0 ? 'put dealt' : 'put'} disabled={r.qty === 0} onClick={() => put(r)}
                aria-label={n > 0 ? `${n} of ${cardName(r.item)} in the deal` : `Put ${cardName(r.item)} in the deal`}>
                {n > 0 ? n : <Icon name="plus" />}
              </button>
            </li>
          )
        })}
      </ul>
      {sheet}
    </main>
  )
}

// ---------- the laptop's version ----------

type Column = 'name' | 'qty' | 'worth' | 'sticker'
type Sort = Column | 'owner' | null

const sorters: Record<Exclude<Sort, null>, (a: StockRow, b: StockRow) => number> = {
  name: (a, b) => cardName(a.item).localeCompare(cardName(b.item)),
  owner: (a, b) => a.owner.localeCompare(b.owner),
  qty: (a, b) => b.qty - a.qty,
  worth: (a, b) => b.worth - a.worth,
  sticker: (a, b) => b.sticker - a.sticker,
}

function Ledger({ rows, header, nothing, sheet, taken, put, onOpen }: {
  rows: StockRow[]; header: React.ReactNode; nothing: React.ReactNode; sheet: React.ReactNode
  taken: Map<string, number>; put: (r: StockRow) => void; onOpen: (r: StockRow) => void
}) {
  const [sort, setSort] = useState<Sort>(null)
  const { save } = useStore()
  const [error, setError] = useState('')
  const shown = sort ? [...rows].sort(sorters[sort]) : rows

  const change = (r: StockRow, edit: CardEdit) => {
    setError('')
    try {
      save((ctx) => editCard(ctx, r, edit))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const head = (key: Exclude<Sort, null>, label: string, cls?: string) => (
    <th className={cls} aria-sort={sort === key ? 'descending' : undefined}><button onClick={() => setSort(sort === key ? null : key)}>{label}</button></th>
  )

  return (
    <main className="stock wide" aria-label="Stock">
      {header}
      <div className="ledger-wrap">
        {error && <p className="say bad" role="alert">{error}</p>}
        {nothing}
        {shown.length > 0 && (
          <table className="ledger">
            <thead>
              <tr>
                {head('name', 'Card')}
                <th style={{ width: 80 }}>Number</th>
                <th style={{ width: 94 }}>Grade</th>
                <th style={{ width: 72 }} aria-sort={sort === 'owner' ? 'descending' : undefined}><button onClick={() => setSort(sort === 'owner' ? null : 'owner')}>Whose</button></th>
                <th className="r" style={{ width: 44 }} aria-sort={sort === 'qty' ? 'descending' : undefined}><button onClick={() => setSort(sort === 'qty' ? null : 'qty')}>Qty</button></th>
                <th className="r" style={{ width: 70 }} aria-sort={sort === 'worth' ? 'descending' : undefined}><button onClick={() => setSort(sort === 'worth' ? null : 'worth')}>Worth</button></th>
                <th className="r" style={{ width: 80 }} aria-sort={sort === 'sticker' ? 'descending' : undefined}><button onClick={() => setSort(sort === 'sticker' ? null : 'sticker')}>Sticker</button></th>
                <th className="c" style={{ width: 48 }}>Out</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const n = taken.get(r.item.id) ?? 0
                const name = cardName(r.item)
                return (
                  <tr key={r.item.id} className={r.qty === 0 ? 'sold' : undefined}>
                    <Edit column="name" label={`${name} text`} show={r.item.name} start={cardText(r.item)} onSave={(t) => change(r, { text: t })} />
                    <td>{r.item.cardNumber}</td>
                    <td>{cardDetail(r.item)}</td>
                    <td><button onClick={() => onOpen(r)} aria-label={`Open ${name}`}>{NAME[r.owner]}</button></td>
                    <Edit column="qty" className="r" label={`${name} quantity`} show={String(r.qty)} start={String(r.qty)}
                      onSave={(t) => { const q = Number(t); if (t.trim() !== '' && Number.isInteger(q) && q >= 0) change(r, { qty: q }) }} />
                    <Edit column="worth" className="r" label={`${name} worth`} show={bare(r.worth)} start={bare(r.worth)}
                      onSave={(t) => { const c = parseMoney(t); if (c !== null && c >= 0) change(r, { worthCents: c }) }} />
                    <Edit column="sticker" className="r s" label={`${name} sticker`} show={bare(r.sticker)} start={bare(r.sticker)}
                      onSave={(t) => { const c = t.trim() === '' ? null : parseMoney(t); if (t.trim() === '' || (c !== null && c >= 0)) change(r, { stickerCents: c }) }} />
                    <td className="c">
                      <button className={n > 0 ? 'put dealt' : 'put'} disabled={r.qty === 0} onClick={() => put(r)}
                        aria-label={n > 0 ? `${n} of ${name} in the deal` : `Put ${name} in the deal`}>{n > 0 ? n : <Icon name="plus" />}</button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
      {sheet}
    </main>
  )
}

/** A cell that turns into a box when clicked. Enter saves and goes down a row, Escape puts it back. */
function Edit({ column, label, show, start, className, onSave }: { column: Column; label: string; show: string; start: string; className?: string; onSave: (text: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(start)
  // What the box held when it was opened. A card sold meanwhile must not be put back by clicking away.
  const opened = useRef<string | null>(null)
  const open = () => { opened.current = start; setText(start); setEditing(true) }
  const close = () => { const was = opened.current; opened.current = null; setEditing(false); return was }
  const finish = () => { const was = close(); if (was !== null && text !== was) onSave(text) }
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') { e.stopPropagation(); close() }
    if (e.key !== 'Enter') return
    e.preventDefault()
    const row = e.currentTarget.closest('tr')?.[e.shiftKey ? 'previousElementSibling' : 'nextElementSibling']
    finish()
    setTimeout(() => row?.querySelector<HTMLButtonElement>(`[data-col="${column}"]`)?.click())
  }
  return (
    <td className={`edit ${className ?? ''}`}>
      {editing
        ? <input autoFocus value={text} onChange={(e) => setText(e.target.value)} onBlur={finish} onKeyDown={key} aria-label={label} onFocus={(e) => e.currentTarget.select()} />
        : <button data-col={column} onClick={open} aria-label={`Edit ${label}`}>{show}</button>}
    </td>
  )
}
