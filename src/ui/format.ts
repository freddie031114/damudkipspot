import { money } from '../domain/money'

/** "45", "1,409", "87.50": an amount without its dollar sign, for tapes and columns. */
export const bare = (cents: number): string => money(Math.abs(cents)).slice(1)

export const clock = (at: number): string => new Date(at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })
export const weekday = (at: number): string => new Date(at).toLocaleDateString('en-AU', { weekday: 'long' })
export const dayMonth = (at: number): string => new Date(at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })

