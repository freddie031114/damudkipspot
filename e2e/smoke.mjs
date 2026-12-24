/**
 * Two phones at a show, one without signal. Every write the app makes (rules-tests/writes.ts) goes out
 * through the app's own data source, half from each phone. In the end both must match the server.
 * Then deals are typed on the real screen, and the app is closed and reopened before they can be sent.
 *
 *   node e2e/smoke.mjs         against the rules live in production (rules-tests/live.rules)
 *   node e2e/smoke.mjs repo    against this repo's firestore.rules
 */
import { isDeepStrictEqual as same } from 'node:util'
import { startRig, until } from './rig.mjs'

const rules = process.argv[2] ?? 'live'
const rig = await startRig({ rules })
let failed = 0
const check = (what, ok) => { console.log(ok ? 'ok   ' : 'FAIL ', what); if (!ok) failed++ }

/** Does this data show the effect of all these operations? (The app does not read every collection it writes.) */
const shows = (data, ops) => ops.every((o) => !data[o.collection] ||
  Object.entries(o.data).every(([k, v]) => same(data[o.collection].find((d) => d.id === o.id)?.[k], v)))

try {
  const { appWrites } = await rig.load('/rules-tests/writes.ts')
  const writes = appWrites()
  const [forA, forB] = [0, 1].map((n) => writes.filter((_, i) => i % 2 === n))
  const ops = (list) => list.flatMap((w) => w.ops)
  await rig.seed(writes.flatMap((w) => w.given))

  const a = await rig.phone('p1')
  const b = await rig.phone('p2')
  const collections = Object.keys((await a.state()).data)
  const server = async () => Object.fromEntries(await Promise.all(collections.map(async (c) => [c, await rig.read(c)])))
  const agree = async () => { const s = await server(); return same((await a.state()).data, s) && same((await b.state()).data, s) }
  await until('both phones to load', agree)
  check('both phones open with what the server has', true)

  await a.offline(true)
  for (const w of forA) await a.write(w.ops)
  for (const w of forB) await b.write(w.ops)
  await b.synced()
  const before = await server()
  check(`phone A, no signal: its ${forA.length} changes show straight away`, shows((await a.state()).data, ops(forA)))
  check('                    and none of them are on the server yet', !forA.some((w) => shows(before, w.ops)))
  check(`phone B, with signal: its ${forB.length} changes are on the server`, shows(before, ops(forB)))

  await a.offline(false)
  await a.synced()
  await until('both phones to match the server', agree)
  check(`signal back: the server has all ${writes.length} changes, and both phones match it`, shows(await server(), ops(writes)))
  check('no write was turned down', (await a.state()).errors.length === 0 && (await b.state()).errors.length === 0)

  // ---------- through the screen ----------
  const key = async (p, keys) => {
    const names = { '+': 'Add another amount', '<': 'Delete last digit', '>': 'Next' }
    for (const k of keys.match(/00|./g)) await p.locator('.pad').getByRole('button', { name: names[k] ?? k, exact: true }).tap()
  }
  const sales = async () => (await rig.read('sales')).filter((s) => !s.voidedAt)
  const count = (await sales()).length
  await a.page.reload()
  await a.page.locator('.pad').waitFor()
  await key(a.page, '45')
  await a.page.locator('.pay').getByRole('button', { name: 'Cash' }).tap()
  await until('the typed sale to reach the server', async () => (await sales()).length === count + 1)
  const typed = (await sales()).find((s) => s.looseOut?.valueCents === 4500 && s.payments[0]?.amountCents === 4500)
  check('a $45 sale typed on the keypad is saved, to Freddie, as cash', typed?.payments[0]?.receivedByProfileId === 'p1' && typed.payments[0].method === 'cash')
  await a.page.locator('.tabs').getByRole('button', { name: 'Totals' }).tap()
  const logged = (text) => a.page.locator('.entry').getByText(text).first() // the toast says it too
  check('                    and it is in the log', await logged('Sold $45 of cards').isVisible())

  // The signal drops, three deals are logged, and the phone kills the app before they can be sent.
  const firestore = `http://127.0.0.1:${process.env.VITE_EMULATOR.split(',')[1]}/**`
  await a.offline(true)
  await a.context.route(firestore, (r) => r.abort())
  await a.offline(false)
  await a.page.locator('.tabs').getByRole('button', { name: 'Deal' }).tap()
  for (const keys of ['11', '>22', '33>>']) {
    await key(a.page, keys)
    await a.page.locator('.pay').getByRole('button', { name: 'Cash' }).tap()
  }
  await a.page.getByText(/to sync/).waitFor({ timeout: 8000 })
  check('with no server, three typed deals show as waiting to sync', (await sales()).length === count + 1)
  await a.page.reload()
  await a.page.locator('.tabs').getByRole('button', { name: 'Totals' }).tap()
  await logged('Sold $33 of cards').waitFor({ timeout: 15000 })
  check('after closing and reopening, they are still there', await logged('Sold $11 of cards').isVisible() && await logged(/Bought cards worth \$22/).isVisible())
  await a.context.unroute(firestore)
  await until('the three deals to reach the server', async () => (await sales()).length === count + 4, 90_000)
  await until('the screen to stop saying it is waiting', async () => !(await a.page.getByText(/to sync/).isVisible()), 30_000)
  check('when the server is back they are all sent, once each', (await sales()).length === count + 4)
  check('                    and nothing is reported as refused', (await a.page.getByRole('alert').count()) === 0)
} finally {
  await rig.stop()
}
process.exitCode = failed ? 1 : 0
