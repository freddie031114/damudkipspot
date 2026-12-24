/**
 * The cash figure keeps its height and fills the line. More digits make it narrower, never shorter,
 * until the font runs out of narrow and it has to shrink.
 *
 * Widths of the bold figures in Special Gothic at 75, 100 and 125%, in thousandths of the type size.
 */
const WIDTHS: Record<string, readonly [number, number, number]> = {
  0: [502, 666, 912], 1: [291, 373, 479], 2: [447, 581, 787], 3: [463, 614, 825], 4: [460, 656, 857],
  5: [459, 605, 812], 6: [480, 621, 834], 7: [407, 527, 722], 8: [488, 622, 867], 9: [477, 620, 835],
  ',': [200, 261, 286], '.': [199, 260, 285],
}
const DOLLAR = 434 // the $ is always set at 75%
const BLANK = 52 // white space built into the outermost figures

export function fitFigure(figure: string, room: number, size: number): { fontSize: number; fontStretch: string } {
  const space = ((room - 0.5) / size) * 1000 + BLANK - DOLLAR
  const [narrow, normal, wide] = ([0, 1, 2] as const).map((i) => [...figure].reduce((n, ch) => n + (WIDTHS[ch]?.[i] ?? 0), 0)) as [number, number, number]
  const between = (from: number, a: number, b: number) => ({ fontSize: size, fontStretch: `${(from + (25 * (space - a)) / (b - a)).toFixed(2)}%` })
  if (space >= wide) return { fontSize: size, fontStretch: '125%' }
  if (space >= normal) return between(100, normal, wide)
  if (space >= narrow) return between(75, narrow, normal)
  return { fontSize: Math.floor(size * ((space + DOLLAR) / (narrow + DOLLAR))), fontStretch: '75%' }
}
