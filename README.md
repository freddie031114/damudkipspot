# damudkipspot

Tracks two numbers for two trading card vendors (Freddie and Ferrell): liquid (cash and bank) and inventory (what the stock is worth). A keypad logs a deal in seconds, and it works with no signal at card shows. Prices are AUD.

See `CLAUDE.md` for the design, decisions and status.

## Run it

```bash
npm install
npm run dev
```

Open `http://localhost:5173/?demo` for a copy with sample data and no sign-in (dev only).

For the real thing, copy `.env.example` to `.env.local` and fill in the Firebase web app values.

## Checks

```bash
npm run typecheck
npm test
npm run build
npm run test:rules   # every write the app makes, against the live rules and firestore.rules (needs Java)
node e2e/smoke.mjs   # two phones, one without signal, against the emulators
```

## Deploy

Vercel builds every push (Vite preset). Set the `VITE_FIREBASE_*` variables in the Vercel project.
Firestore rules live in `firestore.rules`; `rules-tests/live.rules` is a copy of what is deployed. The app works with the deployed rules. After changing rules, run `npm run test:rules`, deploy from the Firebase console and update the copy.
