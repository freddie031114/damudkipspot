/**
 * Every way the app changes anything. Each function returns the documents to write (the change and
 * its audit entry, saved together or not at all) and how to undo it. Nothing here touches Firebase.
 *
 * The security rules live on Firebase want at least one line on every deal, so a deal with no listed
 * card going out carries an empty line. `rules-tests` runs everything here against those rules.
 */
import { dealEffect, dealText, expenseEffect, moved, onHand, recordsOf, type Pot, type Pots, type StockRow } from '../domain/books'
import { cardName, cardText, readCard, type CardFields } from '../domain/card'
import { amounts, looseWentFor, sums, whoseDeal, type Amount, type Draft, type Method } from '../domain/draft'
import { allocate } from '../domain/money'
import { both, PEOPLE, type PerPerson, type Person } from '../domain/person'
import type { Adjustment, Collection, Expense, Item, Lot, RawData, Sale, SaleLine, SaleTradeIn, WriteOp } from '../domain/records'
import { cashFor } from '../domain/settle'
import type { ImportRow } from '../import/types'

export interface Ctx {
  /** Whoever is using this phone. */
  actor: Person
  now: number
  newId: () => string
}

export interface Change {
  /** What was done, for the undo line: "Removed Gengar 284/217". */
  label: string
  ops: WriteOp[]
  /** What it did to each pot, for deals and costs. */
  effect?: Pots
  undo?: (ctx: Ctx) => WriteOp[]
}

const stamp = (ctx: Ctx) => ({ updatedAt: ctx.now, updatedBy: ctx.actor })
const born = (ctx: Ctx) => ({ createdAt: ctx.now, createdBy: ctx.actor, ...stamp(ctx) })

const create = (collection: Collection, doc: { id: string }): WriteOp => ({ collection, id: doc.id, data: { ...doc }, merge: false })
const patch = (ctx: Ctx, collection: Collection, id: string, data: Record<string, unknown>): WriteOp => ({ collection, id, data: { ...data, ...stamp(ctx) }, merge: true })

/** The trail nobody sees in the app: who changed what, and what it was before. */
function audit(ctx: Ctx, entity: string, entityId: string, action: string, target: Person, diff: unknown = null): WriteOp {
  return create('auditLog', { id: ctx.newId(), at: ctx.now, actorProfileId: ctx.actor, targetProfileId: target, entity, entityId, action, diff } as { id: string })
}

const wholeNumber = (n: number, least: number) => Number.isInteger(n) && n >= least

// ---------- deals ----------

const NO_LINE = (ownerProfileId: Person): SaleLine => ({ itemId: '', ownerProfileId, qty: 0, stickerPriceCents: 0, unitPriceCents: 0, worthCents: 0 })

/**
 * Logs what is on the register: a sale, a buy, a trade or a cost. When it corrects an earlier entry,
 * that one is voided in the same save and the new one keeps its time.
 */
export function logDraft(ctx: Ctx, d: Draft, method: Method, raw: Pick<RawData, 'items' | 'sales' | 'showExpenses'>): Change {
  const s = sums(d)
  if (s.kind === 'empty' || s.missing) throw new Error('Nothing to log yet')
  const { sale, expenses } = d.fixes ? recordsOf(raw, d.fixes) : { sale: undefined, expenses: [] as Expense[] }
  // A fix replaces an entry. With nothing there to replace, logging it would count the deal twice.
  if (d.fixes && !(sale ? !sale.voidedAt : expenses.some((e) => !e.deletedAt))) throw new Error('That one was already changed or voided. Tap Cancel.')
  const [cost] = expenses
  const kept = carried(sale, amounts(d, 'in'), raw.items)
  const old = d.fixes ? voidEntry(ctx, raw, d.fixes, new Set([...kept.values()].map((k) => k.item.id))) : null
  const at = sale?.soldAt ?? cost?.at ?? cost?.createdAt ?? ctx.now
  const made = s.kind === 'cost' ? costDocs(ctx, d, method, at) : dealDocs(ctx, d, method, at, kept)
  return {
    // Said on the undo line, and if the server ever refuses it, so it has to say which deal.
    label: `${old ? 'Fixed: ' : ''}${made.what}. ${moved(made.effect, ctx.actor)}`,
    ops: [...(old?.ops ?? []), ...made.ops],
    effect: made.effect,
    undo: (c) => [...made.undo(c), ...(old?.undo?.(c) ?? [])],
  }
}

