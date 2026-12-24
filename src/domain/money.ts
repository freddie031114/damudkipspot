/** Money is integer cents (AUD) everywhere. Never use floats for stored values. */

const whole = new Intl.NumberFormat('en-AU', { maximumFractionDigits: 0 })
const exact = new Intl.NumberFormat('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const digits = (cents: number) => (cents % 100 === 0 ? whole : exact).format(Math.abs(cents) / 100)

/** "$45", "$87.50", "−$1,409". Cents only show when there are some. */
export const money = (cents: number): string => (cents < 0 ? '−$' : '$') + digits(cents)

/** A change: "+$45", "−$18", "$0". */
export const signed = (cents: number): string => (cents > 0 ? '+' : '') + money(cents)

/**
 * Parse messy price text into cents. Accepts "$1,240", "30$", "$32.00", "1750", " $ 9.5 ".
 * Returns null when there is no usable number.
 */
export function parseMoney(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null
  if (typeof input === 'number') return Number.isFinite(input) ? Math.round(input * 100) : null
  const cleaned = input.replace(/[\s$,]/g, '').replace('−', '-')
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(cleaned)) return null
  // Round via string math on cents to avoid binary float drift (e.g. 1.005).
  const [head = '', frac = ''] = cleaned.replace('-', '').split('.')
  const cents = Number(head || '0') * 100 + Math.round(Number(`0.${frac || '0'}`) * 100)
  return cleaned.startsWith('-') && cents !== 0 ? -cents : cents
}

/** Splits `total` across `weights` so the parts add up exactly (largest remainder). Works for negative totals too. */
export function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0)
  if (sum <= 0) return weights.map(() => 0)
  if (total < 0) return allocate(-total, weights).map((n) => (n === 0 ? 0 : -n))
  const shares = weights.map((w) => (total * w) / sum)
  const parts = shares.map(Math.floor)
  const left = total - parts.reduce((a, b) => a + b, 0)
  const order = shares.map((e, i) => ({ i, frac: e - Math.floor(e) })).sort((a, b) => b.frac - a.frac || a.i - b.i)
  for (const { i } of order.slice(0, left)) parts[i]! += 1
  return parts
}
