import { useEffect, useState } from 'react'
import type { Source } from './data/source'
import { StoreProvider, useStore } from './data/store'
import { missedDeal } from './domain/draft'
import { money } from './domain/money'
import type { Person } from './domain/person'
import { useBack } from './lib/back'
import { useMedia } from './lib/media'
import { usePerson, useTheme, type Theme } from './lib/prefs'
import { signOut, useSession, wasSignedIn } from './lib/session'
import { Count } from './ui/Count'
import { clock } from './ui/format'
import { Deal, outTotal } from './ui/Deal'
import { Icon } from './ui/Icon'
import { Import } from './ui/Import'
import { More } from './ui/More'
import { PickPerson, SetupNeeded, SignIn, Splash } from './ui/SignIn'
import { Stock } from './ui/Stock'
import { Totals, type Countable } from './ui/Totals'
import { useRegister } from './ui/useRegister'

// `/?demo` runs on sample data with no Firebase, in development only. `/?demo=empty` starts with nothing.
const DEMO = import.meta.env.DEV ? new URLSearchParams(location.search).get('demo') : null

function useDemo(): Source | null {
  const [source, setSource] = useState<Source | null>(null)
  useEffect(() => {
    if (import.meta.env.DEV && DEMO !== null) void import('./data/demo').then((m) => setSource(m.demoSource(DEMO === 'empty')))
  }, [])
  return source
}

export function App() {
  const [me, setMe] = usePerson()
  const [theme, setTheme] = useTheme()
  const session = useSession(DEMO === null)
  const demo = useDemo()

  if (DEMO === null) {
    if (session.state === 'not-set-up') return <SetupNeeded missing={session.missing} />
    if (session.state === 'signed-out') return <SignIn />
    // Signed in last time: open straight onto the register while Firebase wakes up.
    if (session.state === 'starting' && !wasSignedIn()) return <Splash />
  }
  if (!me) return <PickPerson onPick={setMe} />

  const signedIn = session.state === 'signed-in' ? session : null
  return (
    <StoreProvider source={DEMO === null ? (signedIn?.source ?? null) : demo} me={me}>
      <Shell me={me} onMe={setMe} theme={theme} onTheme={setTheme} email={DEMO === null ? (signedIn?.email ?? '') : 'Sample data'}
        onSignOut={signedIn ? () => void signOut() : undefined} />
    </StoreProvider>
  )
}

type Tab = 'deal' | 'stock' | 'totals'

function Tab({ icon, label, current, onClick }: { icon: 'deal' | 'stock' | 'totals'; label: string; current: boolean; onClick: () => void }) {
  return (
    <button aria-current={current ? 'page' : undefined} onClick={onClick}>
      <span className="ico"><Icon name={icon} /></span>
      <span>{label}</span>
    </button>
  )
}

interface ShellProps {
  me: Person
  onMe: (p: Person) => void
  theme: Theme
  onTheme: (t: Theme) => void
  email: string
  onSignOut?: () => void
}

