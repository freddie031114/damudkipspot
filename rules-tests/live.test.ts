/**
 * Sends every write the app makes (writes.ts) to two sets of rules: the ones live in production and
 * the ones in this repo. Both run in the one emulator, as two projects with their own rules and data.
 */
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment, type RulesTestContext, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { setLogLevel } from 'firebase/firestore'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { firestoreSource } from '../src/data/firestoreSource'
import type { Source } from '../src/data/source'
import { appWrites } from './writes'

/** The app's own Firestore source, with the same settings as src/lib/firebase.ts, so writes go out exactly as they do in the app. */
const source = (who: RulesTestContext): Source => firestoreSource(who.firestore({ ignoreUndefinedProperties: true, merge: true }) as never)

setLogLevel('error') // a rejected write is an expected result here, not something to print

describe.each([
  ['live', './live.rules'],
  ['repo', '../firestore.rules'],
] as const)('%s rules', (name, file) => {
  let env: RulesTestEnvironment
  let owner: Source

  beforeAll(async () => {
    env = await initializeTestEnvironment({
      projectId: `demo-${name}-rules`,
      firestore: { rules: readFileSync(new URL(file, import.meta.url), 'utf8') },
    })
    owner = source(env.authenticatedContext('owner', { email: 'damudkipspot@gmail.com', email_verified: true }))
  })
  beforeEach(() => env.clearFirestore())
  afterAll(() => env.cleanup())

  for (const w of appWrites()) {
    it(`accepts: ${w.label}`, async () => {
      expect(w.ops.length).toBeGreaterThan(0)
      await env.withSecurityRulesDisabled((admin) => source(admin).commit(w.given))
      await owner.commit(w.ops)
    })
  }

  it('turns away a stranger', async () => {
    const stranger = source(env.authenticatedContext('x', { email: 'someone@gmail.com', email_verified: true }))
    await expect(stranger.commit(appWrites()[0]!.ops)).rejects.toMatchObject({ code: 'permission-denied' })
  })
})