type Kept = Map<number, { item: Item; trade: SaleTradeIn }>

/**
 * The cards a deal put on the list that its correction still names, by position among the cards
 * coming in. They keep their place on the list, so one sold since stays sold and one repriced since
 * keeps its price. Matched by name first, then in order, so a corrected spelling is the same card.
 */
function carried(sale: Sale | undefined, ins: Amount[], items: Item[]): Kept {
  const old = (sale?.tradeIns ?? []).filter((t) => t.createdItem).flatMap((trade) => {
    const item = items.find((i) => i.id === trade.itemId)
    return item ? Array.from({ length: trade.qty }, () => ({ item, trade })) : []
  })
  const kept: Kept = new Map()
  const take = (i: number, at: number) => { if (at >= 0 && at < old.length) kept.set(i, old.splice(at, 1)[0]!) }
  ins.forEach((a, i) => { if (a.name) take(i, old.findIndex((o) => cardText(o.item) === a.name)) })
  ins.forEach((a, i) => { if (a.name && !kept.has(i)) take(i, 0) })
  return kept
}

function dealDocs(ctx: Ctx, d: Draft, method: Method, at: number, kept: Kept) {
  const s = sums(d)
  const person = whoseDeal(d, ctx.actor)
  const outs = amounts(d, 'out')
  const ins = amounts(d, 'in')
  const id = ctx.newId()

  const lines = outs.flatMap((a): SaleLine[] => (a.picked
    ? [{ itemId: a.picked.itemId, ownerProfileId: a.picked.owner, qty: 1, stickerPriceCents: a.picked.price, unitPriceCents: a.cents, worthCents: a.picked.worth }]
    : []))
  const loose = (list: number[], valueCents = list.reduce((n, c) => n + c, 0)) => ({ ownerProfileId: person, valueCents, amounts: list })
  // With only the cash typed, the cards were worth what was paid for them.
  const looseOut = outs.length === 0 && s.out > 0 ? loose([s.out]) : loose(outs.filter((a) => !a.picked).map((a) => a.cents), looseWentFor(d))
  const looseIn = loose(ins.filter((a) => !a.name).map((a) => a.cents))

  // Named cards coming in go on the stock list, each with its share of what was really given for them.
  const given = allocate(Math.max(0, s.out - s.cash), ins.map((a) => a.cents))
  const cards: WriteOp[] = []
  const tradeIns: SaleTradeIn[] = []
  const changed = new Map<string, Partial<Item>>() // cards carried over that had to change, as they were
  ins.forEach((a, i) => {
    if (!a.name) return
    const from = { source: 'trade-in' as const, saleId: id, unitCostCents: given[i] ?? 0 }
    const was = kept.get(i)
    let itemId: string
    let lotId: string
    if (was) {
      const { item, trade } = was
      const next: Partial<Item> = {
        ...(a.name === cardText(item) ? {} : textFields(a.name, item)),
        ...(a.cents === (trade.valueCents ?? trade.creditCents) ? {} : { marketPriceCents: a.cents }),
        ...(person === trade.ownerProfileId ? {} : { profileId: person }),
      }
      const before = changedFrom(item, next)
      if (Object.keys(next).length > 0 && !changed.has(item.id)) {
        changed.set(item.id, before)
        cards.push(patch(ctx, 'items', item.id, next))
      }
      const lot = lotDoc(ctx, item.id, next.profileId ?? item.profileId, 1, from)
      cards.push(create('lots', lot))
      itemId = item.id
      lotId = lot.id
    } else {
      const made = cardDocs(ctx, { ...readCard(a.name), profileId: person, marketPriceCents: a.cents }, 1, from)
      cards.push(create('items', made.item), create('lots', made.lot))
      itemId = made.item.id
      lotId = made.lot.id
    }
    tradeIns.push({ itemId, ownerProfileId: person, qty: 1, creditCents: given[i] ?? 0, valueCents: a.cents, lotId, createdItem: true })
  })

  const cash = cashFor(d, ctx.actor)
  const sale: Sale = {
    id, soldByProfileId: ctx.actor, soldAt: at,
    lines: lines.length ? lines : [NO_LINE(person)],
    payments: PEOPLE.filter((p) => cash[p] !== 0).map((p) => ({ method, amountCents: cash[p], receivedByProfileId: p })),
    ...(tradeIns.length ? { tradeIns } : {}),
    ...(looseOut.amounts.length ? { looseOut } : {}),
    ...(looseIn.amounts.length ? { looseIn } : {}),
    ...(ins.length ? { rate: s.rate } : {}),
    voidedAt: null, voidedBy: null, ...born(ctx),
  }
  const names = new Map([...outs.flatMap((a) => (a.picked ? [[a.picked.itemId, a.picked.name] as const] : [])), ...tradeIns.map((t, i) => [t.itemId, ins.filter((a) => a.name)[i]!.name!] as const)])
  return {
    what: dealText(sale, (itemId) => names.get(itemId) ?? 'a card').text,
    effect: dealEffect(sale),
    ops: [create('sales', sale), ...cards, audit(ctx, 'deal', id, 'create', person, { cashCents: s.cash })],
    undo: (c: Ctx) => [
      ...voidDeal(c, sale, [], new Set([...kept.values()].map((k) => k.item.id))).ops,
      ...[...changed].map(([itemId, before]) => patch(c, 'items', itemId, before)),
    ],
  }
}

