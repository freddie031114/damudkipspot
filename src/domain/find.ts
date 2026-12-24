/** Finding a card on the list, by a few letters typed in a hurry or by the price on its sticker. */
import type { StockRow } from './books'
import { cardDetail } from './card'
import { NAME, type Person } from './person'

/** Lower case, no accents, apostrophes or dots: "Lt. Surge's Pokémon" is "lt surges pokemon". */
const plain = (s: string): string =>
  s.normalize('NFD').replace(/[\u0300-\u036f'’.]/g, '').toLowerCase().replace(/[^a-z0-9/]+/g, ' ').trim()

/** True when `a` turns into `b` with at most one letter wrong, missing, extra or swapped. */
export function almost(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (i === a.length && i === b.length) return true
  if (a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i)) return true
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)
}

/** How well one typed word fits one word on the card. Zero means not at all. */
function fit(typed: string, word: string): number {
  if (word === typed) return 5
  if (word.startsWith(typed)) return 4
  if (typed.length >= 2 && word.includes(typed)) return 2
  // Forgive one slip in longer words, including while the word is still being typed.
  if (typed.length >= 4 && !/\d/.test(typed) && [typed.length - 1, typed.length, typed.length + 1].some((n) => almost(typed, word.slice(0, n)))) return 1
  return 0
}

/** Cards matching every word typed: in stock before sold, best match first, dearest first when equal. No query gives everything. */
export function searchStock(rows: StockRow[], query: string): StockRow[] {
  const typed = plain(query).split(' ').filter(Boolean)
  const scored = rows.flatMap((row) => {
    const { item } = row
    const words = plain([item.name, item.cardNumber, cardDetail(item), item.setName, NAME[row.owner]].join(' ')).split(' ')
    // "psa10" and "swsh 291" both have to work, so neighbours are also tried joined up.
    const joined = [...words, ...words.slice(1).map((w, i) => words[i]! + w)]
    let score = 0
    for (const t of typed) {
      const best = Math.max(...joined.map((w) => fit(t, w)), isPrice(t, row) ? 3 : 0)
      if (best === 0) return []
      score += best
    }
    return [{ row, score }]
  })
  const sold = (r: StockRow) => Number(r.qty === 0)
  return scored.sort((a, b) => sold(a.row) - sold(b.row) || b.score - a.score || b.row.sticker - a.row.sticker || (a.row.item.name < b.row.item.name ? -1 : 1)).map((s) => s.row)
}

const isPrice = (typed: string, row: StockRow) => /^\d{2,6}$/.test(typed) && close(Number(typed) * 100, [...stickers(row), row.worth]) !== null

/** The prices a customer can read off the card: today's sticker, and the one physically on it if it was imported with one. */
const stickers = (r: StockRow) => [r.sticker, r.item.stickeredPriceCents ?? r.sticker]

/** The price on the card that is nearest an amount: what made it match. */
export const tagged = (r: StockRow, cents: number): number => stickers(r).reduce((a, b) => (Math.abs(b - cents) < Math.abs(a - cents) ? b : a))

/** How far the nearest price is from an amount, in cents. Null when it is a dollar or more out ("45" finds a $45.10 sticker). */
function close(cents: number, prices: number[]): number | null {
  const gap = Math.min(...prices.map((p) => Math.abs(p - cents)))
  return gap < 100 ? gap : null
}

/** In-stock cards priced at what was just typed, nearest first, this person's first when equal. `taken` are already in the deal. */
export function pricedAt(rows: StockRow[], cents: number, person: Person, taken: Map<string, number> = new Map()): StockRow[] {
  if (cents < 100) return []
  return rows
    .flatMap((row) => {
      const gap = row.qty > (taken.get(row.item.id) ?? 0) ? close(cents, stickers(row)) : null
      return gap === null ? [] : [{ row, gap }]
    })
    .sort((a, b) => a.gap - b.gap || Number(b.row.owner === person) - Number(a.row.owner === person) || b.row.worth - a.row.worth)
    .map((x) => x.row)
}
