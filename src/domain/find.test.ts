import { describe, expect, it } from 'vitest'
import type { StockRow } from './books'
import { readCard } from './card'
import { almost, pricedAt, searchStock } from './find'
import type { Item } from './records'

const row = (text: string, sticker: number, owner: 'p1' | 'p2' = 'p1', qty = 1, over: Partial<Item> = {}): StockRow => ({
  item: { id: text, setName: '', stickeredPriceCents: null, ...readCard(text), ...over } as Item, owner, qty, net: qty, worth: Math.round(sticker / 1.1), sticker,
})
const rows = [
  row('Gengar 284/217 NM', 136400), row('Gengar TG06/TG30 LP', 6600), row('Charizard 20th Ann PSA 10', 616000, 'p2'), row('Charizard 183/165', 7700, 'p2'),
  row("Lt. Surge's Pikachu 84/132", 2530), row('Lucario SWSH291', 3500, 'p2', 8), row('Flabébé 98/100', 500), row('Arbok 185/165', 4840), row('Steelix 208', 4800, 'p2'),
]
const find = (q: string) => searchStock(rows, q).map((r) => r.item.id)

describe('search', () => {
  it('shows everything, dearest first, until something is typed', () => {
    expect(find('')).toHaveLength(rows.length)
    expect(find('')[0]).toBe('Charizard 20th Ann PSA 10')
  })
  it.each([
    ['gen', 'Gengar 284/217 NM'], ['gengar tg', 'Gengar TG06/TG30 LP'], ['284', 'Gengar 284/217 NM'], ['zard psa', 'Charizard 20th Ann PSA 10'],
    ['psa10', 'Charizard 20th Ann PSA 10'], ['lt surge', "Lt. Surge's Pikachu 84/132"], ['surges', "Lt. Surge's Pikachu 84/132"], ['swsh 291', 'Lucario SWSH291'],
    ['flabebe', 'Flabébé 98/100'], ['steelix', 'Steelix 208'],
  ])('%s', (q, want) => expect(find(q)[0]).toBe(want))
  it.each([['gengr', 'Gengar'], ['chraizard', 'Charizard'], ['lucarrio', 'Lucario'], ['piakchu', 'Pikachu'], ['chariz', 'Charizard'], ['chaarizard', 'Charizard']])('forgives %s', (q, want) => expect(find(q)[0]).toContain(want))
  it('every word has to fit, so a wrong one finds nothing', () => {
    expect(find('gengar psa')).toEqual([])
    expect(find('mewtwo')).toEqual([])
  })
  it('narrows by person and by price', () => {
    expect(find('ferrell charizard')).toHaveLength(2)
    expect(find('48')).toEqual(expect.arrayContaining(['Arbok 185/165', 'Steelix 208']))
  })
  it('does not fuzz numbers', () => expect(almost('284', '285') && find('2844')).toEqual([]))
  it('puts a sold card after the ones still here, however well it matches', () => {
    const found = searchStock([row('Pikachu XY95', 27500, 'p1', 0), row('Surfing Pikachu 115', 500)], 'pikachu')
    expect(found.map((r) => r.item.id)).toEqual(['Surfing Pikachu 115', 'Pikachu XY95'])
  })
})

describe('cards priced at what was typed', () => {
  it('finds stickers within a dollar, nearest first', () => {
    expect(pricedAt(rows, 4800, 'p1').map((r) => r.item.id)).toEqual(['Steelix 208', 'Arbok 185/165'])
    expect(pricedAt(rows, 6600, 'p1').map((r) => r.item.id)).toEqual(['Gengar TG06/TG30 LP'])
    expect(pricedAt(rows, 6000, 'p1')).toEqual([]) // its worth, which is not on the card
    expect(pricedAt(rows, 9999900, 'p1')).toEqual([])
  })
  it('puts your own first when two are priced the same', () => {
    const two = [row('A', 4800, 'p2'), row('B', 4800, 'p1')]
    expect(pricedAt(two, 4800, 'p1')[0]!.item.id).toBe('B')
    expect(pricedAt(two, 4800, 'p2')[0]!.item.id).toBe('A')
  })
  it('does not offer a card that is sold out or already in the deal', () => {
    expect(pricedAt([row('A', 4800, 'p1', 0)], 4800, 'p1')).toEqual([])
    expect(pricedAt([row('A', 4800, 'p1', 1)], 4800, 'p1', new Map([['A', 1]]))).toEqual([])
    expect(pricedAt([row('A', 4800, 'p1', 2)], 4800, 'p1', new Map([['A', 1]]))).toHaveLength(1)
  })
})
