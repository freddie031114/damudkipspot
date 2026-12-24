import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, setPersistence, browserLocalPersistence } from 'firebase/auth'
import { connectFirestoreEmulator, initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore'

const env = import.meta.env

/** Test rig only (e2e/rig.mjs): the ports of local emulators, "auth,firestore". A production build drops all of it. */
const emulator = import.meta.env.DEV && import.meta.env.VITE_EMULATOR ? String(import.meta.env.VITE_EMULATOR).split(',').map(Number) : null

export const firebaseConfig = emulator ? { apiKey: 'demo', authDomain: 'demo', projectId: 'demo-damudkipspot', appId: 'demo' } : {
  apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: env.VITE_FIREBASE_APP_ID as string | undefined,
}

/** Names of required settings that are missing, so the UI can say exactly what to add. */
export const missingFirebaseConfig = (['apiKey', 'authDomain', 'projectId', 'appId'] as const).filter(
  (k) => !firebaseConfig[k],
)

export const firebaseReady = missingFirebaseConfig.length === 0

const app = firebaseReady ? initializeApp(firebaseConfig) : null

export const auth = app ? getAuth(app) : null
if (emulator && auth) connectAuthEmulator(auth, `http://127.0.0.1:${emulator[0]}`, { disableWarnings: true })
if (auth) void setPersistence(auth, browserLocalPersistence)

// Local cache + queued offline writes. Multi-tab so two tabs on one laptop don't conflict.
export const db = app
  ? initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      ignoreUndefinedProperties: true,
    })
  : null
if (emulator && db) connectFirestoreEmulator(db, '127.0.0.1', emulator[1]!)
