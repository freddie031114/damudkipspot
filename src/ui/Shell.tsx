import { lazy, Suspense, useEffect, useState } from 'react'
import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import type { InventoryRow } from '../data/derive'
import { useStore } from '../data/store'
import { DEFAULT_NAMES, PROFILE_IDS, useActingProfile, type ProfileId } from '../lib/profile'
import { applyPwaUpdate, PWA_UPDATE_EVENT } from '../lib/pwa'
import { useIsMobile } from '../lib/useMedia'
import { Home } from '../pages/Home'
import { Stock } from '../pages/Stock'
import { Deals } from '../pages/Deals'
import { Costs } from '../pages/Costs'
import { Settings } from '../pages/Settings'
import { isTyping, Modal } from './common'
import { DealForm } from './DealForm'
import { Icon } from './icons'
import { ItemEditor } from './ItemEditor'
import { Wordmark } from './Logo'
import { MobileChrome } from './MobileChrome'
import { QuickAdd } from './QuickAdd'
import { UiContext } from './UiContext'

// The spreadsheet importer is only needed once, so it loads on demand.
const ImportWizard = lazy(() => import('./ImportWizard').then((m) => ({ default: m.ImportWizard })))

function UpdateBanner() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const on = () => setReady(true)
    window.addEventListener(PWA_UPDATE_EVENT, on)
    return () => window.removeEventListener(PWA_UPDATE_EVENT, on)
  }, [])
  if (!ready) return null
  return (
    <div role="status" className="flex items-center justify-center gap-3 bg-brand px-4 py-1.5 text-sm text-brand-fg">
      A new version is ready.
      <button className="rounded-md border border-current px-2 py-0.5 font-semibold" onClick={applyPwaUpdate}>Reload now</button>
      <span className="opacity-80">Finish any deal first.</span>
    </div>
  )
}

function StatusPill() {
  const { online, pending } = useStore()
  const text = !online ? (pending ? 'Offline · saved here, will sync' : 'Offline') : pending ? 'Syncing…' : 'All changes synced'
  const dot = !online ? 'bg-accent' : pending ? 'bg-brand' : 'bg-emerald-400'
  return (
    <span role="status" className="flex items-center gap-2 text-xs text-side-ink/90">
      <span className={`h-2 w-2 rounded-full ${dot} ${pending ? 'animate-pulse' : ''}`} />
      {text}
    </span>
  )
}

function Toasts() {
  const { toast, dismissToast } = useStore()
  if (!toast) return null
  return (
    <div role="status" aria-live="polite" className={`fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-xl px-4 py-2.5 text-sm shadow-pop max-md:bottom-24 max-md:left-3 max-md:right-3 max-md:translate-x-0 max-md:justify-between ${toast.error ? 'bg-red-600 text-white' : 'bg-ink text-page'}`}>
      <span>{toast.text}</span>
      {toast.undo && <button className="font-semibold underline underline-offset-2" onClick={() => { toast.undo!(); dismissToast() }}>Undo</button>}
      <button aria-label="Dismiss" className="opacity-70 hover:opacity-100" onClick={dismissToast}>×</button>
    </div>
  )
}

const NAV: { to: string; label: string; icon: keyof typeof Icon; end?: boolean }[] = [
  { to: '/', label: 'Home', icon: 'dashboard', end: true },
  { to: '/stock', label: 'Stock', icon: 'inventory' },
  { to: '/deals', label: 'Deals', icon: 'cash' },
  { to: '/costs', label: 'Costs', icon: 'expenses' },
  { to: '/settings', label: 'Settings', icon: 'settings' },
]

type Modal_ = null | { kind: 'add' } | { kind: 'deal'; row?: InventoryRow } | { kind: 'import' }

