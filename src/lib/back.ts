import { useEffect, useRef } from 'react'

/**
 * Android's back button closes whatever is open (a sheet, then the tab) instead of leaving the app.
 *
 * While anything is open there is exactly one extra history entry. Going back uses it up, which closes
 * the top layer; if more are open it is put back for the next press.
 */
const layers: (() => void)[] = []
const MARK = 'layer'
/** We asked to go back and it has not happened yet. Asking twice would leave the app. */
let returning = false

function guard() {
  if (!returning && history.state !== MARK) history.pushState(MARK, '')
}

window.addEventListener('popstate', () => {
  if (returning) {
    returning = false
    if (layers.length > 0) guard() // something opened in the meantime
    return
  }
  const close = layers.pop()
  if (!close) return
  if (layers.length > 0) guard()
  close()
})

export function useBack(open: boolean, close: () => void) {
  const latest = useRef(close)
  useEffect(() => { latest.current = close })
  useEffect(() => {
    if (!open) return
    const layer = () => latest.current()
    layers.push(layer)
    guard()
    return () => {
      const i = layers.indexOf(layer)
      if (i < 0) return // closed by the back button
      layers.splice(i, 1)
      // Wait a moment: one sheet often opens as another closes, and then the entry is still needed.
      setTimeout(() => {
        if (returning || layers.length > 0 || history.state !== MARK) return
        returning = true
        history.back()
      })
    }
  }, [open])
}
