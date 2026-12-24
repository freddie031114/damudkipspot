import { describe, expect, it } from 'vitest'
import {
  amounts, asCards, asCost, clearDraft, countNotes, dropAmount, focus, freshDraft, isEmpty, looseWentFor, missedDeal, nameCard, pickCard, press, reviveDraft, reviveRates, revisit,
  setPayer, setRate, setWhose, START_RATES, sums, takenCounts, takePercent, waysToPay, whoseDeal, type Draft, type Key, type Picked,
} from './draft'

/** Presses a string of keys: "45+30>600" is 45, plus, 30, Next, 600. "<" is backspace. */
function type(d: Draft, keys: string): Draft {
  let out = d
  for (const k of keys.replaceAll(' ', '').match(/00|./g) ?? []) {
    out = press(out, (k === '>' ? 'next' : k === '<' ? 'back' : k) as Key)
  }
  return out
}
const start = (keys = '') => type(freshDraft(), keys)
const gengar: Picked = { itemId: 'g', owner: 'p1', name: 'Gengar 284/217', price: 136400, worth: 124000 }
const lucario: Picked = { itemId: 'l', owner: 'p2', name: 'Lucario SWSH291', price: 3500, worth: 3200 }
const cents = (d: Draft, side: 'out' | 'in') => amounts(d, side).map((a) => a.cents)

describe('typing', () => {
  it('reads digits, cents and double zero', () => {
    expect(cents(start('45'), 'out')).toEqual([4500])
    expect(cents(start('12.5'), 'out')).toEqual([1250])
    expect(cents(start('12.505'), 'out')).toEqual([1250])
    expect(cents(start('100'), 'out')).toEqual([10000])
    expect(cents(start('.50'), 'out')).toEqual([50])
  })
  it('ignores leading zeros, a second point and anything over six figures', () => {
    expect(start('007').typing).toBe('7')
    expect(start('00').typing).toBe('')
    expect(start('1.2.3').typing).toBe('1.23')
    expect(start('12345678').typing).toBe('123456')
  })
  it('adds up like an adding machine', () => {
    expect(cents(start('45+30+20'), 'out')).toEqual([4500, 3000, 2000])
    expect(sums(start('45+30+20')).out).toBe(9500)
  })
  it('plus again repeats the last amount', () => {
    expect(cents(start('5+++'), 'out')).toEqual([500, 500, 500])
  })
  it('plus on nothing does nothing', () => {
    expect(start('+')).toEqual(freshDraft())
    expect(cents(start('0+'), 'out')).toEqual([])
  })
  it('backspace rubs out digits, then reopens the amount before', () => {
    expect(start('45+30<').typing).toBe('3')
    const d = start('45+30<<')
    expect(d.typing).toBe('')
    expect(cents(d, 'out')).toEqual([4500])
    expect(type(d, '<').typing).toBe('4')
    expect(cents(type(d, '<<'), 'out')).toEqual([])
  })
})

describe('moving between rows', () => {
  it('Next goes out, in, cash and round again', () => {
    expect(start('>').field).toBe('in')
    expect(start('>>').field).toBe('cash')
    expect(start('>>>').field).toBe('out')
  })
  it('keeps what was typed on each side', () => {
    const d = start('100>40+40')
    expect(cents(d, 'out')).toEqual([10000])
    expect(cents(d, 'in')).toEqual([4000, 4000])
  })
  it('coming back to a single amount lets you type over it', () => {
    const d = focus(start('45>30'), 'out')
    expect(d.open).toBe(true)
    expect(cents(type(d, '60'), 'out')).toEqual([6000])
  })
  it('coming back to several amounts adds another instead', () => {
    const d = focus(start('45+30>10'), 'out')
    expect(cents(type(d, '20'), 'out')).toEqual([4500, 3000, 2000])
  })
  it('tapping the row you are already typing in changes nothing', () => {
    const d = start('45')
    expect(focus(d, 'out')).toBe(d)
  })
})

