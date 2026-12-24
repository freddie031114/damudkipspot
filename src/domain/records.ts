/**
 * The saved documents, as they are in Firestore. Older documents carry extra fields that nothing
 * reads any more; they are left alone.
 */
import type { Person } from './person'

interface Base {
  id: string
  createdAt: number
  updatedAt: number
  createdBy: Person
  updatedBy: Person
}

/** Something on the stock list. A `bulk` item is not a card: it is a lump of value, from before bulk was kept as a running figure. */
export interface Item extends Base {
  profileId: Person
  kind: 'single' | 'sealed' | 'graded' | 'bulk' | 'other'
  game: string
  name: string
  setName: string
  cardNumber: string
  language: string
  variant: string
  condition: string
  gradingCompany: string
  grade: string
  /** What one is worth (market value). */
  marketPriceCents: number
  marketPriceUpdatedAt: number
  /** The asking price when it is not simply worth x 1.1. */
  stickerOverrideCents: number | null
  /** The price on the physical sticker when it was imported. */
  stickeredPriceCents: number | null
  notes: string
  importBatchId: string | null
  deletedAt: number | null
}

/** Copies of an item arriving. How many are on hand is always worked out, never stored. */
export interface Lot extends Base {
  itemId: string
  profileId: Person
  acquiredAt: number
  qty: number
  unitCostCents: number | null
  source: 'purchase' | 'trade-in' | 'import' | 'opening'
  note: string
  /** The deal that brought it in. */
  saleId?: string | null
  importBatchId: string | null
  deletedAt: number | null
}

/** A correction to how many copies there are. */
export interface Adjustment extends Base {
  itemId: string
  profileId: Person
  qtyDelta: number
  reason: string
  note: string
}

/** A listed card going out. A line with `qty` 0 means nothing: it is there because the rules want at least one line. */
export interface SaleLine {
  itemId: string
  ownerProfileId: Person
  qty: number
  stickerPriceCents: number
  /** What was charged for it. */
  unitPriceCents: number
  /** What the books carried it at. Missing on older deals. */
  worthCents?: number
}

/** Money for one person. Negative when it was paid out. `trade` is credit, not money (older deals only). */
export interface SalePayment {
  method: 'cash' | 'card' | 'payid' | 'trade'
  amountCents: number
  receivedByProfileId: Person
}

/** A card that came in and went on the stock list. */
export interface SaleTradeIn {
  itemId: string
  ownerProfileId: Person
  qty: number
  /** What was given for each. */
  creditCents: number
  /** What it is worth. Missing on older deals, where it was the credit. */
  valueCents?: number
  lotId: string
  /** The deal also created the item, so voiding the deal removes it again. */
  createdItem: boolean
}

/** Cards that moved by value only, in or out of one person's bulk. */
export interface Loose {
  ownerProfileId: Person
  /** What moved in or out of bulk. */
  valueCents: number
  /** The amounts as typed, which add up to more when the price was haggled. Missing on older deals. */
  amounts?: number[]
}

/** A deal: cards out, cards in, cash. Never edited; voiding is the only change. */
export interface Sale extends Base {
  soldByProfileId: Person
  soldAt: number
  lines: SaleLine[]
  payments: SalePayment[]
  tradeIns?: SaleTradeIn[]
  looseOut?: Loose
  looseIn?: Loose
  /** Percentage the cards in were counted at. */
  rate?: number
  voidedAt: number | null
  voidedBy: Person | null
}

/**
 * A line in the book that is not a deal (collection `showExpenses`). A cost takes `amountCents` out
 * of someone's cash or bank, whichever `method` says. A count corrects one of those (a negative
 * amount adds) or bulk (`looseCents`). `listed` is a card that was in bulk going onto the stock list.
 */
export interface Expense extends Base {
  kind?: 'cost' | 'cash-count' | 'loose-count' | 'listed'
  description: string
  amountCents: number
  looseCents?: number
  /** What a count found in this person's pot. The books start again from it. */
  setCents?: number
  method?: 'cash' | 'card' | 'payid'
  paidByProfileId: Person
  /** When it happened, if that is not when it was entered. */
  at?: number
  /** The card this moved from bulk onto the list. */
  itemId?: string
  /** The two halves of a shared cost, or of one count for both of them, carry the same one. */
  shareId?: string
  incurredOn?: string
  deletedAt: number | null
}

export interface ProfileDoc {
  id: Person
  settings?: {
    /** Cash this person started with, from before counts were kept in the log. */
    openingCashCents?: number
    multiplierPermille?: number
    rounding?: 'none' | '50c' | '1' | '5'
  }
}

/** Everything the app reads. */
export interface RawData {
  items: Item[]
  lots: Lot[]
  sales: Sale[]
  adjustments: Adjustment[]
  showExpenses: Expense[]
  profiles: ProfileDoc[]
}
export const NO_DATA: RawData = { items: [], lots: [], sales: [], adjustments: [], showExpenses: [], profiles: [] }

export type Collection = keyof RawData | 'auditLog' | 'importBatches'

export interface WriteOp {
  collection: Collection
  id: string
  data: Record<string, unknown>
  /** true = merge into an existing document; false = create it. */
  merge: boolean
  /** Ops sharing an atom are never split across batches (an item and its first lot). */
  atom?: string
}
