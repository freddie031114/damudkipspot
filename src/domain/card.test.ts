import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseTable } from '../import/csv'
import { parseSheetGrid } from '../import/sheet'
import { cardDetail, cardName, cardText, readCard } from './card'

describe('reading a card typed on one line', () => {
  it.each([
    ['gengar 284/217 lp', { name: 'Gengar', cardNumber: '284/217', condition: 'LP', kind: 'single' }],
    ['charizard 20th ann psa 10', { name: 'Charizard 20th Ann', cardNumber: '', gradingCompany: 'PSA', grade: '10', kind: 'graded' }],
    ['magikarp & wailord 161/181 PSA10', { name: 'Magikarp & Wailord', cardNumber: '161/181', gradingCompany: 'PSA', grade: '10' }],
    ['RC master set', { name: 'RC Master Set', cardNumber: '' }],
    ['shaymin jp psa 10', { name: 'Shaymin', language: 'JA', grade: '10' }],
    ['151', { name: '151', cardNumber: '' }],
  ])('%s', (text, want) => expect(readCard(text)).toMatchObject(want))

  it('puts the parts back the way they are shown', () => {
    const c = readCard('shaymin 12/99 stamped jp psa 10')
    expect(cardName(c)).toBe('Shaymin 12/99')
    expect(cardDetail(c)).toBe('PSA 10, Stamped, JP')
    expect(cardText(c)).toBe('Shaymin 12/99 Stamped JP PSA 10')
    expect(cardDetail(readCard('pikachu xy95 nm'))).toBe('NM')
  })
})

describe('a name that is all detail', () => {
  it.each(['promo', 'sealed', 'PSA 10', 'JP', 'NM'])('%s is kept as the name', (text) => expect(readCard(text)).toMatchObject({ name: text, variant: '', grade: '', condition: '' }))
})

describe('editing a card already on the list', () => {
  const grid = parseTable(readFileSync(new URL('../import/sheet.fixture.csv', import.meta.url), 'utf8'))
  const cards = parseSheetGrid(grid).rows.filter((r) => r.kind !== 'bulk' && r.name)

  it('every card in the real spreadsheet survives being written out and read back', () => {
    expect(cards.length).toBeGreaterThan(100)
    for (const c of cards) {
      const { name, cardNumber, variant, language, condition, gradingCompany, grade } = c
      expect(readCard(cardText(c))).toMatchObject({ name, cardNumber, variant, language, condition, gradingCompany, grade })
    }
  })
})