describe('the sum', () => {
  it('a sale: they pay what the cards are priced at', () => {
    expect(sums(start('45'))).toMatchObject({ kind: 'sale', out: 4500, in: 0, cash: 4500, payer: 'they', missing: null })
  })
  it('a buy: we pay the percentage, in whole dollars', () => {
    const d = setRate(start('>45+30+12.50'), 75)
    expect(sums(d)).toMatchObject({ kind: 'buy', in: 8750, inCount: 3, rate: 75, credit: 6600, cash: -6600, payer: 'we', missing: null })
  })
  it('a trade: the brief\'s own example', () => {
    const d = setRate(type(pickCard(start(), gengar), '+45>600+350+120'), 85)
    expect(sums(d)).toMatchObject({ kind: 'trade', out: 140900, in: 107000, inCount: 3, credit: 91000, cash: 49900, payer: 'they' })
  })
  it('even swap', () => {
    const s = sums(start('80>100'))
    expect(s).toMatchObject({ kind: 'trade', cash: 0, payer: 'nobody', missing: null })
    expect(waysToPay(s)).toEqual([])
  })
  it('trade in their favour: we pay', () => {
    expect(sums(start('100>200'))).toMatchObject({ cash: -6000, payer: 'we' })
  })
  it('at 100 percent cents are kept; otherwise the offer is in whole dollars', () => {
    expect(sums(setRate(start('>12.50'), 100)).credit).toBe(1250)
    expect(sums(setRate(start('>12.50'), 80)).credit).toBe(1000)
    expect(sums(setRate(start('>87.50'), 75)).credit).toBe(6600)
  })
  it('remembers one percentage for buying and another for trading', () => {
    let d = setRate(start('>100'), 75)
    expect(d.rates).toEqual({ cash: 75, trade: START_RATES.trade })
    d = setRate(type(clearDraft(d), '50>100'), 85)
    expect(d.rates).toEqual({ cash: 75, trade: 85 })
    expect(clearDraft(d).rates).toEqual({ cash: 75, trade: 85 })
  })
})

describe('offers', () => {
  it('a new phone never opens by offering full price', () => {
    expect(sums(start('>100'))).toMatchObject({ kind: 'buy', cash: -7000 })
    expect(sums(start('50>100'))).toMatchObject({ kind: 'trade', cash: -3000 })
  })
  it('a buy knows what the same cards would get in a trade', () => {
    const d = { ...start('>45+30+12.50'), rates: { cash: 75, trade: 85 } }
    expect(sums(d)).toMatchObject({ cash: -6600, inTrade: 7400 })
  })
  it('"would you take 90?" sets the cash in whole dollars, and can be changed', () => {
    let d = takePercent(start('45+30+20'), 90)
    expect(d.field).toBe('cash')
    expect(sums(d)).toMatchObject({ kind: 'sale', cash: 8600, percent: 91 })
    d = takePercent(d, 80)
    expect(sums(d).cash).toBe(7600)
    d = press(press(d, '8'), '5') // typing goes over the top
    expect(sums(d).cash).toBe(8500)
    expect(sums(press(press(d, 'back'), 'back')).cash).toBe(9500)
  })
})

describe('loose cards in a haggled sale', () => {
  const wentFor = (keys: string) => looseWentFor(start(keys))
  it('leave at the price agreed, or at the sticker when nothing was haggled', () => {
    expect(wentFor('45+30+20')).toBe(9500)
    expect(wentFor('45+30+20>>85')).toBe(8500)
    expect(wentFor('45>>50')).toBe(5000)
  })
  it('keep the price put on them when they are traded or given away', () => {
    expect(wentFor('100>100>30')).toBe(10000)
    expect(wentFor('10>>0')).toBe(1000)
  })
  it('take only their share of the discount when a listed card is in the deal', () => {
    const d = type(pickCard(start(), lucario), '+65>>90')
    expect(looseWentFor(d)).toBe(5850)
    expect(sums(d).outWorth).toBe(3200 + 5850)
  })
})

