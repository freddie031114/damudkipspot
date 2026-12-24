import { useState } from 'react'
import { NAME, PEOPLE, type Person } from '../domain/person'
import { signIn } from '../lib/session'

const Name = () => <h1>da<span className="mud">mudkip</span>spot</h1>

export function Splash() {
  return <main className="gate"><div className="mid"><Name /></div></main>
}

export function SignIn() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <main className="gate">
      <div className="mid">
        <Name />
        <p>Cash and stock for the two of us.</p>
        {error && <p className="say bad" role="alert">{error}</p>}
      </div>
      <div className="pay n1">
        <button disabled={busy} onClick={async () => { setBusy(true); setError(''); setError((await signIn()) ?? ''); setBusy(false) }}>Sign in with Google</button>
      </div>
    </main>
  )
}

export function PickPerson({ onPick }: { onPick: (p: Person) => void }) {
  return (
    <main className="halves">
      <h1>Whose phone is this?</h1>
      {PEOPLE.map((p) => <button key={p} onClick={() => onPick(p)}>{NAME[p]}</button>)}
    </main>
  )
}

export function SetupNeeded({ missing }: { missing: string[] }) {
  return (
    <main className="gate">
      <div className="mid">
        <h1>Not set up</h1>
        <p>Add these to the site's environment variables:</p>
        {missing.map((k) => <p key={k}>VITE_FIREBASE_{k.replace(/[A-Z]/g, (c) => '_' + c).toUpperCase()}</p>)}
      </div>
    </main>
  )
}