export function Shell({ email, onSignOut }: { email: string; onSignOut?: () => void }) {
  const { acting, setActing } = useActingProfile()
  const { undo, canUndo, pending } = useStore()
  const isMobile = useIsMobile()
  const [modal, setModal] = useState<Modal_>(null)
  const [itemId, setItemId] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !isTyping(e.target)) { e.preventDefault(); undo() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo])

  // Warn before closing the tab while changes are still waiting to sync.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (pending) e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [pending])

  const ui = {
    openItem: (id: string) => setItemId(id),
    openDeal: (row?: InventoryRow) => setModal({ kind: 'deal', row }),
    openAdd: () => setModal({ kind: 'add' }),
    openImport: () => setModal({ kind: 'import' }),
  }
  const close = () => setModal(null)
  const signOut = onSignOut && (() => { if (!pending || confirm('Some changes have not synced yet. Signing out now may lose them. Sign out anyway?')) onSignOut() })

  const routes = (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/stock" element={<Stock />} />
      <Route path="/deals" element={<Deals />} />
      <Route path="/costs" element={<Costs />} />
      <Route path="/settings" element={<Settings email={email} onSignOut={signOut} />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
  const overlays = (
    <>
      {modal?.kind === 'add' && <QuickAdd onClose={close} />}
      {modal?.kind === 'deal' && <Modal title="Log a deal" wide onClose={close}><DealForm initial={modal.row} onLogged={close} /></Modal>}
      {itemId && <ItemEditor itemId={itemId} onClose={() => setItemId(null)} />}
      <Suspense fallback={null}>{modal?.kind === 'import' && <ImportWizard onClose={close} />}</Suspense>
      <Toasts />
    </>
  )

  if (isMobile) {
    return (
      <UiContext.Provider value={ui}>
        <MobileChrome banner={<UpdateBanner />}><Suspense fallback={<p className="p-6 opacity-70">Loading…</p>}>{routes}</Suspense></MobileChrome>
        {overlays}
      </UiContext.Provider>
    )
  }

  return (
    <UiContext.Provider value={ui}>
      <div className="flex h-dvh flex-col">
        <UpdateBanner />
        <div className="flex min-h-0 flex-1">
          <aside className="flex w-56 shrink-0 flex-col bg-side px-3 py-4 text-side-ink" aria-label="Sidebar">
            <div className="px-2 pb-5 text-white"><Wordmark /></div>
            <nav className="flex flex-1 flex-col gap-0.5" aria-label="Screens">
              {NAV.map((n) => (
                <NavLink key={n.to} to={n.to} end={n.end}
                  className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${isActive ? 'bg-white/12 font-medium text-white shadow-[inset_3px_0_0_var(--accent)]' : 'text-side-ink/80 hover:bg-white/8 hover:text-white'}`}>
                  {Icon[n.icon](18)}{n.label}
                </NavLink>
              ))}
            </nav>
            <div className="mt-3 space-y-3 border-t border-white/10 pt-3">
              <StatusPill />
              <button onClick={undo} disabled={!canUndo} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-white/10 disabled:opacity-40" aria-label="Undo">{Icon.undo(16)}Undo</button>
              <label className="flex items-center gap-2 rounded-xl bg-white/5 px-2 py-1.5">
                <span className="min-w-0 flex-1">
                  <span className="block text-[10px] uppercase tracking-widest text-side-ink/60">Using as</span>
                  <select aria-label="Acting profile" className="w-full cursor-pointer bg-transparent text-sm font-medium text-white outline-none" value={acting ?? ''} onChange={(e) => setActing(e.target.value as ProfileId)}>
                    {PROFILE_IDS.map((p) => <option key={p} value={p} className="text-black">{DEFAULT_NAMES[p]}</option>)}
                  </select>
                </span>
              </label>
            </div>
          </aside>
          <div className="flex min-w-0 flex-1 flex-col"><Suspense fallback={<p className="p-6 opacity-70">Loading…</p>}>{routes}</Suspense></div>
        </div>
        {overlays}
      </div>
    </UiContext.Provider>
  )
}