describe('a deal the count turned up', () => {
  it('starts as cash over or short, ready to be explained', () => {
    expect(sums(missedDeal(6200, START_RATES))).toMatchObject({ kind: 'sale', out: 6200, cash: 6200, missing: null })
    expect(sums(missedDeal(-4000, START_RATES))).toMatchObject({ kind: 'buy', cash: -4000, missing: 'what-for' })
  })
})

describe('counting the till', () => {
  const sum = (d: Draft) => sums(d).out
  it('multiplies what was typed by the note, and adds loose change', () => {
    let d = countNotes(start('7'), 100)
    d = countNotes(type(d, '8'), 50)
    d = countNotes(d, 20)
    d = type(d, '3.40')
    expect(sum(d)).toBe(70000 + 40000 + 2000 + 340)
    expect(countNotes(start('0'), 100).out).toEqual([])
  })
})

describe('the percentages', () => {
  it('come back as they were, or start sensibly', () => {
    expect(reviveRates('{"cash":75,"trade":85}')).toEqual({ cash: 75, trade: 85 })
    for (const bad of [null, '', '{', '{"cash":0,"trade":900}', '[]', '{"cash":"75"}']) expect(reviveRates(bad)).toEqual(START_RATES)
  })
})

describe('haggling', () => {
  it('typing the cash replaces the worked-out figure and shows the real percentage', () => {
    expect(sums(start('45+30+20>>85'))).toMatchObject({ kind: 'sale', out: 9500, cash: 8500, typed: true, percent: 89 })
    expect(sums(start('>100>70'))).toMatchObject({ kind: 'buy', cash: -7000, percent: 70 })
    expect(sums(start('100>80>40'))).toMatchObject({ kind: 'trade', cash: 4000, percent: 75 })
  })
  it('rubbing the cash out goes back to the sum', () => {
    expect(sums(start('45>>40<<'))).toMatchObject({ cash: 4500, typed: false, percent: null })
  })
  it('backspace on an empty cash row also clears an agreed figure', () => {
    const d = focus(focus(start('45>>40'), 'out'), 'cash')
    expect(sums(d).cash).toBe(4000)
    expect(sums(press(d, 'back')).cash).toBe(4500)
  })
  it('choosing a percentage after haggling works the cash out again', () => {
    expect(sums(setRate(start('>100>55'), 60))).toMatchObject({ cash: -6000, typed: false })
  })
  it('flipping who pays asks for the amount rather than guessing', () => {
    const d = setPayer(start('100>90'), 'we')
    expect(sums(d)).toMatchObject({ cash: 0, missing: 'amount' })
    expect(sums(type(d, '20'))).toMatchObject({ cash: -2000, missing: null })
  })
  it('giving a card away is allowed when zero is typed', () => {
    expect(sums(start('45>>0'))).toMatchObject({ kind: 'sale', cash: 0, payer: 'nobody', missing: null })
  })
  it('will not log a sale where we pay, or a buy where they pay', () => {
    expect(sums(type(setPayer(start('45'), 'we'), '20')).missing).toBe('cards-in')
    expect(sums(type(setPayer(start('>45'), 'they'), '20')).missing).toBe('cards-out')
  })
})

describe('cash on its own', () => {
  it('they paid: the cards were worth that', () => {
    expect(sums(start('>>45'))).toMatchObject({ kind: 'sale', out: 4500, outWorth: 4500, cash: 4500, missing: null })
  })
  it('we paid: ask whether it was cards or a cost', () => {
    const d = type(setPayer(start(), 'we'), '450')
    expect(sums(d).missing).toBe('what-for')
    expect(sums(asCards(d))).toMatchObject({ kind: 'buy', in: 45000, inCount: 1, cash: -45000, missing: null })
    expect(sums(asCost(d, 'Table'))).toMatchObject({ kind: 'cost', cash: -45000, missing: null })
  })
  it('a cost can be started first and the amount typed after', () => {
    const d = asCost(start(), 'Parking')
    expect(sums(d)).toMatchObject({ kind: 'cost', missing: 'amount' })
    expect(sums(type(d, '18'))).toMatchObject({ kind: 'cost', cash: -1800, missing: null })
    expect(waysToPay(sums(type(d, '18')))).toEqual(['cash', 'payid', 'card'])
  })
  it('typing cards after picking a cost drops the cost', () => {
    const d = type(focus(asCost(start(), 'Parking'), 'out'), '45')
    expect(d.cost).toBeNull()
    expect(sums(d).kind).toBe('sale')
  })
})

