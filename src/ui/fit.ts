/**
 * The cash figure is set as big as the screen's height allows, and shrinks only when it would not
 * fit across.
 *
 * Widths of SN Pro's heavy figures, in thousandths of the type size.
 */
const WIDTHS: Record<string, number> = {
  0: 600, 1: 453, 2: 590, 3: 591, 4: 598, 5: 600, 6: 600, 7: 560, 8: 600, 9: 601, ',': 269, '.': 269,
}
const DOLLAR = 382 // the small $ and its gap
const TIGHT = 30 // letter spacing taken off every figure

export const figureCap = (height: number = window.innerHeight): number => (height <= 690 ? 48 : height <= 759 ? 68 : 84)

export function fitFigure(figure: string, room: number, size: number): { fontSize: number } {
  const ems = [...figure].reduce((n, ch) => n + (WIDTHS[ch] ?? 600) - TIGHT, DOLLAR) / 1000
  return { fontSize: Math.min(size, Math.floor(room / ems)) }
}