function costDocs(ctx: Ctx, d: Draft, method: Method, at: number) {
  const cash = cashFor(d, ctx.actor)
  const share = d.whose === 'both' ? { shareId: ctx.newId() } : {}
  const docs = PEOPLE.filter((p) => cash[p] !== 0).map((p) => expense(ctx, p, { kind: 'cost', description: d.cost?.trim() || 'Cost', amountCents: -cash[p], method, at, ...share }))
  return {
    what: docs[0]?.description ?? 'Cost',
    effect: expenseEffect(...docs),
    ops: docs.flatMap((e) => [create('showExpenses', e), audit(ctx, 'cost', e.id, 'create', e.paidByProfileId, { amountCents: e.amountCents })]),
    undo: (c: Ctx) => docs.flatMap((e) => removeExpense(c, e).ops),
  }
}

function expense(ctx: Ctx, person: Person, doc: Pick<Expense, 'kind' | 'description' | 'amountCents'> & Partial<Expense>): Expense {
  return { id: ctx.newId(), paidByProfileId: person, deletedAt: null, ...born(ctx), ...doc }
}

/** Takes a deal, cost or count back out of the books. Items in `keep` stay on the list (their lots still go). */
export function voidEntry(ctx: Ctx, raw: Pick<RawData, 'items' | 'sales' | 'showExpenses'>, entryId: string, keep = new Set<string>()): Change {
  const { sale, expenses } = recordsOf(raw, entryId)
  // Removing this record alone would leave the card listed and its value in bulk as well.
  if (expenses.some((e) => e.kind === 'listed')) throw new Error('A listed card goes back to bulk instead')
  const parts = sale ? [voidDeal(ctx, sale, raw.items, keep)] : expenses.map((e) => removeExpense(ctx, e))
  return { label: 'Voided', ops: parts.flatMap((c) => c.ops), undo: (c) => parts.flatMap((x) => x.undo?.(c) ?? []) }
}

