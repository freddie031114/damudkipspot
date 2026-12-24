/**
 * Every write the app can make, built by the app's own register and write builders. live.test.ts
 * sends each one to the security rules; e2e/smoke.mjs makes them on phones with and without signal.
 * When the builders change, this is the only file to re-point.
 */
import { addCard, count, editCard, importCards, logDraft, removeCard, restoreCard, unlist, voidEntry, type Change, type Ctx } from '../src/data/writes'
import { stockRows } from '../src/domain/books'
import {
  asCards, asCost, freshDraft, missedDeal, nameCard, pickCard, press, setWhose, START_RATES, type Draft, type Key, type Method,
} from '../src/domain/draft'
import { nobody, type Person } from '../src/domain/person'
import { NO_DATA, type Collection, type Expense, type Item, type RawData, type Sale, type WriteOp } from '../src/domain/records'
import type { ImportRow } from '../src/import/types'

const ctx = (): Ctx => ({ actor: 'p1', now: Date.now(), newId: () => crypto.randomUUID() })
const first = <T>(c: Change, collection: Collection) => c.ops.find((o) => o.collection === collection)!.data as unknown as T
const undo = (c: Change): Change => ({ label: 'undo', ops: c.undo!(ctx()) })

/** The records as they would stand after these changes, for building the next one on top. */
function records(...changes: Change[]): RawData {
  const raw = structuredClone(NO_DATA)
  for (const o of changes.flatMap((c) => c.ops)) {
    const list = (raw as unknown as Record<string, { id: string }[]>)[o.collection]
    if (!list) continue
    const at = list.findIndex((d) => d.id === o.id)
    if (at < 0) list.push({ ...o.data } as { id: string })
    else list[at] = { ...list[at]!, ...o.data }
  }
  return raw
}

/** Keys pressed on the register: digits and ".", "+", ">" for Next. */
const typed = (keys: string, d: Draft = freshDraft()): Draft =>
  (keys.match(/00|./g) ?? []).reduce((x, k) => press(x, k === '>' ? 'next' : (k as Key)), d)

const log = (d: Draft, method: Method = 'cash', ...given: Change[]) => logDraft(ctx(), d, method, records(...given))

const card = (owner: Person = 'p1') => addCard(ctx(), { text: 'Gengar 284/217', owner, worthCents: 7000, qty: 3, stickerCents: null }, false)
const fromBulk = () => addCard(ctx(), { text: 'Umbreon 215/203 lp', owner: 'p2', worthCents: 60000, qty: 1, stickerCents: 65000 }, true)
const row = (c: Change) => stockRows(records(c))[0]!
const pick = (c: Change, d: Draft = freshDraft()) => {
  const r = row(c)
  return pickCard(d, { itemId: r.item.id, owner: r.owner, name: r.item.name, price: r.sticker, worth: r.worth })
}
const edit = (c: Change) => editCard(ctx(), row(c), { text: 'Gengar ex 284/217', worthCents: 9000, stickerCents: 9500, owner: 'p2', qty: 1 })!

const saleId = (c: Change) => first<Sale>(c, 'sales').id
const costId = (c: Change) => first<Expense>(c, 'showExpenses').id
const listedBuy = () => log(nameCard(typed('>600+350'), 0, 'Charizard 4/102 lp'))
const relog = (d: Change) => log({ ...nameCard(typed('>620+350'), 0, 'Charizard 4/102 NM'), fixes: saleId(d) }, 'cash', d)
const voided = (d: Change) => voidEntry(ctx(), records(d), first<{ id: string }>(d, d.ops.some((o) => o.collection === 'sales') ? 'sales' : 'showExpenses').id)

/** A card is sold, deleted from the list, and then the sale is voided, which brings the card back. */
const soldAndDeleted = () => {
  const c = card(), d = log(typed('>>65', pick(c)), 'cash', c), gone = removeCard(ctx(), first<Item>(c, 'items'))
  return { given: [c, d, gone], change: voidEntry(ctx(), records(c, d, gone), saleId(d)) }
}

const cost = (who: Person | 'both' = 'p1', method: Method = 'cash') => log(setWhose(asCost(typed('>>85'), 'Table'), who), method)

const sheet = () => importCards(ctx(), Array.from({ length: 250 }, (_, i): ImportRow => ({ // more than one Firestore batch
  key: `${i}`, profileId: i % 2 ? 'p1' : 'p2', include: true, kind: 'single', game: 'Pokémon', name: `Card ${i}`, setName: '', cardNumber: `${i}/250`,
  language: 'EN', variant: '', condition: '', gradingCompany: '', grade: '', qty: 1 + (i % 3), marketCents: 500 + i, stickerOverrideCents: null,
  stickeredCents: 550 + i, costCents: null, notes: [], source: `Row ${i}`, blocking: [],
})), 'sheet.csv')

