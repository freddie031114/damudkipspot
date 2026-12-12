import { createContext, useContext } from 'react'
import type { InventoryRow } from '../data/derive'

/** Things any screen can open: the stock editor, the deal form, the add-stock form and the importer. */
export interface Ui {
  openItem: (id: string) => void
  openDeal: (row?: InventoryRow) => void
  openAdd: () => void
  openImport: () => void
}

export const UiContext = createContext<Ui | null>(null)

export function useUi(): Ui {
  const v = useContext(UiContext)
  if (!v) throw new Error('useUi outside Shell')
  return v
}