/** The other phone got there first. */
const ALREADY_GONE: Change = { label: 'Voided', ops: [] }

/** Takes a deal out, along with any cards it put on the list. */
function voidDeal(ctx: Ctx, sale: Sale, items: Item[], keep = new Set<string>()): Change {
  if (sale.voidedAt) return ALREADY_GONE
  // A card sold and then deleted comes back with the deal, or its value would be in neither pot.
  const deleted = items.filter((i) => i.deletedAt && sale.lines.some((l) => l.qty > 0 && l.itemId === i.id))
  const cards = (ctx: Ctx, deletedAt: number | null) => {
    const seen = new Set(keep) // each item is written once
    return (sale.tradeIns ?? []).flatMap((t) => {
      const item = t.createdItem && !seen.has(t.itemId)
      seen.add(t.itemId)
      return [patch(ctx, 'lots', t.lotId, { deletedAt }), ...(item ? [patch(ctx, 'items', t.itemId, { deletedAt })] : [])]
    })
  }
  return {
    label: 'Voided',
    // The rules allow a deal to be voided once and never changed again.
    ops: [
      patch(ctx, 'sales', sale.id, { voidedAt: ctx.now, voidedBy: ctx.actor }), ...cards(ctx, ctx.now),
      ...deleted.map((i) => patch(ctx, 'items', i.id, { deletedAt: null })), audit(ctx, 'deal', sale.id, 'void', sale.soldByProfileId),
    ],
    // So bringing it back means logging the same deal again under a new id.
    undo: (c) => {
      const copy: Sale = { ...sale, id: c.newId(), voidedAt: null, voidedBy: null, ...born(c) }
      return [
        create('sales', copy), ...cards(c, null),
        ...deleted.map((i) => patch(c, 'items', i.id, { deletedAt: i.deletedAt })), audit(c, 'deal', copy.id, 'unvoid', sale.soldByProfileId, { from: sale.id }),
      ]
    },
  }
}

function removeExpense(ctx: Ctx, e: Expense): Change {
  if (e.deletedAt) return ALREADY_GONE
  const set = (c: Ctx, deletedAt: number | null, action: string) => [patch(c, 'showExpenses', e.id, { deletedAt }), audit(c, 'cost', e.id, action, e.paidByProfileId)]
  return { label: 'Voided', ops: set(ctx, ctx.now, 'delete'), undo: (c) => set(c, null, 'restore') }
}

// ---------- counts ----------

const COUNTS: Record<Exclude<Pot, 'listed'>, (diff: number) => Pick<Expense, 'kind' | 'description' | 'amountCents'> & Partial<Expense>> = {
  cash: (diff) => ({ kind: 'cash-count', description: 'Counted cash', amountCents: 0 - diff, method: 'cash' }),
  bank: (diff) => ({ kind: 'cash-count', description: 'Counted bank', amountCents: 0 - diff, method: 'payid' }),
  bulk: (diff) => ({ kind: 'loose-count', description: 'Counted bulk', amountCents: 0, looseCents: diff }),
}

/**
 * Sets a pot to what is really there. One count can cover both people: the notes are usually in one
 * tin, and any difference is then shared half each. Null when the books already agree.
 */
export function count(ctx: Ctx, who: Person | 'both', pot: Exclude<Pot, 'listed'>, countedCents: number, books: PerPerson): Change | null {
  const diff = countedCents - (who === 'both' ? both(books) : books[who])
  if (!Number.isInteger(diff)) throw new Error('Enter an amount')
  if (diff === 0) return null
  const counted = who === 'both' ? PEOPLE : [who]
  const share = who === 'both' ? { shareId: ctx.newId() } : {}
  const parts = who === 'both' ? allocate(diff, [1, 1]) : [diff]
  // Everyone counted gets a figure to start again from, even someone whose share of the difference is nothing.
  const docs = counted.map((p, i) => expense(ctx, p, { ...COUNTS[pot](parts[i]!), setCents: books[p] + parts[i]!, ...share }))
  return {
    label: 'Counted',
    ops: docs.flatMap((e) => [create('showExpenses', e), audit(ctx, 'count', e.id, 'create', e.paidByProfileId, { pot, diff })]),
    undo: (c) => docs.flatMap((e) => removeExpense(c, e).ops),
  }
}

