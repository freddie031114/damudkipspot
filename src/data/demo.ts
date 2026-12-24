/** Sample books for `/?demo`: the real spreadsheet, and two days at a table. Only ever loaded in development. */
import sheet from '../import/sheet.fixture.csv?raw'
import { balances, stockRows } from '../domain/books'
import { asCost, freshDraft, nameCard, pickCard, press, setRate, setWhose, type Draft, type Key, type Method } from '../domain/draft'
import { nobody, type Person } from '../domain/person'
import { parseTable } from '../import/csv'
import { parseSheetGrid } from '../import/sheet'
import { memorySource } from './memorySource'
import type { Source } from './source'
import { count, importCards, logDraft, type Change, type Ctx } from './writes'

const keys = (d: Draft, typed: string): Draft =>
  (typed.match(/00|./g) ?? []).reduce((out, k) => press(out, (k === '>' ? 'next' : k) as Key), d)

export function demoSource(empty: boolean): Source {
  const src = memorySource()
  if (empty) return src
  let n = 0
  const at = (daysAgo: number, hour: number, minute: number) => {
    const t = new Date()
    return new Date(t.getFullYear(), t.getMonth(), t.getDate() - daysAgo, hour, minute).getTime()
  }
  const run = (actor: Person, now: number, make: (ctx: Ctx) => Change | null) => {
    const change = make({ actor, now, newId: () => `demo-${++n}` })
    if (change) void src.commit(change.ops)
  }
  const deal = (actor: Person, now: number, d: Draft, method: Method) => run(actor, now, (ctx) => logDraft(ctx, d, method, src.read()))
  const pick = (d: Draft, name: string) => {
    const r = stockRows(src.read()).find((x) => x.item.name.startsWith(name) && x.qty > 0)!
    return pickCard(d, { itemId: r.item.id, owner: r.owner, name: `${r.item.name} ${r.item.cardNumber}`.trim(), price: r.sticker, worth: r.worth })
  }
  const blank = freshDraft()
  const books = () => balances(src.read())

  run('p1', at(8, 19, 0), (ctx) => importCards(ctx, parseSheetGrid(parseTable(sheet)).rows, 'Inventory.csv'))
  run('p1', at(7, 8, 40), (ctx) => count(ctx, 'p1', 'cash', 95000, nobody()))
  run('p2', at(7, 8, 41), (ctx) => count(ctx, 'p2', 'cash', 61000, nobody()))
  deal('p1', at(7, 9, 5), setWhose(keys(asCost(blank, 'Table'), '180'), 'both'), 'payid')
  deal('p2', at(7, 10, 12), pick(blank, 'Mew'), 'cash')
  deal('p1', at(7, 10, 48), keys(blank, '45+30+20>>85'), 'cash')
  deal('p1', at(7, 11, 31), setRate(keys(blank, '>240+110'), 75), 'cash')
  deal('p2', at(7, 13, 2), keys(pick(blank, 'Braixen') , '>>150'), 'payid')
  run('p2', at(7, 16, 30), (ctx) => count(ctx, 'p2', 'bulk', 194000, books().bulk))

  const early = new Date().getHours() < 16 ? 1 : 0 // keep the second day in the past
  run('p1', at(early, 9, 2), (ctx) => count(ctx, 'p1', 'cash', books().cash.p1 + 1200, books().cash))
  deal('p1', at(early, 12, 10), keys(asCost(blank, 'Parking'), '18'), 'cash')
  deal('p1', at(early, 13, 15), keys(blank, '45'), 'cash')
  deal('p1', at(early, 14, 58), setRate(keys(blank, '>45+30+12.50'), 75), 'cash')
  deal('p2', at(early, 15, 30), keys(blank, '100>80'), 'cash')
  deal('p2', at(early, 15, 36), nameCard(setRate(keys(pick(blank, 'Kyogre'), '>600+120'), 85), 0, 'umbreon 215/203 nm'), 'cash')
  deal('p1', at(early, 15, 42), keys(pick(blank, 'Pikachu'), '1300'), 'payid')
  return src
}
