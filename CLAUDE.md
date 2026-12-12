# damudkipspot

Shared money-and-stock tracker for two trading card vendors in Australia (Freddie `p1`, Ferrell `p2`). **It tracks two numbers: liquid (cash on hand) and inventory (what the stock is worth).** Everything in the app exists to keep those two right. Mainly Pokémon TCG, used on a laptop at home and a phone at the table. Backend is Firebase (owner's choice), hosted on Vercel. **Status: built and deployed; needs a real sign-in test.** Update this file when a decision changes.

## What the app is (five screens)

| Screen | What it does |
|---|---|
| **Home** | Liquid and Inventory as two big numbers, each split by person, plus the total worth. Tap a person's cash figure and type what is really in the till to correct it. Below: what changed lately (deals and costs, each can be undone). Buttons: Log a deal, Add a cost, Add stock. |
| **Stock** | What is in stock and what it is worth. Search, Both / Freddie / Ferrell, tap a row to edit (name, number, how many, worth each, delete), a Deal button on each row, Add, Import (spreadsheet). A **Bulk cards** line holds loose cards as one lump value. |
| **Deals** | The deal form, today's cash in / out / net, and the deals so far (each can be voided). |
| **Costs** | Add what was spent (table fee, parking…), who paid, how much. Comes out of that person's cash. |
| **Settings** | Who is using this device, backups (stock CSV, deals CSV, everything JSON), deleted stock (restore), light / dark, sign out. |

Desktop (768px and wider) has a sidebar. Phones get a bottom tab bar (Home, Stock, Deal, Costs, Settings), chosen in code by `useIsMobile()` (`src/lib/useMedia.ts`). Pages are one responsive layout; only the chrome differs. Switches live on resize. Only shortcut: `Ctrl+Z` undo.

Deliberately **removed** to keep it simple (all still in git history if needed): shows and Show mode, the sales report and profit per card, financial-year reports, dashboard, reprice, audit log screen, command palette, shortcut sheet, saved views, bulk select, sticker prices / re-sticker / stale flags, lots editor and price chart, expense splitting and settle-up, cost basis and profit display, item location, per-card trade entry.

## The two numbers

- **Liquid** (`src/domain/liquid.ts`, `liquidByProfile`) = each person's **opening cash** + money they took in − money they paid out to customers − costs they paid. Card and PayID count as cash. Trade credit is not money. Voided deals and removed costs are ignored. The total is the sum of both people. "Cash on hand" on Home sets the opening figure so the total matches what was typed (`setCashOnHand`); every later deal and cost adds on top.
- **Inventory** (`inventoryByProfile`) = every item's worth each × how many are on hand, plus each person's bulk cards, **less** the value of cards that went out by total (below), never below zero. Quantities are derived from lots, sales and adjustments (FIFO), never stored.
- Total worth = liquid + inventory.

## Deals

Everything is logged as a **deal, by totals, not by card**. Three numbers always satisfy **value of cards out = value of cards in + cash** (cash positive when they paid, negative when we paid). Type any two and the third fills in (`solveQuick`; only the last two typed count). Tabs: **Sale** (cards out, cash in), **Trade** (both ways), **Buy** (cards in, cash out). Show mode is gone; the Deals page is the live screen.

- **Cards in** become **one lot**: a new stock item named the optional label (default "Trade lot") with an optional card count (default 1), worth its stated value. In a buy the cost is the cash paid.
- **Cards out** are just a value, unless exact cards are picked from stock (optional): then they leave stock as sale lines (their worth only shares the value between them). Value-only deals record `looseOut` (owner + value) on the sale and **come off that person's Bulk cards figure automatically** (derived from non-voided deals; editing the bulk figure shows exactly what was typed).
- The value of cards in is stored as a `trade` payment and cash paid out as a negative payment, so payments always add up to the deal total. New cards go to the stock the deal came from, or the picked cards' owner, unless changed.
- Cash is credited to **whoever is logging** (the "Using as" person), so each person's cash figure is the cash they handled.
- Voiding a deal reverses everything: cards back, new lot removed, cash reversed. Over a card's life nothing is lost by how a trade is valued.
- Logic lives in `src/domain/deal.ts` (`solveQuick`, `quickNumbers`, `quickDealToDraft`, `summarizeDeal`); the form is `src/ui/DealForm.tsx`.

## Tech and architecture

- React + Vite + TypeScript (strict), Tailwind, TanStack Virtual (stock list), PapaParse (import). Firebase Auth (Google), Cloud Firestore (free Spark plan, no Cloud Functions), PWA (`vite-plugin-pwa`) with Firestore's persistent offline cache so a deal logged without signal syncs later. Vercel static SPA.
- UI reads one in-memory store fed by live snapshots; **no component reads Firestore directly**. Every write is one `writeBatch` of the change plus its `auditLog` entry (written, but no screen shows it yet), with a client-generated id and an undo inverse. Deletes are soft (`deletedAt`). Money is integer cents, AUD.
- Business logic is pure functions in `src/domain` with tests (money, sale, deal, liquid, fifo, grade, sticker, csv); no Firebase imports there. Write builders are in `src/data/changes.ts`; a memory twin of the data source powers `/?demo` and the tests.
- Two people share one login (`damudkipspot@gmail.com`); the "Using as" profile (chosen once per device) is recorded on every change. That is bookkeeping, not tamper-proof security. Everything is editable by both.

## Data model (Firestore collections)

Every document has `id`, `createdAt`, `updatedAt`, `createdBy`, `updatedBy`. Collections the app still reads: `items`, `lots`, `sales`, `adjustments`, `showExpenses` (these are the costs), `profiles`. It also writes `auditLog` and `importBatches`. Old `shows`, `savedViews` and `priceHistory` data stays in Firestore untouched and is no longer read or written.

- **items**: `profileId`, `kind` (single / sealed / graded / bulk / other; `bulk` is the lump-sum pool), `name`, `cardNumber`, `setName`, `condition`, `gradingCompany`, `grade`, `marketPriceCents` (this is "worth each"), `notes`, `deletedAt`, plus fields kept for imports (`stickerOverrideCents`, `stickeredPriceCents`, …).
- **lots**: `itemId`, `profileId`, `acquiredAt`, `qty`, `unitCostCents` (nullable), `source` (purchase / trade-in / import / opening), `saleId` (trade-ins), `deletedAt`.
- **sales** (a sale is a **deal**): `soldByProfileId`, `soldAt`, `discountCents`, `lines[]` (`itemId`, `ownerProfileId`, `qty`, `stickerPriceCents` = the value used as a weight, `unitPriceCents`), `payments[]` (`method` cash / card / payid / trade, `amountCents` negative when paid to the customer, `receivedByProfileId`), `tradeIns[]` (`itemId`, `ownerProfileId`, `qty`, `creditCents`, `lotId`, `createdItem`; one lot can appear twice a cent apart so a lump value adds up exactly), `looseOut` (`ownerProfileId`, `valueCents`), `voidedAt`, `voidedBy`. A buy has no lines; a deal by value has `looseOut`. Never edited after creation; voiding sets `voidedAt`.
- **adjustments**: `itemId`, `qtyDelta`, `reason` (damaged / lost / kept / count correction / found). Editing "how many" on a stock item writes one.
- **showExpenses** (costs): `description`, `amountCents`, `paidByProfileId`, `incurredOn`, `splitPct` (stored 50/50, unused), `deletedAt`. Older records may have `showId`, `category`, `settledAt`.
- **profiles/{p1|p2}**: `settings.openingCashCents` (what each person's cash started from). Older docs also carry sticker settings (unused).

## Security rules (`firestore.rules`)

- Only **approved, verified Google emails** (`approvedEmails()`) can read or write; everyone else sees nothing. No `delete` on any collection. `auditLog` is create-only. Money fields are integers, `profileId` is `p1` or `p2`.
- Sales must have at least one line, one trade-in or a `looseOut`. After creation only `voidedAt` / `voidedBy` may change.
- In the Firebase console, new sign-ups should be disabled. Changes to `firestore.rules` need a rules test (`npm run test:rules`, Firestore emulator, needs Java).

## Existing inventory (Google Sheet, read 2026-11-10)

Two side-by-side blocks: left (A–E) is Ferrell's, right (F–J) is Freddie's. Each has Cards / Market / Sticker, a Total, a Bulk dollar figure and a Slabs total (Ferrell has 15 slabs). The Import button parses it and cross-checks against its printed totals.

- Slab price is the market price. "Sealed" means a sealed promo (a single). Bulk is a dollar value, not a count (left $1,750, right $1,254), so it is a lump-sum bulk item. No purchase costs exist, so all opening lots import with unknown cost (which is fine now that profit is not shown).
- The sheet's printed totals add up the **sticker** column (about 1.1 × market); imported **worth** values are the market column, so they read about 9% below the sheet's totals. The left slab total ($15,470) is $240 under its 15 slabs ($15,710); the import uses the individual prices.
- Dirty data handled or flagged by the importer: `30$` prices, inconsistent case, typos, duplicate rows, a Japanese slab, a CGC-style slab, quantity inside the name (Lucario: 8 at $32 each, not $256).

## Not done / not verified

- **Not tested against live Firebase:** real Google sign-in, live snapshots and writes. The first real login is the first real test. Tested so far on the in-memory twin with a browser emulator at desktop and 390px widths, not on a real phone.
- **The updated `firestore.rules` are in the repo but not deployed.** Until they are, buys and deals logged by value are rejected with "Missing or insufficient permissions". Trades with picked cards and sales with picked cards work.
- Friend's own Google email is not on the approved list (only `damudkipspot@gmail.com` and `freddiechang918@gmail.com`).
- Value-only deals on a person with no Bulk cards figure set do not reduce inventory (nothing to take from). Set the Bulk cards figure in Stock first.
- Collectr CSV preset unverified against a real export. Photos (Firebase Storage needs the paid plan), automatic price providers and scheduled backups are not built.

## Needed from the owner

1. **Deploy `firestore.rules`**: Firebase console → Firestore Database → Rules, replace everything with the repo file, Publish.
2. Sign in once on the live site and confirm stock loads; import the spreadsheet (Stock → Import; File → Download → CSV from Google Sheets) if it has not been imported; set each person's **Cash on hand** and **Bulk cards** figure.
3. Add the friend's Google email to `approvedEmails()` if they will sign in with their own account, then redeploy the rules.
4. Revoke any access tokens that were shared in chat (Vercel token, a Firebase rules token) and change the Google password that was pasted.

## Commands

- `npm run dev`, then open `/?demo` for a sample-data copy with no Firebase (dev builds only); `/?demo=empty` starts empty.
- `npm test` (unit tests), `npm run typecheck`, `npm run build`, `npm run test:rules`.
- Rules deploy: Firebase console, or the Rules REST API with a short-lived OAuth access token.

## Conventions

- Money is integer cents; format with `formatAud` (`Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD' })`). Dates display in the browser's timezone.
- Reads come from the live store; writes go through `src/data/changes.ts` helpers that batch the change with its audit entry and provide an inverse for undo. Every write helper needs a test.
- Memoise on `raw` (or a fresh array), never on a mutated one. The data sources emit fresh arrays on every change.
- Every screen must work on a phone and a laptop. Inputs are 16px on phones so iOS does not zoom; bars respect the safe-area inset.
- Keep it simple: before adding a screen, a setting or a field, ask whether it helps track liquid or inventory.