// ---------- the stock list ----------

type LotFields = Pick<Lot, 'source' | 'unitCostCents'> & Partial<Lot>

const lotDoc = (ctx: Ctx, itemId: string, profileId: Person, qty: number, lot: LotFields): Lot =>
  ({ note: '', importBatchId: null, ...lot, id: ctx.newId(), itemId, profileId, acquiredAt: ctx.now, qty, deletedAt: null, ...born(ctx) })

/** What a retyped line changes on a card. */
function textFields(text: string, item: Item): Partial<Item> {
  const next: Partial<Item> = readCard(text)
  // The importer knows better than a line of text what kind of thing this is.
  if (next.kind === 'single' && item.kind !== 'graded') delete next.kind
  delete next.game
  return next
}

/** Drops whatever is not really different from `next`, and returns how those fields were. */
function changedFrom(item: Item, next: Partial<Item>): Partial<Item> {
  const before: Partial<Item> = {}
  for (const k of Object.keys(next) as (keyof Item)[]) {
    if ((next[k] ?? null) === (item[k] ?? null)) delete next[k]
    else Object.assign(before, { [k]: item[k] ?? null })
  }
  return before
}

function cardDocs(
  ctx: Ctx, fields: Partial<CardFields> & Pick<Item, 'name' | 'profileId' | 'marketPriceCents'> & Partial<Item>, qty: number,
  lot: LotFields,
): { item: Item; lot: Lot } {
  if (!fields.name.trim()) throw new Error('Give the card a name')
  if (!wholeNumber(fields.marketPriceCents, 0)) throw new Error('Enter what it is worth')
  if (!wholeNumber(qty, 1)) throw new Error('How many must be a whole number')
  const item = {
    kind: 'single', game: 'Pokémon', setName: '', cardNumber: '', language: 'EN', variant: '', condition: '', gradingCompany: '', grade: '',
    stickerOverrideCents: null, stickeredPriceCents: null, notes: '', importBatchId: null,
    // Read by the version before this one, which may still be open on the other phone.
    setCode: '', sealedType: '', tags: [], lowStockThreshold: null, previousMarketPriceCents: null,
    ...fields, id: ctx.newId(), marketPriceUpdatedAt: ctx.now, deletedAt: null, ...born(ctx),
  } as Item
  return { item, lot: lotDoc(ctx, item.id, item.profileId, qty, lot) }
}

export interface NewCard {
  /** As typed: "gengar 284/217 lp". */
  text: string
  owner: Person
  worthCents: number
  qty: number
  /** Only when it is not simply worth x 1.1. */
  stickerCents: number | null
}

/**
 * Puts a card on the stock list. If its value is already in bulk (it was bought at the table and
 * logged by value), it moves across and the total does not change.
 */
