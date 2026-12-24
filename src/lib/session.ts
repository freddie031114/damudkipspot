import { useEffect, useState } from 'react'
import type { Source } from '../data/source'

export type Session =
  | { state: 'starting' }
  | { state: 'signed-out' }
  | { state: 'signed-in'; email: string; source: Source }
  | { state: 'not-set-up'; missing: string[] }

const KEY = 'damudkipspot.signedIn'
/** Signed in last time, so the register can open before Firebase has loaded. */
export const wasSignedIn = (): boolean => localStorage.getItem(KEY) === '1'

// Firebase is most of the app's weight. It loads after the screen is up.
const firebase = () => import('../lib/firebase')

export function useSession(enabled = true): Session {
  const [session, setSession] = useState<Session>({ state: 'starting' })
  useEffect(() => {
    if (!enabled) return
    let stop = () => {}
    let gone = false
    void firebase().then(async ({ auth, db, missingFirebaseConfig }) => {
      if (gone) return
      if (!auth || !db) return setSession({ state: 'not-set-up', missing: missingFirebaseConfig })
      const [{ onAuthStateChanged }, { firestoreSource }] = await Promise.all([import('firebase/auth'), import('../data/firestoreSource')])
      if (gone) return
      const source = firestoreSource(db)
      stop = onAuthStateChanged(auth, (user) => {
        if (user) localStorage.setItem(KEY, '1')
        else localStorage.removeItem(KEY)
        setSession(user ? { state: 'signed-in', email: user.email ?? '', source } : { state: 'signed-out' })
      })
    })
    return () => { gone = true; stop() }
  }, [enabled])
  return session
}

/** Opens Google's sign-in. Resolves to a sentence for the screen when it did not work, or null. */
export async function signIn(): Promise<string | null> {
  try {
    const [{ auth }, { GoogleAuthProvider, signInWithPopup }] = await Promise.all([firebase(), import('firebase/auth')])
    await signInWithPopup(auth!, new GoogleAuthProvider())
    return null
  } catch (e) {
    const code = (e as { code?: string }).code
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return null
    if (code === 'auth/popup-blocked') return 'Your browser blocked the Google window. Allow pop-ups for this site and try again.'
    if (code === 'auth/network-request-failed') return 'No connection. The first sign-in needs one.'
    return 'That did not work. Try again.'
  }
}

export async function signOut(): Promise<void> {
  const [{ auth }, m] = await Promise.all([firebase(), import('firebase/auth')])
  await m.signOut(auth!)
}
