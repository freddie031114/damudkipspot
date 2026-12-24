import { useEffect, useState } from 'react'
import { useStore } from '../data/store'
import { logDraft, type Change } from '../data/writes'
import { freshDraft, isEmpty, reviveDraft, reviveRates, revisit, type Draft, type Method } from '../domain/draft'
import { reopen } from '../domain/settle'

const DEAL = 'damudkipspot.deal'
const ASIDE = 'damudkipspot.aside'
const RATES = 'damudkipspot.rates'

const rates = () => reviveRates(localStorage.getItem(RATES))
const keep = (key: string, value: unknown) => {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* Storage is full or off: the deal still works, it just will not survive a restart. */
  }
}

/**
 * The deal being typed on this phone. It is written down on every key, so looking up a price in
 * another app, or the phone closing this one, never loses it.
 */
export function useRegister() {
  const { save, undo, raw, ready } = useStore()
  const [d, setDraft] = useState<Draft>(() => reviveDraft(localStorage.getItem(DEAL), rates()))
  /** One deal set aside: cleared while someone thinks about it, or interrupted to fix another. */
  const [aside, setAside] = useState<Draft | null>(() => {
    const saved = reviveDraft(localStorage.getItem(ASIDE), rates())
    return isEmpty(saved) ? null : saved
  })
  const [logged, setLogged] = useState<{ change: Change; draft: Draft; at: number } | null>(null)
  /** Why the last tap on a pay key did nothing. Said where the thumb is, until the deal is touched again. */
  const [problem, setProblem] = useState('')

  useEffect(() => keep(DEAL, isEmpty(d) ? null : d), [d])
  useEffect(() => keep(ASIDE, aside), [aside])
  // Fixing an old deal brings back the percentage it was done at. That one is not for keeping.
  useEffect(() => { if (!d.fixes) keep(RATES, d.rates) }, [d.rates, d.fixes])

  const change = (next: Draft | ((d: Draft) => Draft)) => {
    setProblem('')
    setDraft(next)
  }
  const start = (next: Draft) => {
    if (!isEmpty(d) && !d.fixes) setAside(d)
    change(next)
  }
  return {
    d, aside, logged, problem,
    change,
    /** Puts something else on the register, keeping what was there. */
    start,
    clear: () => start(freshDraft(rates())),
    bringBack() {
      if (!aside) return
      setAside(null)
      setDraft(aside)
    },
    drop: () => setAside(null),
    log(method: Method) {
      // Fixing needs the entry it replaces, which may not have been read yet just after opening the app.
      if (d.fixes && !ready) return setProblem('Still loading. Try again.')
      try {
        const made = save((ctx) => logDraft(ctx, d, method, raw))
        if (made) setLogged({ change: made, draft: d, at: Date.now() })
      } catch (e) {
        return setProblem((e as Error).message) // the deal stays on the register
      }
      change(freshDraft(d.fixes ? rates() : d.rates))
      navigator.vibrate?.(30)
    },
    /** Takes the last deal back out and puts it on the register again. */
    undoLogged() {
      if (!logged) return
      undo(logged.change)
      setLogged(null)
      // Undoing a fix brings the old deal back under a new id, so there is nothing left to fix.
      if (!logged.draft.fixes) start(revisit(logged.draft))
    },
    /** Opens a deal or cost from the log. False when it cannot be opened. */
    fix(entryId: string): boolean {
      const again = reopen(raw, entryId, rates())
      if (again) start(revisit(again))
      return again !== null
    },
  }
}
export type Register = ReturnType<typeof useRegister>
