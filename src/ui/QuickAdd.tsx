import { useState, type FormEvent } from 'react'
import { createItem } from '../data/changes'
import { useChangeCtx, useStore } from '../data/store'
import type { ProfileId } from '../data/types'
import { parseMoney } from '../domain/money'
import { DEFAULT_NAMES, PROFILE_IDS, useActingProfile } from '../lib/profile'
import { btnCls, ghostBtn, inputCls, Modal } from './common'

const field = 'block text-xs font-medium'

/** Add stock: what it is, how many and what each is worth. */
export function QuickAdd({ onClose }: { onClose: () => void }) {
  const { apply } = useStore()
  const { acting } = useActingProfile()
  const ctx = useChangeCtx()
  const [owner, setOwner] = useState<ProfileId>(acting ?? 'p1')
  const [f, setF] = useState({ name: '', number: '', qty: '1', value: '' })
  const [error, setError] = useState('')
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  function save(e: FormEvent, again: boolean) {
    e.preventDefault()
    try {
      const qty = Number(f.qty)
      if (!Number.isInteger(qty) || qty < 1) throw new Error('How many must be a whole number of at least 1')
      const value = f.value.trim() === '' ? 0 : parseMoney(f.value)
      if (value === null || value < 0) throw new Error('Worth each is not a valid amount')
      apply(createItem(ctx(), { profileId: owner, name: f.name, cardNumber: f.number.trim(), marketPriceCents: value }, { qty, unitCostCents: null, source: 'purchase' }))
      if (again) setF({ name: '', number: '', qty: '1', value: '' })
      else onClose()
      setError('')
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <Modal title="Add stock" onClose={onClose}>
      <form onSubmit={(e) => save(e, false)} className="grid grid-cols-6 gap-3">
        <label className={`${field} col-span-6`}>Name<input className={inputCls} value={f.name} onChange={set('name')} autoFocus placeholder="Charizard" /></label>
        <label className={`${field} col-span-6`}>Number (optional)<input className={inputCls} value={f.number} onChange={set('number')} placeholder="183/165" /></label>
        <label className={`${field} col-span-3`}>How many<input className={inputCls} inputMode="numeric" value={f.qty} onChange={set('qty')} onFocus={(e) => e.currentTarget.select()} /></label>
        <label className={`${field} col-span-3`}>Worth each<input className={inputCls} inputMode="decimal" value={f.value} onChange={set('value')} placeholder="$" /></label>
        <div className="col-span-6 flex items-center justify-between gap-2 text-sm">
          <span className="opacity-70">Whose stock</span>
          <div className="flex gap-1 rounded-xl bg-hover p-1" role="radiogroup" aria-label="Whose stock">
            {PROFILE_IDS.map((p) => (
              <button type="button" key={p} role="radio" aria-checked={owner === p} onClick={() => setOwner(p)} className={`h-8 rounded-lg px-3 text-sm ${owner === p ? 'bg-surface font-semibold shadow-sm' : 'opacity-70'}`}>{DEFAULT_NAMES[p]}</button>
            ))}
          </div>
        </div>
        {error && <p role="alert" className="col-span-6 text-sm text-red-500">{error}</p>}
        <div className="col-span-6 flex justify-end gap-2">
          <button type="button" className={ghostBtn} onClick={(e) => save(e, true)}>Save and add another</button>
          <button className={btnCls}>Save</button>
        </div>
      </form>
    </Modal>
  )
}
