# damudkipspot

Shared money-and-stock tracker for two trading card vendors in Australia (Freddie `p1`, Ferrell `p2`), mainly Pokémon. **It tracks two numbers: liquid (money on hand) and inventory (what the stock is worth).** Everything exists to keep those two right and to log a deal in seconds at a card show. Android phones (Chrome, usually dark) at the table, a laptop at home. Firebase (owner's choice, free plan), hosted on Vercel (damudkipspot.vercel.app). Update this file when a decision changes.

## Screens

| Screen | What it does |
|---|---|
| **Deal** | A keypad register, and the screen the app opens on. Whose deal (top), cards **Out**, cards **In**, the cash, then keys. Log with **Cash / PayID / Card**. Also costs (table, parking…). |
| **Stock** | Both / Freddie / Ferrell, search, Add card. Tap a card to edit it; **+** puts it in the deal. On a wide screen it is an editable table. |
| **Totals** | A table: Liquid (Cash, Bank), Inventory (Listed, Bulk), Total, per person and both. Underlined figures can be checked (**count**) or opened. Below, each day's deals with Fix and Void. |

Opened from Totals: **Count** (type what is really there, or count notes), **More** (import, backups, removed cards, light/dark, whose phone, sign out) and **Import** (their two-block Google Sheet).

Phones get the three tabs at the bottom. 760px wide and 560px tall or more gets Deal beside Stock/Totals; 1180px gets all three. A phone on its side puts the keys on the right. Android Back closes the top layer.

Removed on purpose (all in git history): shows, reports, profit and cost basis, dashboards, locations, shortcuts, saved views, bulk select, per-card trade forms. Before adding anything, ask whether it helps track liquid or inventory.

## The two numbers (`src/domain/books.ts`)

Everything someone has is in one of four pots, each checkable against the real thing: **cash** (notes), **bank** (PayID and card), **listed** (cards on the stock list at their worth) and **bulk** (every card not on it, as one figure). Liquid = cash + bank. Inventory = listed + bulk. Nothing is stored as a total: it is all worked out from the records. Older records (the previous versions) still read correctly; `books.test.ts` checks it.

A **count** sets a pot to what is really there. It changes the books, not history, and is not shown as a gain or loss. Cash can be counted for both at once (one tin): the difference is shared half each. A count that is over or short can be logged as a **missed deal**.

A counted pot starts again from the figure found (`setCents` on the record): only what happens after that moment adds to it. So a deal from before the count that syncs late, or is fixed or voided later, does not move the pot twice, and two phones counting the same tin do not add up. Nothing is tappable on Totals until the records have loaded.

## Deals (`src/domain/draft.ts`, the register)

A deal is three facts: cards out (what is being charged), cards in (what they are worth, counted at a percentage) and cash. **Cash = out − (in × percentage)** until someone types what was agreed. There are no sale/buy/trade modes; that follows from what was typed.

- Percentages: **70% paying cash, 80% in trade** to start, the last used is remembered. The other offer is shown ("or $280 in trade"). The keys for their cards are 100 90 80 75 70 60; on a sale, 95–70% haggle the price. All must fit a 360px phone.
- **+** finishes an amount; pressed again it repeats the last one. Typing only the cash is enough (a sale by value). Paying out with no cards typed asks: Cards or Cost.
- **Out** amounts can be picked from stock (Find card, a price match on the strip, or + on the Stock screen). Unpicked amounts come out of bulk; if haggled, at what they really went for. A picked card leaves at its worth.
- **A typed figure never silently reprices a card.** Digits after picking one card change its price; once there are two or more amounts they are the price agreed for the lot (the cash). An amount typed before picking becomes that card's price only if it is within 60–140% of its sticker. With several cards, the line lists them one to a row.
- After logging, the confirmation says whose money moved and by how much ("Ferrell cash +$1,200"), with Undo. It sits where the cash figure was, so no key changes under a thumb.
- **In** amounts go into bulk, unless named, which puts that card on the stock list.
- **Whose cash** (`settle.ts`): each person is paid for their own cards and charged for the ones they keep. A cost comes from whoever is picked, or half each.
- The deal being typed is saved on the phone on every key. Clear sets it aside (Bring back / Drop).
- **Fix** puts an old deal back on the register; logging it voids the old one and writes a new one at the same time. Listed cards it named keep their item, so one sold since stays sold. It refuses if the old one is no longer there (voided, or fixed on the other phone), so a deal cannot be counted twice. After Fix or Undo the figure is selected, so typing replaces it (`revisit`).
- **Void** takes two taps, and brings back any card of that sale that was deleted since. A card listed from bulk is not voided: it goes **Back to bulk**, as long as it is still on the list.

## Code

- React + Vite + TypeScript strict. No CSS framework or router: one stylesheet, `src/styles.css`.
- `src/domain` pure logic with tests. `src/data/writes.ts` builds **every** write (each with its `auditLog` entry and an undo); `store.tsx` is the only thing screens read; `outbox.ts` remembers writes until the server confirms them and shows any that are refused. `memorySource.ts` backs `/?demo` and tests.
- Firestore with persistent offline cache; one `writeBatch` per change; soft deletes only; integer cents AUD.
- Updates install when the app is out of sight (`src/lib/pwa.ts`), never mid-deal.
- Look (the owner found the first one ugly): soft rounded blocks with no shadows, SN Pro (self-hosted), one amount as the hero in the middle, one solid button a screen (Cash, Save, Done). **Blue is only where you are typing, or the rate picked; orange is money leaving us** (and things going wrong). Icons only where they do a job. No filler text.
- **CSS trap:** the build's compressor once folded a `font` shorthand plus `font-stretch` into invalid CSS. Check the built app, not only the dev server.

## Data (Firestore)

Collections read: `items`, `lots`, `sales`, `adjustments`, `showExpenses`, `profiles`. Also written: `auditLog`, `importBatches`. Shapes are in `src/domain/records.ts`.

- A **sale** is a deal: `lines` (listed cards out), `tradeIns` (named cards in), `looseOut` / `looseIn` (by value, with the amounts as typed), `payments`, `rate`. The live rules want at least one line, so a deal with no listed card out has a `qty: 0` placeholder.
- **showExpenses** holds costs and also counts (`kind: 'cash-count' | 'loose-count'`) and bulk cards moved onto the list (`kind: 'listed'`). `shareId` ties two halves together.
- Never edited after creation except voiding. `quantity` is derived from lots, sale lines and adjustments.

## Security rules

`rules-tests/live.rules` is a copy of what is deployed. **The app needs no rules change**: `npm run test:rules` sends every write the app can make to both the live copy and `firestore.rules`. If you change a write, add it to `rules-tests/writes.ts`; if you deploy rules, update `live.rules`. Only approved, verified Google emails can read or write; nothing is ever hard-deleted.

## Commands

- `npm run dev`, then `/?demo` (sample data, dev only) or `/?demo=empty`.
- `npm test`, `npm run typecheck`, `npm run build`.
- `npm run test:rules` (needs Java; `npm ci` in `rules-tests` first).
- `node e2e/smoke.mjs`: two phones against the emulators, one without signal, then the app killed with deals unsent.

## Not done / not verified

- Never tried with real Google sign-in and the live database, or on a real phone.
- Ferrell's own Google email is not on the approved list (only the shared login and one of Freddie's).
- Open questions for the owners: their real cash and trade percentages; one cash tin or two; whose account PayID and card money goes to; whether looked-up prices are AUD; whether leftover trade value is paid at the cash rate; whether they sticker first or type the final price.
- No photos, automatic prices or scheduled backups.
