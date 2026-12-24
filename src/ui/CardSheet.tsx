import { useState, type FormEvent } from 'react'
import { useStore } from '../data/store'
import { addCard, editCard, removeCard } from '../data/writes'
import type { StockRow } from '../domain/books'
import { cardText } from '../domain/card'
import { money, parseMoney } from '../domain/money'
import { NAME, PEOPLE, type Person } from '../domain/person'
import { effectiveSticker } from '../domain/sticker'
import { bare } from './format'
import { Sheet } from './Sheet'

/** Adds a card, or changes one. A card is one line of text, the way it is written in the spreadsheet. */
export function CardSheet({ row, onClose }: { row?: StockRow; onClose: () => void }) {
  const { me, save, raw } = useStore()
  const first = row ? cardText(row.item) : ''
  const [text, setText] = useState(first)
  const [worth, setWorth] = useState(row ? bare(row.worth) : '')
  const [sticker, setSticker] = useState(row?.item.stickerOverrideCents != null ? bare(row.item.stickerOverrideCents) : '')
  const [qty, setQty] = useState(String(row?.qty ?? 1))
  const [owner, setOwner] = useState<Person>(row?.owner ?? me)
  const [error, setError] = useState('')

  const worthCents = parseMoney(worth)
  const pricing = raw.profiles.find((p) => p.id === owner)?.settings
  const usual = worthCents === null ? null : effectiveSticker({ marketPriceCents: worthCents }, pricing?.multiplierPermille, pricing?.rounding)

  /** Saves and closes. `fromBulk` is only asked when adding. */
  const done = (fromBulk = false) => {
    setError('')
    if (!text.trim()) return setError('Give the card a name')
    if (worthCents === null || worthCents < 0) return setError('Enter what it is worth')
    const stickerCents = sticker.trim() === '' ? null : parseMoney(sticker)
    if (sticker.trim() !== '' && (stickerCents === null || stickerCents < 0)) return setError('Enter the sticker price, or leave it empty')
    const n = Number(qty)
    if (!Number.isInteger(n) || n < (row ? 0 : 1)) return setError('How many must be a whole number')
    try {
      save((ctx) => (row
        ? editCard(ctx, row, { text: text === first ? undefined : text, owner, worthCents, stickerCents, qty: n })
        : addCard(ctx, { text, owner, worthCents, qty: n, stickerCents }, fromBulk)))
      onClose()
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const submit = (e: FormEvent) => { e.preventDefault(); done() }

  return (
    <Sheet title={row ? 'Card' : 'Add card'} onClose={onClose} tall
      footer={row ? (
        <div className="pay two-keys">
          <button className="outline" onClick={() => { save((ctx) => removeCard(ctx, row.item)); onClose() }}>Delete</button>
          <button onClick={() => done()}>Save</button>
        </div>
      ) : (
        <div className="pay two-keys">
          <button onClick={() => done()}>Add</button>
          <button onClick={() => done(true)} title="Already counted in bulk: move it onto the list">Add from bulk</button>
        </div>
      )}>
      <form onSubmit={submit}>
        <label className="field text">
          <span>Card</span>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="gengar 284/217 lp" autoFocus={!row} autoCapitalize="none" autoCorrect="off" enterKeyHint="next" />
        </label>
        <label className="field">
          <span>Worth</span>
          <input value={worth} onChange={(e) => setWorth(e.target.value)} inputMode="decimal" placeholder="0" enterKeyHint="next" />
        </label>
        <label className="field">
          <span>Sticker</span>
          <input value={sticker} onChange={(e) => setSticker(e.target.value)} inputMode="decimal" placeholder={usual === null ? '' : bare(usual)} enterKeyHint="next" />
        </label>
        <label className="field">
          <span>How many</span>
          <input value={qty} onChange={(e) => setQty(e.target.value)} inputMode="numeric" enterKeyHint="done" />
        </label>
        <div className="seg" role="group" aria-label="Whose card">
          {PEOPLE.map((p) => <button type="button" key={p} aria-pressed={owner === p} onClick={() => setOwner(p)}>{NAME[p]}</button>)}
        </div>
        {error && <p className="say bad" role="alert">{error}</p>}
        {row && <p className="say soft">{row.qty === 0 ? 'Sold out.' : `${row.qty} on hand, ${money(row.worth * row.qty)} worth.`}</p>}
        <button type="submit" className="sr" tabIndex={-1}>Save</button>
      </form>
    </Sheet>
  )
}
