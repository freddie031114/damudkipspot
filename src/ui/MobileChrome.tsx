import type { ReactNode } from 'react'
import { NavLink } from 'react-router-dom'
import { useStore } from '../data/store'
import { Icon } from './icons'
import { Wordmark } from './Logo'

const tab = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] ${isActive ? 'font-semibold text-brand' : 'opacity-70'}`

/** The phone layout: a slim top bar, the screen, and a bottom tab bar with Deal in the middle. */
export function MobileChrome({ banner, children }: { banner?: ReactNode; children: ReactNode }) {
  const { undo, canUndo, pending, online } = useStore()
  const dot = !online ? 'bg-accent' : pending ? 'bg-brand animate-pulse' : 'bg-emerald-400'
  const status = !online ? 'Offline: saved on this phone' : pending ? 'Syncing…' : 'All changes synced'
  return (
    <div className="flex h-dvh flex-col">
      {banner}
      <header className="shrink-0 border-b border-line bg-surface pt-[env(safe-area-inset-top)]">
        <div className="flex items-center gap-2 px-3 py-2">
          <span className="flex-1 text-ink"><Wordmark /></span>
          <span role="status" aria-label={status} title={status} className={`h-2.5 w-2.5 rounded-full ${dot}`} />
          <button aria-label="Undo" onClick={undo} disabled={!canUndo} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl hover:bg-hover disabled:opacity-30">{Icon.undo(20)}</button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      <nav className="relative z-20 shrink-0 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]" aria-label="Screens (mobile)">
        <div className="grid grid-cols-5 items-end">
          <NavLink to="/" end className={tab}>{Icon.dashboard(22)}Home</NavLink>
          <NavLink to="/stock" className={tab}>{Icon.inventory(22)}Stock</NavLink>
          <NavLink to="/deals" aria-label="Log a deal" className={({ isActive }) => `flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${isActive ? 'text-brand' : ''}`}>
            <span className="-mt-5 flex h-12 w-12 items-center justify-center rounded-full bg-accent text-[#2b1600] shadow-pop active:scale-95">{Icon.cash(24)}</span>Deal
          </NavLink>
          <NavLink to="/costs" className={tab}>{Icon.expenses(22)}Costs</NavLink>
          <NavLink to="/settings" className={tab}>{Icon.settings(22)}Settings</NavLink>
        </div>
      </nav>
    </div>
  )
}