export function addCard(ctx: Ctx, card: NewCard, fromBulk: boolean): Change {
  const { item, lot } = cardDocs(
    ctx, { ...readCard(card.text), profileId: card.owner, marketPriceCents: card.worthCents, stickerOverrideCents: card.stickerCents }, card.qty,
    { source: fromBulk ? 'trade-in' : 'purchase', unitCostCents: null },
  )
  const moved = fromBulk
    ? expense(ctx, card.owner, { kind: 'listed', description: `Listed ${cardName(item)}`, amountCents: 0, looseCents: 0 - card.worthCents * card.qty, itemId: item.id })
    : null
  return {
    label: `Added ${cardName(item)}`,
    ops: [create('items', item), create('lots', lot), ...(moved ? [create('showExpenses', moved)] : []), audit(ctx, 'item', item.id, 'create', card.owner, { qty: card.qty, fromBulk })],
    undo: (c) => [
      patch(c, 'items', item.id, { deletedAt: c.now }), patch(c, 'lots', lot.id, { deletedAt: c.now }),
      ...(moved ? [patch(c, 'showExpenses', moved.id, { deletedAt: c.now })] : []), audit(c, 'item', item.id, 'undo-create', card.owner),
    ],
  }
}

type Listing = Pick<RawData, 'items' | 'lots' | 'sales' | 'adjustments' | 'showExpenses'>

/** What there is to undo about a "Listed" line, or null when the card has since been sold or removed. */
export function listing(raw: Listing, entryId: string) {
  const moved = raw.showExpenses.find((e) => e.id === entryId && e.kind === 'listed' && !e.deletedAt && (e.looseCents ?? 0) < 0)
  const item = raw.items.find((i) => i.id === moved?.itemId && !i.deletedAt)
  const lot = raw.lots.find((l) => l.itemId === moved?.itemId && l.createdAt === moved?.createdAt && !l.deletedAt)
  const left = item ? (onHand(raw).get(item.id) ?? 0) : 0
  return moved && item && lot && left >= lot.qty ? { moved, item, lot, left } : null
}

/** Puts a listed card's value back in bulk. */
export function unlist(ctx: Ctx, raw: Listing, entryId: string): Change {
  const found = listing(raw, entryId)
  if (!found) throw new Error('That card has been sold or removed since')
  const { moved: was, item, lot, left } = found
  const back = expense(ctx, was.paidByProfileId, { kind: 'listed', description: `Unlisted ${cardName(item)}`, amountCents: 0, looseCents: 0 - (was.looseCents ?? 0), itemId: item.id })
  const set = (c: Ctx, deletedAt: number | null) => [
    patch(c, 'lots', lot.id, { deletedAt }), ...(left === lot.qty ? [patch(c, 'items', item.id, { deletedAt })] : []),
  ]
  return {
    label: `${cardName(item)} back to bulk`,
    ops: [...set(ctx, ctx.now), create('showExpenses', back), audit(ctx, 'item', item.id, 'unlist', item.profileId)],
    undo: (c) => [...set(c, null), patch(c, 'showExpenses', back.id, { deletedAt: c.now }), audit(c, 'item', item.id, 'undo-unlist', item.profileId)],
  }
}

export interface CardEdit {
  text?: string
  owner?: Person
  worthCents?: number
  /** Null goes back to worth x 1.1. */
  stickerCents?: number | null
  qty?: number
}