function Shell({ me, onMe, theme, onTheme, email, onSignOut }: ShellProps) {
  const reg = useRegister()
  const { last, undo, sync, trouble } = useStore()
  const [tab, setTab] = useState<Tab>('deal')
  const [right, setRight] = useState<'stock' | 'totals'>('stock')
  const [picking, setPicking] = useState(false)
  const [query, setQuery] = useState('')
  const [mine, setMine] = useState<Person | 'both'>('both')
  const [more, setMore] = useState(false)
  const [importing, setImporting] = useState(false)
  const [counting, setCounting] = useState<{ pot: Countable; who: Person } | null>(null)
  const [forget, setForget] = useState(false) // asked once, before the only copy of a refused change is thrown away
  const wide = useMedia('(min-width: 760px) and (min-height: 560px)') // not a phone on its side
  const roomy = useMedia('(min-width: 1360px)') // all three side by side
  const table = useMedia('(min-width: 1000px)') // the pane beside Deal is wide enough for columns

  const go = (t: Tab) => {
    setTab(t)
    setPicking(false)
    setQuery('')
  }
  useBack(!wide && tab !== 'deal', () => go('deal'))

  const find = () => {
    setQuery('')
    setMine('both')
    if (!wide) {
      setPicking(true)
      setTab('stock')
    } else {
      setRight('stock')
      setTimeout(() => document.querySelector<HTMLInputElement>('[aria-label="Search stock"]')?.focus())
    }
  }
  const listed = (who: Person | 'both') => {
    go('stock')
    setRight('stock')
    setMine(who)
  }
  const fix = (id: string) => {
    if (reg.fix(id)) go('deal')
  }

  const stockScreen = (
    <Stock reg={reg} query={query} onQuery={setQuery} whose={mine} onWhose={setMine} picking={picking} onPicked={() => go('deal')} wide={wide && table} onImport={() => setImporting(true)} />
  )
  const totalsScreen = <Totals onCount={(pot, who) => setCounting({ pot, who })} onListed={listed} onMore={() => setMore(true)} onFix={fix} />

  // The last change can be taken back for a few seconds. The Deal screen says so itself for a deal just logged.
  const toast = last && !(last === reg.logged?.change && (wide || tab === 'deal')) ? (
    <div className="toast">
      <span role="status">{last.label}</span>
      <button onClick={() => (last === reg.logged?.change ? reg.undoLogged() : undo(last))}>Undo</button>
    </div>
  ) : null

  const alerts = (
    <>
      {sync.refused.length > 0 && (
        <div className="alert" role="alert">
          <p>
            <b>Not saved:</b> {sync.refused.map((w) => `${w.label} (${clock(w.at)})`).join('; ')}.{' '}
            {sync.refused[0]!.error === 'permission-denied' ? 'The database refused it.' : sync.refused[0]!.error}
          </p>
          <button onClick={() => { setForget(false); sync.refused.forEach(sync.retry) }}>Try again</button>
          <button onClick={() => { if (forget) sync.refused.forEach(sync.discard); setForget(!forget) }}>{forget ? 'Delete for good' : 'Forget it'}</button>
        </div>
      )}
      {trouble && (
        <div className="alert" role="alert">
          <p><b>{trouble === 'not-allowed' ? `${email} is not allowed to see the books.` : `Cannot load: ${trouble}`}</b></p>
          {onSignOut && <button onClick={onSignOut}>Sign out</button>}
        </div>
      )}
    </>
  )

  const overlays = (
    <>
      {counting && (
        <Count pot={counting.pot} who={counting.who} onClose={() => setCounting(null)}
          onMissed={(cents, who) => {
            setCounting(null)
            reg.start({ ...missedDeal(cents, reg.d.rates), whose: who })
            go('deal')
          }} />
      )}
      {more && (
        <More onClose={() => setMore(false)} onImport={() => { setMore(false); setImporting(true) }} theme={theme} onTheme={onTheme}
          me={me} onMe={onMe} email={email} onSignOut={onSignOut} />
      )}
      {importing && <Import onClose={() => setImporting(false)} />}
    </>
  )

  if (wide) {
    return (
      <div className="app">
        {alerts}
        <div className={roomy ? 'desk view' : 'desk two view'}>
          <div className="pane">
            <Deal reg={reg} onFind={find} />
            {toast}
          </div>
          {roomy ? (
            <>
              <div className="pane">{stockScreen}</div>
              <div className="pane">{totalsScreen}</div>
            </>
          ) : (
            <div className="pane">
              {right === 'stock' ? stockScreen : totalsScreen}
              <nav className="tabs mini">
                <Tab icon="stock" label="Stock" current={right === 'stock'} onClick={() => setRight('stock')} />
                <Tab icon="totals" label="Totals" current={right === 'totals'} onClick={() => setRight('totals')} />
              </nav>
            </div>
          )}
        </div>
        {overlays}
      </div>
    )
  }

  const inDeal = outTotal(reg.d)
  return (
    <div className="app">
      {alerts}
      <div className="view">{tab === 'deal' ? <Deal reg={reg} onFind={find} /> : tab === 'stock' ? stockScreen : totalsScreen}</div>
      <div className="foot">
        {toast}
        <nav className="tabs">
          {picking ? <button onClick={() => go('deal')}>Cancel</button> : (
            <>
              <Tab icon="deal" label={tab !== 'deal' && inDeal ? `Deal ${money(inDeal)}` : 'Deal'} current={tab === 'deal'} onClick={() => go('deal')} />
              <Tab icon="stock" label="Stock" current={tab === 'stock'} onClick={() => go('stock')} />
              <Tab icon="totals" label="Totals" current={tab === 'totals'} onClick={() => go('totals')} />
            </>
          )}
        </nav>
      </div>
      {overlays}
    </div>
  )
}
