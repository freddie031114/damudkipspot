import { registerSW } from 'virtual:pwa-register'

/**
 * Updates install themselves the next time the app is out of sight, so nobody ever has to be told
 * about one. Whatever was on the register is kept on the phone and is still there afterwards.
 */
export function initPwa() {
  if (!import.meta.env.PROD) return
  let ready = false
  let registration: ServiceWorkerRegistration | undefined
  const update = registerSW({
    onNeedRefresh() {
      ready = true
      if (document.hidden) void update(true)
    },
    onRegisteredSW: (_url, r) => { registration = r },
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (ready) void update(true) }
    else if (navigator.onLine) void registration?.update().catch(() => {})
  })
}