describe('cards from the stock list', () => {
  it('goes in at its sticker price and can be typed straight over', () => {
    const d = pickCard(start(), gengar)
    expect(sums(d)).toMatchObject({ out: 136400, outWorth: 124000, cash: 136400 })
    const cheaper = type(d, '1300')
    expect(sums(cheaper)).toMatchObject({ out: 130000, outWorth: 124000, cash: 130000 })
    expect(amounts(cheaper, 'out')[0]!.picked?.itemId).toBe('g')
  })
  it('takes on a price that was already typed', () => {
    const d = pickCard(start('45+32'), lucario)
    expect(cents(d, 'out')).toEqual([4500, 3200])
    expect(amounts(d, 'out')[1]!.picked?.itemId).toBe('l')
    expect(cents(type(d, '+10'), 'out')).toEqual([4500, 3200, 1000])
  })
  it('two cards in a row keep their own prices', () => {
    const d = pickCard(pickCard(start(), gengar), lucario)
    expect(cents(d, 'out')).toEqual([136400, 3500])
    expect(takenCounts(d).get('g')).toBe(1)
  })
  it('plus after a picked card does not add it twice', () => {
    expect(cents(type(pickCard(start(), lucario), '+'), 'out')).toEqual([3500])
    expect(cents(type(pickCard(start(), lucario), '+5'), 'out')).toEqual([3500, 500])
  })
  it('backspace while retyping a price falls back to the sticker, then removes the card', () => {
    const d = type(pickCard(start(), lucario), '30<<')
    expect(cents(d, 'out')).toEqual([3500])
    expect(cents(press(d, 'back'), 'out')).toEqual([])
  })
  it('picking from another row puts it on Out', () => {
    const d = pickCard(start('45>20'), lucario)
    expect(d.field).toBe('out')
    expect(cents(d, 'out')).toEqual([4500, 3500])
    expect(cents(d, 'in')).toEqual([2000])
  })
  it('one amount can be removed without touching the rest', () => {
    const d = start('45+30+20')
    expect(cents(dropAmount(d, 'out', 0), 'out')).toEqual([3000, 2000])
    expect(cents(dropAmount(d, 'out', 2), 'out')).toEqual([4500, 3000])
  })
})

describe('naming a card coming in', () => {
  it('names the amount just typed and moves on to the next', () => {
    const d = nameCard(start('>600'), 0, ' Umbreon 215/203 ')
    expect(amounts(d, 'in')).toEqual([{ cents: 60000, name: 'Umbreon 215/203' }])
    expect(amounts(type(d, '350'), 'in')).toEqual([{ cents: 60000, name: 'Umbreon 215/203' }, { cents: 35000 }])
    expect(amounts(type(d, '+350'), 'in')).toEqual([{ cents: 60000, name: 'Umbreon 215/203' }, { cents: 35000 }])
  })
  it('keeps the name when the amount is corrected', () => {
    const d = nameCard(start('>600'), 0, 'Umbreon')
    expect(amounts(type(d, '<<50'), 'in')).toEqual([{ cents: 65000, name: 'Umbreon' }])
    expect(amounts(type(focus(focus(d, 'cash'), 'in'), '580'), 'in')).toEqual([{ cents: 58000, name: 'Umbreon' }])
  })
  it('an empty name takes it off the list again', () => {
    const d = nameCard(start('>600+350'), 1, 'Mew')
    expect(amounts(nameCard(d, 1, ''), 'in')).toEqual([{ cents: 60000 }, { cents: 35000 }])
  })
})

