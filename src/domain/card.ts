/**
 * How a card is written. People type a card the way they wrote it in the spreadsheet, on one line:
 * "gengar 284/217 lp", "charizard psa 10". That line is read into its parts and put back together.
 */
import { slabLabel } from './grade'
import { parseCardName } from './parseName'
import type { Item } from './records'

type Words = Pick<Item, 'name' | 'cardNumber' | 'variant' | 'language' | 'condition' | 'gradingCompany' | 'grade'>
export type CardFields = Words & Pick<Item, 'kind' | 'game'>

const JAPANESE = 'JA'

/** "Gengar 284/217" */
export const cardName = (i: Pick<Item, 'name' | 'cardNumber'>): string => [i.name, i.cardNumber].filter(Boolean).join(' ')

/** What tells two copies apart: "PSA 10" or "LP", "Stamped", "JP". */
export const cardDetail = (i: Words): string =>
  [slabLabel(i) ?? i.condition, i.variant.replace('Sealed promo', 'Sealed'), i.language === JAPANESE && 'JP'].filter(Boolean).join(', ')

/** The whole card on one line, as it would be typed. */
export const cardText = (i: Words): string =>
  [i.name, i.cardNumber, i.variant.replace('Sealed promo', 'sealed'), i.language === JAPANESE && 'JP', slabLabel(i) ?? i.condition].filter(Boolean).join(' ')

export function readCard(text: string): CardFields {
  const { name, cardNumber, variant, language, condition, gradingCompany, grade, game } = parseCardName(text)
  // "promo" or "PSA 10" on its own reads as all details and no name. Keep what was typed, as the name.
  if (!name && !cardNumber) return { name: text.trim(), cardNumber: '', variant: '', language: 'EN', condition: '', gradingCompany: '', grade: '', game, kind: 'single' }
  // "151" on its own is a name even though it looks like a number.
  return {
    ...(name ? { name, cardNumber } : { name: cardNumber, cardNumber: '' }),
    variant, language, condition, gradingCompany, grade, game, kind: gradingCompany ? 'graded' : 'single',
  }
}
