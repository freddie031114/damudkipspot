/** The few icons that do a job: the tabs, finding, adding, rubbing out, a cost, and "logged". */
const SHAPES = {
  deal: (
    <g fill="currentColor" stroke="none">
      {[4, 9.5, 15].map((y) => [6, 12, 18].map((x) => <circle key={`${x} ${y}`} cx={x} cy={y} r="1.8" />))}
      <circle cx="12" cy="20.5" r="1.8" />
    </g>
  ),
  stock: (
    <>
      <rect x="3.5" y="5.5" width="11.5" height="15.5" rx="2.2" />
      <path d="m8.6 3.2 1-.2a2 2 0 0 1 2.3 1.4M13.5 3.9l5.3 1.4a2 2 0 0 1 1.4 2.5l-2.6 9.7" />
    </>
  ),
  totals: <path d="M18 7V4.5H6L12.8 12 6 19.500h12V17" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>,
  cost: <><path d="M6 3h12v18l-3-1.8-3 1.8-3-1.8L6 21z" /><path d="M9.5 8h5M9.5 12h5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  back: <><path d="M9.2 5H19a2.5 2.5 0 0 1 2.5 2.5v9A2.5 2.5 0 0 1 19 19H9.2a2 2 0 0 1-1.5-.7L2.5 12l5.2-6.3A2 2 0 0 1 9.2 5z" /><path d="m11.5 9.2 5.6 5.6m0-5.6-5.6 5.6" /></>,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
} as const

export function Icon({ name, className }: { name: keyof typeof SHAPES; className?: string }) {
  return <svg className={className ? `ic ${className}` : 'ic'} viewBox="0 0 24 24" aria-hidden="true">{SHAPES[name]}</svg>
}
