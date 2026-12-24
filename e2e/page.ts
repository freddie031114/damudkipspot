/**
 * Runs inside the app's own page during a test. rig.mjs loads it with import('/e2e/page.ts'), so it
 * shares the app's sign-in, Firestore connection and offline cache. Nothing in src imports it, so it
 * can never be part of a real build.
 */
import { GoogleAuthProvider, signInWithCredential } from 'firebase/auth'
import { waitForPendingWrites } from 'firebase/firestore'
import { firestoreSource } from '../src/data/firestoreSource'
import type { RawData, WriteOp } from '../src/domain/records'
import { auth, db } from '../src/lib/firebase'

const source = firestoreSource(db!)
let data: RawData | null = null
const errors: string[] = []

/** Signs in with Google, minus the popup: the Auth emulator believes whatever these claims say. */
export async function signIn(email: string) {
  await signInWithCredential(auth!, GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true })))
}

/** What this device holds right now, as the app's own data source reports it. */
export async function state() {
  await auth!.authStateReady()
  await new Promise<void>((first) => {
    if (data) return first()
    source.subscribe((d) => { data = d; first() }, (e) => { errors.push(e.message); first() })
  })
  return { data, errors }
}

/** Saves the way the app does. Not awaited: offline, the promise only settles once the signal is back. */
export function write(ops: WriteOp[]) {
  source.commit(ops).catch((e: Error) => errors.push(e.message))
}

/** Resolves when the server has answered every write made so far, including ones from before a reload. */
export const synced = () => waitForPendingWrites(db!)