/** Each builds the change to test, then whatever has to be saved already for it to make sense. No two share a document. */
const WRITES: Record<string, () => [change: Change, ...given: Change[]]> = {
  'add a card': () => [card()],
  'undo add a card': () => { const c = card(); return [undo(c), c] },
  'add a card from bulk': () => [fromBulk()],
  'undo add a card from bulk': () => { const c = fromBulk(); return [undo(c), c] },
  'edit a card: everything at once': () => { const c = card(); return [edit(c), c] },
  'undo edit a card': () => { const c = card(), e = edit(c); return [undo(e), c, e] },
  'remove a card': () => { const c = card(); return [removeCard(ctx(), first<Item>(c, 'items')), c] },
  'restore a card': () => { const c = card(), gone = removeCard(ctx(), first<Item>(c, 'items')); return [restoreCard(ctx(), first<Item>(c, 'items')), c, gone] },
  'import 250 rows': () => [sheet()],
  'undo import': () => { const s = sheet(); return [undo(s), s] },

  'sale by value': () => [log(typed('50'))],
  'sale, cash typed only': () => [log(typed('>>50'), 'payid')],
  'sale, card picked and haggled': () => { const c = card(); return [log(typed('+20>>90', pick(c)), 'card', c), c] },
  'sale of both people’s cards': () => { const a = card('p1'), b = card('p2'); return [log(typed('>>150', pick(b, pick(a))), 'cash', a, b), a, b] },
  'trade by value': () => [log(typed('80>50'))],
  'trade with a picked and a named card': () => { const c = card(); return [log(nameCard(typed('>50', pick(c)), 0, 'Mew 151/165'), 'cash', c), c] },
  'swap, no money': () => [log(typed('40>50'))],
  'buy by value': () => [log(typed('>240+110'))],
  'buy with named cards': () => [log(nameCard(typed('>600+350'), 0, 'Charizard 4/102 lp'), 'payid')],
  'missed deal from a count': () => [log(asCards(missedDeal(-1800, START_RATES)))],

  'cost': () => [cost()],
  'cost paid by PayID': () => [cost('p2', 'payid')],
  'cost shared by both': () => [cost('both')],
  'count one person’s cash': () => [count(ctx(), 'p1', 'cash', 50000, nobody())!],
  'count the tin for both': () => [count(ctx(), 'both', 'cash', 30001, nobody())!],
  'count the tin for both, one cent over': () => [count(ctx(), 'both', 'cash', 101, { p1: 100, p2: 0 })!],
  'count the bank': () => [count(ctx(), 'p2', 'bank', 120000, { p1: 0, p2: 100 })!],
  'count bulk': () => [count(ctx(), 'p1', 'bulk', 98000, { p1: 125400, p2: 0 })!],
  'undo a count': () => { const c = count(ctx(), 'both', 'cash', 30001, nobody())!; return [undo(c), c] },
  'put a listed card back in bulk': () => { const c = fromBulk(); return [unlist(ctx(), records(c), costId(c)), c] },
  'undo putting it back': () => { const c = fromBulk(), u = unlist(ctx(), records(c), costId(c)); return [undo(u), c, u] },

  'void a sale': () => { const c = card(), d = log(typed('>>65', pick(c)), 'cash', c); return [voided(d), c, d] },
  'void the sale of a card deleted since': () => { const x = soldAndDeleted(); return [x.change, ...x.given] },
  'undo that void': () => { const x = soldAndDeleted(); return [undo(x.change), ...x.given, x.change] },
  'void a buy that listed cards': () => { const d = log(nameCard(typed('>600+350'), 0, 'Pikachu XY95')); return [voided(d), d] },
  'void a shared cost': () => { const d = cost('both'); return [voided(d), d] },
  'undo a void': () => { const d = log(typed('80>50')), v = voided(d); return [undo(v), d, v] },
  'undo logging a sale': () => { const d = log(typed('50')); return [undo(d), d] },
  'fix a buy that listed a card': () => { const d = listedBuy(); return [relog(d), d] },
  'undo a fix that changed a card': () => { const d = listedBuy(), f = relog(d); return [undo(f), d, f] },
  'fix a deal': () => { const d = log(typed('50')); return [log({ ...typed('60'), fixes: saleId(d) }, 'cash', d), d] },
  'undo a fix': () => { const d = log(typed('50')), f = log({ ...typed('60'), fixes: saleId(d) }, 'cash', d); return [undo(f), d, f] },
  'fix a cost': () => { const d = cost(); return [log({ ...asCost(typed('>>90'), 'Table'), fixes: costId(d) }, 'cash', d), d] },
}

export interface AppWrite {
  label: string
  /** What must be saved before this write. */
  given: WriteOp[]
  /** The write, in the shape src/data/firestoreSource.ts saves. */
  ops: WriteOp[]
}

export const appWrites = (): AppWrite[] => Object.entries(WRITES).map(([label, make]) => {
  const [change, ...given] = make()
  return { label, given: given.flatMap((c) => c.ops), ops: change.ops }
})
