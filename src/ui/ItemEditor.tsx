import { useState } from 'react'
import { adjustStock, combineChanges, deleteItems, updateItem } from '../data/changes'
import { useChangeCtx, useStore } from '../data/store'
import { formatAud, parseMoney } from '../domain/money'
import { btnCls, ghostBtn, inputCls, Modal } from './common'
import { nameOf } from './format'

const lbl = 'block text-xs font-medium'

/** Change what a stock item is called, how many there are and what each is worth. */
export function ItemEditor({ itemId, onClose }: { itemId: string; onClose: () => void }) {
  const { rows, apply, notify } = useStore()
  const ctx = useChangeCtx()
  const row = rows.find((r) => r.item.id === itemId)
  const [f, setF] = useState(() => row ? { name: row.item.name, number: row.item.cardNumber, qty: String(row.qty), value: (row.item.marketPriceCents / 100).toFixed(2) } : null)
  if (!row || !f) return null
  const it = row.item
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  function save() {
    try {
      const qty = Number(f!.qty)
      if (!Number.isInteger(qty) || qty < 0) throw new Error('How many must be a whole number, zero or more')
      const value = parseMoney(f!.value)
      if (value === null || value < 0) throw new Error('Enter a valid value')
      const delta = qty - row!.qty
      apply(combineChanges(`Updated ${it.name}`, [
        updateItem(ctx(), it, { name: f!.name.trim(), cardNumber: f!.number.trim(), marketPriceCents: value }),
        delta === 0 ? null : adjustStock(ctx(), it, delta, delta > 0 ? 'found' : 'count correction', 'edited in stock'),
      ]))
      onClose()
    } catch (e) {
      notify((e as Error).message, true)
    }
  }

  return (
    <Modal title="Edit stock" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); save() }} className="grid grid-cols-2 gap-3">
        <label className={`${lbl} col-span-2`}>Name<input className={inputCls} value={f.name} onChange={set('name')} autoFocus /></label>
        <label className={`${lbl} col-span-2`}>Number (optional)<input className={inputCls} value={f.number} onChange={set('number')} /></label>
        <label className={lbl}>How many<input className={inputCls} inputMode="numeric" value={f.qty} onChange={set('qty')} onFocus={(e) => e.currentTarget.select()} /></label>
        <label className={lbl}>Worth each<input className={inputCls} inputMode="decimal" value={f.value} onChange={set('value')} onFocus={(e) => e.currentTarget.select()} /></label>
        <p className="col-span-2 text-sm opacity-70">{nameOf(it.profileId)}'s stock · {Number(f.qty) || 0} × {formatAud(parseMoney(f.value) ?? 0)} = <strong>{formatAud((Number(f.qty) || 0) * (parseMoney(f.value) ?? 0))}</strong></p>
        <div className="col-span-2 flex items-center justify-between gap-2">
          <button type="button" className={ghostBtn} onClick={() => { apply(deleteItems(ctx(), [it])); onClose() }}>Delete</button>
          <button className={btnCls}>Save</button>
        </div>
      </form>
    </Modal>
  )
}