describe('figures typed after picking cards', () => {
  it('reprice the one card there is', () => {
    expect(cents(type(pickCard(start(), gengar), '1200'), 'out')).toEqual([120000])
  })
  it('are the price agreed for the lot once there is more than that', () => {
    const two = type(pickCard(pickCard(start(), gengar), lucario), '1300')
    expect(cents(two, 'out')).toEqual([136400, 3500])
    expect(sums(two)).toMatchObject({ out: 139900, cash: 130000, typed: true })
    const traded = type(pickCard(start('>100>'), lucario), '30')
    expect(cents(traded, 'out')).toEqual([3500])
    expect(sums(traded).cash).toBe(-3000) // theirs is worth more, so what is typed is what we pay
  })
  it('a figure that cannot be that card\'s price stays its own card', () => {
    const d = pickCard(start('10'), gengar)
    expect(cents(d, 'out')).toEqual([1000, 136400])
    expect(cents(pickCard(start('1200'), gengar), 'out')).toEqual([120000])
  })
  it('plus on a selected amount starts another one rather than copying it', () => {
    const d = type(focus(start('45>30'), 'out'), '+20')
    expect(cents(d, 'out')).toEqual([4500, 2000])
  })
})

describe('putting a deal back to correct it', () => {
  const again = (keys: string) => revisit(start(keys))
  it('selects the one amount there is, so the next digit replaces it', () => {
    expect(cents(type(again('54'), '45'), 'out')).toEqual([4500])
    expect(cents(type(again('>54'), '45'), 'in')).toEqual([4500])
  })
  it('otherwise selects the cash, which is what was agreed', () => {
    const many = type(again('45+30'), '70')
    expect(cents(many, 'out')).toEqual([4500, 3000])
    expect(sums(many).cash).toBe(7000)
    expect(sums(type(again('54>>50'), '45'))).toMatchObject({ out: 5400, cash: 4500 })
    expect(sums(type(again('100>40'), '65')).cash).toBe(6500)
  })
  it('keeps a picked card picked', () => {
    const d = type(revisit(pickCard(start(), lucario)), '30')
    expect(amounts(d, 'out')).toMatchObject([{ cents: 3000, picked: { itemId: 'l' } }])
  })
  it('keeps a cost a cost', () => {
    const d = type(revisit(type(asCost(start(), 'Table'), '180')), '150')
    expect(sums(d)).toMatchObject({ kind: 'cost', cash: -15000 })
  })
})

describe('whose deal', () => {
  it('follows the picked card, then the phone, unless chosen by hand', () => {
    expect(whoseDeal(start('45'), 'p1')).toBe('p1')
    expect(whoseDeal(pickCard(start(), lucario), 'p1')).toBe('p2')
    expect(whoseDeal(pickCard(pickCard(start(), lucario), gengar), 'p1')).toBe('p1')
    expect(whoseDeal(setWhose(pickCard(start(), lucario), 'p1'), 'p1')).toBe('p1')
  })
})

describe('remembering a half-typed deal', () => {
  it('survives a reload exactly', () => {
    const d = setRate(type(pickCard(start(), gengar), '+45>600+350+12'), 85)
    expect(reviveDraft(JSON.stringify(d), d.rates)).toEqual(d)
  })
  it('keeps the percentage it was being done at, not the last one used since', () => {
    const d = setRate(start('>100'), 60)
    expect(reviveDraft(JSON.stringify(d), { cash: 90, trade: 90 }).rates).toEqual(d.rates)
  })
  it('throws away anything damaged', () => {
    const rates = { cash: 80, trade: 90 }
    for (const bad of [null, '', '{', '{}', '[]', 'null', JSON.stringify({ ...freshDraft(), out: [{ cents: 'x' }] }), JSON.stringify({ ...freshDraft(), typing: '1e9' })]) {
      expect(reviveDraft(bad, rates)).toEqual(freshDraft(rates))
    }
  })
  it('knows when nothing has been entered', () => {
    expect(isEmpty(start())).toBe(true)
    expect(isEmpty(start('4'))).toBe(false)
    expect(isEmpty(start('4<'))).toBe(true)
    expect(isEmpty(start('>>'))).toBe(true)
  })
})
