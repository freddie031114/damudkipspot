import { useState } from 'react'
import { useStore } from '../data/store'
import { importCards } from '../data/writes'
import { money, parseMoney } from '../domain/money'
import { both, NAME, nobody, PEOPLE, type Person } from '../domain/person'
import { checkMessages, type CheckMessage } from '../import/checks'
import { parseTable } from '../import/csv'
import { parseSheetGrid } from '../import/sheet'
import type { ImportRow } from '../import/types'
import { Sheet } from './Sheet'

const usable = (r: ImportRow) => r.include && r.marketCents !== null && r.blocking.length === 0 && r.name.trim() !== ''

/** Reads the two-block Google Sheet the stock was kept in, from a file or pasted straight in. */
export function Import({ onClose }: { onClose: () => void }) {
  const { stock, save } = useStore()
  const [text, setText] = useState('')
  const [filename, setFilename] = useState('pasted')
  const [left, setLeft] = useState<Person>('p2')
  const [rows, setRows] = useState<ImportRow[] | null>(null)
  const [checks, setChecks] = useState<CheckMessage[]>([])
  const [error, setError] = useState('')

  const preview = () => {
    setError('')
    const result = parseSheetGrid(parseTable(text), [left, left === 'p1' ? 'p2' : 'p1'])
    if (result.errors.length) return setError(result.errors.join(' '))
    setRows(result.rows)
    setChecks(checkMessages(result.checks, (p) => NAME[p]))
  }
  const fix = (key: string, change: Partial<ImportRow>) => setRows((list) => list && list.map((r) => (r.key === key ? { ...r, ...change } : r)))

  const ready = rows?.filter(usable) ?? []
  const stuck = rows?.filter((r) => r.blocking.length > 0) ?? []
  const totals = ready.reduce((t, r) => ({ ...t, [r.profileId]: t[r.profileId] + (r.marketCents ?? 0) * r.qty }), nobody())

  const run = () => {
    try {
      save((ctx) => importCards(ctx, ready, filename))
      onClose()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <Sheet title="Import the spreadsheet" onClose={onClose} tall
      footer={rows ? (
        <div className="pay two-keys">
          <button className="outline" onClick={() => setRows(null)}>Back</button>
          <button disabled={ready.length === 0} onClick={run}>Import {ready.length}</button>
        </div>
      ) : (
        <div className="pay n1"><button disabled={!text.trim()} onClick={preview}>Look it over</button></div>
      )}>
      {!rows ? (
        <>
          <p className="say">In Google Sheets: File, Download, Comma-separated values. Then choose that file, or copy the cells and paste them below.</p>
          <label className="field text">
            <span>File</span>
            <input type="file" accept=".csv,.tsv,.txt,text/csv" onChange={async (e) => {
              const file = e.target.files?.[0]
              if (!file) return
              setFilename(file.name)
              setText(await file.text())
              setError('')
            }} />
          </label>
          <label className="field text">
            <span>Or paste</span>
            <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} autoCapitalize="none" autoCorrect="off" />
          </label>
          <p className="say soft">The left block in the sheet belongs to</p>
          <div className="seg" role="group" aria-label="Left block belongs to">
            {PEOPLE.map((p) => <button key={p} aria-pressed={left === p} onClick={() => setLeft(p)}>{NAME[p]}</button>)}
          </div>
        </>
      ) : (
        <>
          {stock.length > 0 && <p className="say bad">You already have {stock.length} cards listed. Importing adds these on top.</p>}
          <p className="say">{PEOPLE.map((p) => `${NAME[p]} ${money(totals[p])}`).join(', ')}. Together {money(both(totals))}.</p>
          {checks.map((c, i) => <p key={i} className={c.ok ? 'say soft' : 'say bad'}>{c.text}</p>)}
          {stuck.length > 0 && <p className="say bad">{stuck.length} need a name or a price before they can come in.</p>}
          <ul className="amounts">
            {[...stuck, ...rows.filter((r) => r.blocking.length === 0)].map((r) => (
              <li key={r.key}>
                <span>
                  <input defaultValue={r.name} aria-label={`Name, ${r.source}`} placeholder="Name"
                    onBlur={(e) => fix(r.key, { name: e.target.value.trim(), blocking: e.target.value.trim() ? r.blocking.filter((b) => b !== 'No name') : r.blocking, include: e.target.value.trim() !== '' && r.marketCents !== null })} />
                  <small>{[NAME[r.profileId], r.cardNumber, r.qty > 1 && `${r.qty} of them`, ...r.blocking, ...r.notes].filter(Boolean).join(', ')}</small>
                </span>
                <input className="price" inputMode="decimal" aria-label={`Worth, ${r.source}`} defaultValue={r.marketCents === null ? '' : money(r.marketCents).slice(1)} placeholder="0"
                  onBlur={(e) => {
                    const cents = parseMoney(e.target.value)
                    if (cents === null || cents < 0) return
                    const blocking = r.blocking.filter((b) => b !== 'No usable market price')
                    fix(r.key, { marketCents: cents, blocking, include: r.name.trim() !== '' && blocking.length === 0 })
                  }} />
                <button aria-pressed={r.include} disabled={r.blocking.length > 0} onClick={() => fix(r.key, { include: !r.include })}>{r.include ? 'In' : 'Skip'}</button>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && <p className="say bad" role="alert">{error}</p>}
    </Sheet>
  )
}
