import { useState } from 'react'
import { useStore } from '../data/store'
import { restoreCard } from '../data/writes'
import { cardName } from '../domain/card'
import { money } from '../domain/money'
import { NAME, PEOPLE, type Person } from '../domain/person'
import { isoDay } from '../domain/date'
import type { Theme } from '../lib/prefs'
import { logCsv, stockCsv } from './backup'
import { download } from './download'
import { Sheet } from './Sheet'

const THEMES: [Theme, string][] = [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']]

interface Props {
  onClose: () => void
  onImport: () => void
  theme: Theme
  onTheme: (t: Theme) => void
  me: Person
  onMe: (p: Person) => void
  email: string
  onSignOut?: () => void
}

/** Everything that is needed once in a while. */
export function More({ onClose, onImport, theme, onTheme, me, onMe, email, onSignOut }: Props) {
  const { raw, stock, log, save } = useStore()
  const [removed, setRemoved] = useState(false)
  const gone = raw.items.filter((i) => i.deletedAt && i.kind !== 'bulk').sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0))
  const day = isoDay(Date.now())

  return (
    <Sheet title={removed ? 'Removed cards' : 'More'} onClose={removed ? () => setRemoved(false) : onClose} tall>
      {removed ? (
        <div className="menu">
          {gone.length === 0 && <p className="say soft">Nothing removed.</p>}
          {gone.map((i) => (
            <button key={i.id} className="del" onClick={() => save((ctx) => restoreCard(ctx, i))}>
              <span>{cardName(i)}, {NAME[i.profileId]}, {money(i.marketPriceCents)}</span><b>Restore</b>
            </button>
          ))}
        </div>
      ) : (
        <div className="menu">
          <button onClick={onImport}>Import the spreadsheet</button>
          <button onClick={() => setRemoved(true)}>Removed cards<span>{gone.length || ''}</span></button>
          <h3>Keep a copy</h3>
          <button onClick={() => download(`stock-${day}.csv`, stockCsv(stock))}>Stock, as a spreadsheet</button>
          <button onClick={() => download(`log-${day}.csv`, logCsv(log))}>Deals and costs, as a spreadsheet</button>
          <button onClick={() => download(`damudkipspot-${day}.json`, JSON.stringify({ exportedAt: new Date().toISOString(), ...raw }, null, 2), 'application/json')}>Everything</button>
          <h3>Screen</h3>
          <div className="seg three" role="group" aria-label="Screen">
            {THEMES.map(([t, label]) => <button key={t} aria-pressed={theme === t} onClick={() => onTheme(t)}>{label}</button>)}
          </div>
          <h3>This phone is</h3>
          <div className="seg" role="group" aria-label="This phone is">
            {PEOPLE.map((p) => <button key={p} aria-pressed={me === p} onClick={() => onMe(p)}>{NAME[p]}</button>)}
          </div>
          <h3>{email}</h3>
          {onSignOut && <button onClick={onSignOut}>Sign out</button>}
        </div>
      )}
    </Sheet>
  )
}
