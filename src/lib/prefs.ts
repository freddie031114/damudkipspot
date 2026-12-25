/** Things this phone remembers about itself: who holds it and how the screen looks. Same keys as the old app. */
import { useState } from 'react'
import { PEOPLE, type Person } from '../domain/person'

const WHO = 'damudkipspot.actingProfile'
const THEME = 'damudkipspot.theme'
export type Theme = 'auto' | 'light' | 'dark'

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
const write = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    /* Storage is off: it lasts as long as the page does. */
  }
}

export function usePerson(): [Person | null, (p: Person) => void] {
  const [me, setMe] = useState<Person | null>(() => PEOPLE.find((p) => p === read(WHO)) ?? null)
  return [me, (p) => { write(WHO, p); setMe(p) }]
}

const dark = () => matchMedia('(prefers-color-scheme: dark)')
const chosen = (): Theme => {
  const v = read(THEME)
  return v === 'light' || v === 'dark' ? v : 'auto'
}

function paint(theme: Theme) {
  const on = theme === 'dark' || (theme === 'auto' && dark().matches)
  document.documentElement.classList.toggle('dark', on)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', on ? '#0b0c10' : '#f1f2f5')
}

/** Called once before the first render, so the page never flashes the wrong way round. */
export function initTheme() {
  paint(chosen())
  dark().addEventListener('change', () => paint(chosen()))
}

export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>(chosen)
  return [theme, (t) => { write(THEME, t === 'auto' ? null : t); paint(t); setTheme(t) }]
}