/** Changes a card on the list. Only what is different is written. Null when nothing is. */
export function editCard(ctx: Ctx, row: StockRow, edit: CardEdit): Change | null {
  const { item } = row
  const next: Partial<Item> = {
    ...(edit.text === undefined ? {} : textFields(edit.text, item)),
    ...(edit.worthCents === undefined ? {} : { marketPriceCents: edit.worthCents }),
    ...(edit.stickerCents === undefined ? {} : { stickerOverrideCents: edit.stickerCents }),
    ...(edit.owner === undefined ? {} : { profileId: edit.owner }),
  }
  if (next.name !== undefined && !next.name.trim()) throw new Error('Give the card a name')
  if (next.marketPriceCents !== undefined && !wholeNumber(next.marketPriceCents, 0)) throw new Error('Enter what it is worth')
  if (typeof next.stickerOverrideCents === 'number' && !wholeNumber(next.stickerOverrideCents, 0)) throw new Error('Enter a sticker price')
  if (edit.qty !== undefined && !wholeNumber(edit.qty, 0)) throw new Error('How many must be a whole number')

  const before = changedFrom(item, next)
  // From the true count, which is below zero after the same card was sold twice.
  const delta = edit.qty === undefined || edit.qty === row.qty ? 0 : edit.qty - row.net
  if (Object.keys(next).length === 0 && delta === 0) return null

  const write = (c: Ctx, to: Partial<Item>, by: number): WriteOp[] => {
    const priced = 'marketPriceCents' in to ? { marketPriceUpdatedAt: c.now } : {}
    const adj: Adjustment = { id: c.newId(), itemId: item.id, profileId: to.profileId ?? item.profileId, qtyDelta: by, reason: 'count correction', note: '', ...born(c) }
    return [
      ...(Object.keys(to).length ? [patch(c, 'items', item.id, { ...to, ...priced })] : []),
      ...(by !== 0 ? [create('adjustments', adj)] : []),
    ]
  }
  return {
    label: `Changed ${cardName(item)}`,
    ops: [...write(ctx, next, delta), audit(ctx, 'item', item.id, 'update', item.profileId, { from: before, to: next, qtyDelta: delta })],
    undo: (c) => [...write(c, before, -delta), audit(c, 'item', item.id, 'undo-update', item.profileId)],
  }
}

export function removeCard(ctx: Ctx, item: Item): Change {
  const set = (c: Ctx, deletedAt: number | null, action: string) => [patch(c, 'items', item.id, { deletedAt }), audit(c, 'item', item.id, action, item.profileId)]
  return { label: `Removed ${cardName(item)}`, ops: set(ctx, ctx.now, 'delete'), undo: (c) => set(c, null, 'restore') }
}

export function restoreCard(ctx: Ctx, item: Item): Change {
  const back = removeCard(ctx, item)
  return { label: `Restored ${cardName(item)}`, ops: back.undo!(ctx), undo: (c) => removeCard(c, item).ops }
}

// ---------- import ----------

/** Adds reviewed spreadsheet rows as opening stock. Undo takes the whole import back out. */
export function importCards(ctx: Ctx, rows: ImportRow[], filename: string): Change {
  const use = rows.filter((r) => r.include && r.marketCents !== null && r.blocking.length === 0)
  if (use.length === 0) throw new Error('Nothing to import')
  const batchId = ctx.newId()
  const made = use.map((r) => cardDocs(
    ctx,
    {
      profileId: r.profileId, name: r.name.trim(), kind: r.kind, game: r.game, setName: r.setName, cardNumber: r.cardNumber, language: r.language,
      variant: r.variant, condition: r.condition, gradingCompany: r.gradingCompany, grade: r.grade, marketPriceCents: r.marketCents!,
      stickerOverrideCents: r.stickerOverrideCents, stickeredPriceCents: r.stickeredCents, importBatchId: batchId,
    },
    r.qty, { source: r.costCents === null ? 'opening' : 'import', unitCostCents: r.costCents, importBatchId: batchId },
  ))
  const record = { id: batchId, filename, rowCount: use.length, profileIds: [...new Set(use.map((r) => r.profileId))], undoneAt: null, ...born(ctx) }
  return {
    label: `Imported ${use.length}`,
    ops: [
      create('importBatches', record),
      ...made.flatMap(({ item, lot }) => [{ ...create('items', item), atom: item.id }, { ...create('lots', lot), atom: item.id }]),
      audit(ctx, 'import', batchId, 'import', use[0]!.profileId, { filename, rows: use.length }),
    ],
    undo: (c) => [
      ...made.flatMap(({ item, lot }) => [{ ...patch(c, 'items', item.id, { deletedAt: c.now }), atom: item.id }, { ...patch(c, 'lots', lot.id, { deletedAt: c.now }), atom: item.id }]),
      patch(c, 'importBatches', batchId, { undoneAt: c.now }),
      audit(c, 'import', batchId, 'undo-import', use[0]!.profileId),
    ],
  }
}
