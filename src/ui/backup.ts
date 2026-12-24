/** Spreadsheet and full copies of the books, to keep somewhere of your own. */
import type { Entry, StockRow } from '../domain/books'
import { liquid } from '../domain/books'
import { cardDetail, cardName } from '../domain/card'
import { toCsv } from '../domain/csv'
import { both, NAME } from '../domain/person'

const dollars = (cents: number) => (cents / 100).toFixed(2)
const when = (at: number) => new Date(at).toLocaleString('en-AU')

export const stockCsv = (stock: StockRow[]): string => toCsv([
  ['Whose', 'Card', 'Grade', 'How many', 'Worth each (AUD)', 'Sticker (AUD)', 'Total worth (AUD)'],
  ...stock.filter((r) => r.qty > 0).map((r) => [NAME[r.owner], cardName(r.item), cardDetail(r.item), r.qty, dollars(r.worth), dollars(r.sticker), dollars(r.worth * r.qty)]),
])

export const logCsv = (log: Entry[]): string => toCsv([
  ['When', 'What', 'Logged by', 'Paid by', 'Cash (AUD)', 'Bank (AUD)', 'Liquid (AUD)', 'Listed cards (AUD)', 'Bulk (AUD)'],
  ...log.map((e) => [when(e.at), e.text, NAME[e.by], e.method === 'payid' ? 'PayID' : e.method ?? '',
    dollars(both(e.effect.cash)), dollars(both(e.effect.bank)), dollars(both(liquid(e.effect))), dollars(both(e.effect.listed)), dollars(both(e.effect.bulk))]),
])
