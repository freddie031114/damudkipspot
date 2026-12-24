import type { PointerEvent } from 'react'
import type { Key } from '../domain/draft'

const Back = () => (
  <svg viewBox="0 0 36 24" width="36" height="24" aria-hidden="true">
    <path d="M0 12 11 0h25v24H11z" fill="currentColor" />
    <path d="m17 6 12 12m0-12-12 12" stroke="var(--page)" strokeWidth="3.4" />
  </svg>
)

/** Keys act as the finger lands, not when it lifts: at a table that is the difference between quick and slow. */
export function Keypad({ onKey, last = 'Next', onLast }: { onKey: (k: Key) => void; last?: string; onLast?: () => void }) {
  const key = (k: Key, label: React.ReactNode, props: { className?: string; 'aria-label'?: string } = {}) => (
    <button
      {...props}
      onPointerDown={(e: PointerEvent) => { if (e.button === 0) { e.preventDefault(); onKey(k) } }}
      // A keyboard or screen reader "clicks" without a pointer: detail is 0 then.
      onClick={(e) => { if (e.detail === 0) onKey(k) }}
    >
      {label}
    </button>
  )
  return (
    <div className="pad">
      {key('1', '1')}{key('2', '2')}{key('3', '3')}
      {key('back', <Back />, { className: 'fn', 'aria-label': 'Delete last digit' })}
      {key('4', '4')}{key('5', '5')}{key('6', '6')}
      {key('+', '+', { className: 'fn plus', 'aria-label': 'Add another amount' })}
      {key('7', '7')}{key('8', '8')}{key('9', '9')}
      {key('.', '.')}{key('0', '0')}{key('00', '00')}
      {onLast
        ? <button className="fn" onClick={onLast}>{last}</button>
        : key('next', last, { className: 'fn' })}
    </div>
  )
}
