export type Person = 'p1' | 'p2'
export const PEOPLE: readonly Person[] = ['p1', 'p2']
export const NAME: Record<Person, string> = { p1: 'Freddie', p2: 'Ferrell' }

/** An amount for each of them, in cents. */
export type PerPerson = Record<Person, number>
export const nobody = (): PerPerson => ({ p1: 0, p2: 0 })
export const both = (n: PerPerson): number => n.p1 + n.p2
