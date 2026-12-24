import { useState } from 'react'
import { amounts, dropAmount, nameCard, type Side } from '../domain/draft'
import { money } from '../domain/money'
import { Sheet } from './Sheet'
import type { Register } from './useRegister'

/** Every amount on one side. A card coming in can be named, which puts it on the stock list. */
export function Tape({ side, reg, naming, onClose }: { side: Side; reg: Register; naming?: boolean; onClose: () => void }) {
  const list = amounts(reg.d, side)
  const [names, setNames] = useState(() => list.map((a) => a.name ?? ''))
  const rename = (i: number, name: string) => {
    setNames((n) => n.with(i, name))
    reg.change((d) => nameCard(d, i, name))
  }
  const remove = (i: number) => {
    reg.change((d) => dropAmount(d, side, i))
    setNames((n) => n.filter((_, k) => k !== i))
    if (list.length === 1) onClose()
  }
  return (
    <Sheet title={side === 'out' ? 'Cards going out' : 'Cards coming in'} onClose={onClose}
      footer={<div className="pay n1"><button onClick={onClose}>Done</button></div>}>
      <ul className="amounts">
        {list.map((a, i) => (
          <li key={i}>
            {side === 'in'
              ? <input value={names[i] ?? ''} placeholder="Name it to add it to stock" aria-label={`Name for the ${money(a.cents)} card`}
                  autoCapitalize="none" autoCorrect="off" autoFocus={naming && i === list.length - 1} enterKeyHint="done"
                  onChange={(e) => rename(i, e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onClose() }} />
              : <span>{a.picked?.name ?? 'Card'}</span>}
            <b>{money(a.cents)}</b>
            <button onClick={() => remove(i)} aria-label={`Remove the ${money(a.cents)} card`}>Remove</button>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}
