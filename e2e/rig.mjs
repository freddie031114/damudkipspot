/**
 * The real app against real Firebase emulators, on pretend phones and laptops.
 *
 *   const rig = await startRig()              // production's rules; { rules: 'repo' } for firestore.rules
 *   const phone = await rig.phone('p1')       // signed in, "Using as" already chosen
 *   await phone.page.getByRole(…).tap()       // a normal Playwright page
 *   await phone.offline(true)
 *   await rig.read('sales')                   // what the server really has
 *   await rig.stop()
 *
 * To click around by hand: node e2e/rig.mjs [live|repo]
 * Needs `npm ci` here and in rules-tests, Java, and Playwright.
 */
import { spawn } from 'node:child_process'
import { cpSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer as listen } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const PROJECT = 'demo-damudkipspot' // the "demo-" prefix stops the emulators from ever calling a real project
const RULES = { live: 'rules-tests/live.rules', repo: 'firestore.rules' }

/** Waits until `test` returns something truthy, and returns it. */
export async function until(what, test, ms = 20_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
    const got = await test()
    if (got) return got
  }
  throw new Error(`Gave up after ${ms / 1000}s waiting for: ${what}`)
}

async function freePorts(n) {
  const open = await Promise.all(Array.from({ length: n }, () => new Promise((ok) => { const s = listen().listen(0, '127.0.0.1', () => ok(s)) })))
  const ports = open.map((s) => s.address().port)
  await Promise.all(open.map((s) => new Promise((ok) => s.close(ok))))
  return ports
}

async function startEmulators(rules, dir) {
  const [auth, firestore, websocketPort, hub, logging] = await freePorts(5)
  const at = (port) => ({ host: '127.0.0.1', port })
  cpSync(join(ROOT, RULES[rules]), join(dir, 'firestore.rules'))
  writeFileSync(join(dir, 'firebase.json'), JSON.stringify({
    firestore: { rules: 'firestore.rules' },
    emulators: { auth: at(auth), firestore: { ...at(firestore), websocketPort }, hub: at(hub), logging: at(logging), ui: { enabled: false } },
  }))
  const log = join(dir, 'emulators.log')
  const out = openSync(log, 'w')
  const child = spawn(join(ROOT, 'rules-tests/node_modules/.bin/firebase'), ['emulators:start', '--only', 'auth,firestore', '--project', PROJECT], { cwd: dir, stdio: ['ignore', out, out] })
  const gone = new Promise((ok) => child.once('exit', ok))
  const up = (port) => fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false)
  await until('the emulators to start', async () => {
    if (child.exitCode !== null) throw new Error(`The emulators did not start:\n${readFileSync(log, 'utf8')}`)
    return (await up(auth)) && (await up(firestore))
  }, 120_000) // the first run downloads them
  const kill = () => child.kill('SIGINT') // firebase-tools then stops the emulators it started
  process.once('exit', kill)
  return { auth, firestore, stop: async () => { process.off('exit', kill); kill(); await gone } }
}

// ---------- reading and writing the emulator with admin rights ----------

const encode = (v) =>
  v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'string' ? { stringValue: v }
  : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: `${v}` } : { doubleValue: v })
  : Array.isArray(v) ? { arrayValue: { values: v.map(encode) } } : { mapValue: { fields: encodeAll(v) } }
const encodeAll = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, encode(v)]))
const decode = (v) =>
  'integerValue' in v ? Number(v.integerValue) : 'arrayValue' in v ? (v.arrayValue.values ?? []).map(decode)
  : 'mapValue' in v ? decodeAll(v.mapValue.fields) : Object.values(v)[0]
const decodeAll = (fields = {}) => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, decode(v)]))

function admin(port) {
  const docs = `projects/${PROJECT}/databases/(default)/documents`
  const call = async (path, init) => {
    const r = await fetch(`http://127.0.0.1:${port}/v1/${docs}${path}`, { ...init, headers: { Authorization: 'Bearer owner' } })
    if (!r.ok) throw new Error(`${path}: ${await r.text()}`)
    return r.json()
  }
  return {
    /** Every document in a collection, in id order. */
    async read(collection) {
      const found = []
      let token = ''
      do {
        const page = await call(`/${collection}?pageSize=300&pageToken=${token}`)
        found.push(...(page.documents ?? []).map((d) => decodeAll(d.fields)))
        token = page.nextPageToken ?? ''
      } while (token)
      return found
    },
    /** Saves the same { collection, id, data, merge } operations the app makes, with the rules off. */
    seed: (ops) => call(':commit', {
      method: 'POST',
      body: JSON.stringify({ writes: ops.map((o) => ({
        update: { name: `${docs}/${o.collection}/${o.id}`, fields: encodeAll(o.data) },
        ...(o.merge ? { updateMask: { fieldPaths: Object.keys(o.data) } } : {}),
      })) }),
    }),
  }
}

// ---------- the rig ----------

export async function startRig({ rules = 'live', headless = true } = {}) {
  const { chromium, devices } = createRequire(import.meta.url)('playwright')
  const dir = mkdtempSync(join(tmpdir(), 'rig-'))
  const emulators = await startEmulators(rules, dir)
  process.env.VITE_EMULATOR = `${emulators.auth},${emulators.firestore}` // read by src/lib/firebase.ts
  const [port] = await freePorts(1)
  const vite = await createServer({
    root: ROOT,
    cacheDir: join(dir, 'vite'), // not shared with a normal `npm run dev`
    logLevel: 'error',
    server: { host: '127.0.0.1', port, strictPort: true, hmr: false, watch: null }, // edits to src cannot disturb a running test
    optimizeDeps: { entries: ['index.html', 'e2e/page.ts'] },
  })
  await vite.listen()
  const url = `http://127.0.0.1:${port}`
  // Nothing outside this machine is reachable, so a test can never touch the real project.
  const browser = await chromium.launch({ headless, args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] })

  /** Opens the app on a new device, signed in to the approved account, used by Freddie (p1) or Ferrell (p2). */
  async function open(device, person) {
    const context = await browser.newContext({
      ...device,
      storageState: { cookies: [], origins: [{ origin: url, localStorage: [{ name: 'damudkipspot.actingProfile', value: person }] }] }, // src/lib/profile.tsx
    })
    const page = await context.newPage()
    await page.goto(url)
    const call = (fn, arg) => page.evaluate(async ([fn, arg]) => (await import('/e2e/page.ts'))[fn](arg), [fn, arg])
    await call('signIn', 'damudkipspot@gmail.com')
    return {
      page, context,
      state: () => call('state'),
      write: (ops) => call('write', ops),
      synced: () => call('synced'),
      offline: (yes) => context.setOffline(yes),
    }
  }

  return {
    url,
    ...admin(emulators.firestore),
    phone: (person) => open({ ...devices['Pixel 5'], viewport: { width: 393, height: 740 } }, person),
    laptop: (person) => open({ viewport: { width: 1280, height: 800 } }, person),
    /** Loads one of the app's TypeScript files here, e.g. rules-tests/writes.ts. */
    load: (file) => vite.ssrLoadModule(file),
    async stop() {
      await browser.close()
      await vite.close()
      await emulators.stop()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}
