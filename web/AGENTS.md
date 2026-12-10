# AGENTS.md: ToñoStore web (PWA)

`web/` is the installable offline PWA (Vite + React 19 + TypeScript + Tailwind + IndexedDB). It lives inside the ToñoStore repo alongside the Expo/React Native mobile app at the repo root. Both share the pure domain layer in `../src/core`; the mobile app does not import the web code. See the root `AGENTS.md` only when touching the mobile app.

The app is a Colombian store ledger (sales, expenses, fiados) with **no backend**: all data lives in IndexedDB on the device.

## Commands (run from `web/`)

```bash
npm install
npm run dev        # vite --host, reachable from phone on the LAN
npm run typecheck  # tsc --noEmit -p tsconfig.app.json
npm run build      # tsc -b, then vite build with a WebCrypto preload
npm run preview    # serve dist/ over the LAN
```

- **No test or lint script exists in `web/`.** The only tests are at repo root: `cd .. && npm test` (`tsx --test tests/core.test.mjs`, 17 tests). They cover `src/core` only, not web components or the IndexedDB layer. Root `npm run lint` is `expo lint` for the mobile app and does not cover web files.
- `npm run build` deliberately invokes Vite through `node --require ./scripts/ensure-webcrypto.cjs` because the PWA build (workbox via serialize-javascript) assumes a global `crypto` that Node 18 lacks. Do not remove that preload.
- Deployment is automatic: pushing to `main` with changes in `web/**` or `src/core/**` triggers `.github/workflows/deploy-web.yml`, which builds with `VITE_BASE=/To-oStoreAPP/` and publishes `web/dist` to GitHub Pages. `vite.config.ts` reads `base` from `VITE_BASE` (defaults to `/`). Keep new asset URLs base-aware (`%BASE_URL%` in `index.html`, `${base}` in the manifest).
- `dist/` and `*.tsbuildinfo` are ignored build output. `web/` is not its own git repo; commit from the repo root.

## Architecture and data flow

```
src/main.tsx
  └─ src/App.tsx                 all screens + modals, one file
       ├─ src/lib/useLedger.ts   single data hook (load + mutate + refresh)
       ├─ src/db/repository.ts   CRUD, validation, stock and payment rules
       ├─ src/db/database.ts     IndexedDB schema (idb)
       ├─ src/lib/backup.ts      JSON export/import (format v2)
       ├─ src/lib/storageStatus.ts  PWA storage / iOS / Safari helpers
       └─ @core → ../src/core    pure shared business logic
```

- **No router.** `App.tsx` keeps a `tab` state (`hoy | inventario | cuadre | pendientes`) and conditionally renders internal screen components (`HoyTab`, `InventoryTab`, `CuadreTab`, `PendientesTab`). Modals (`MovementModal`, `ProductModal`, `PaymentModal`) are overlays rendered near the bottom of `App.tsx`. Shared UI primitives (`ModalShell`, `Segmented`, `Chip`, `Label`) are at the end of the file.
- **`useLedger` is the only data entry point.** It loads the entire ledger (`loadLedger()`), exposes async wrappers for every repository mutation, and awaits `refresh()` after each one. Components must not open IndexedDB directly or keep parallel copies of ledger data.
- **IndexedDB** (`src/db/database.ts`): database `tonostore-web`, version `2`, stores `movements`, `payments`, `inventory`, `meta` (key `last_backup_at`). Objects use `id` as `keyPath`; no auto-increment. Any schema change requires bumping `DB_VERSION` and extending `upgrade()`.
- **Backups** (`src/lib/backup.ts`): payload is `{ app: 'tonostore', formatVersion: 2, ... }`; v1 files (no inventory) are still importable and leave current inventory untouched. Import **replaces** all movements/payments (and inventory when present). Keep validators in sync with any type changes.
- **All money, date, summary, inventory and label logic comes from `@core`**, aliased to `../src/core` in both `vite.config.ts` (`resolve.alias`) and `tsconfig.app.json` (`paths`). Never reimplement those calculations in web files. Add shared behavior in `src/core` and update `tests/core.test.mjs` at the repo root.

## Domain invariants (shared with the mobile app)

- **COP, integer pesos, no cents.** Use `parseAmount`, `formatMoney`, `normalizeAmount` from `@core`. Users may type `50000` or `50.000`.
- **Dates are local `YYYY-MM-DD` keys.** Use `todayKey`/`toDateKey`/`weekRange` etc. Never build a day key from `toISOString()`; that shifts the day in Colombia's timezone.
- **Expenses are always `paid`.** Pending status only applies to sales and requires `customerName`.
- **Income must not be double counted:** a paid sale without payments counts in full on `occurredOn`; once payments exist, each counts on its `paidOn`.
- **Inventory stock is derived from movements:** creating a sale subtracts lines, deleting returns them, and editing returns the old lines before subtracting the new ones. Missing/deleted products are skipped so historical lines survive. `src/db/repository.ts` mirrors the mobile repository; keep both implementations consistent when changing rules.
- **`mobile` is a legacy payment method** ("Pago Móvil (antiguo)"). It is read-only in new forms but must still be normalized, totaled and displayed. Use `normalizePaymentMethod` rather than comparing strings.
- UI copy, validation messages and comments are in **Spanish (es-CO)**.

## UI and styling conventions

- Tailwind theme tokens are defined in `tailwind.config.js`: `bg`, `surface`, `soft`, `ink`, `inksoft`, `muted`, `faint`, `border`, `borderstrong`, `accent`/`brand` (red), `navy`, and `success`/`danger`/`warning` with `*soft` variants. Prefer classes such as `bg-surface`, `text-ink`, `shadow-card`; avoid introducing new raw hex colors.
- Layout is mobile-first (`max-w-xl`, fixed bottom tab bar). Safe-area helpers `.safe-top`, `.safe-bottom`, `.tabbar-safe` and the `--sa*` CSS vars live in `src/index.css`.
- Inputs/buttons are intentionally large (`min-h-[40px]` to `min-h-[56px]`), and form controls use `font-size: 16px` to stop iOS Safari from zooming on focus.
- PWA assets: `public/icons/` names are referenced explicitly in `vite.config.ts` (`icon-192.png`, `icon-512.png`, `icon-512-maskable.png`, `apple-touch-icon.png`) and `index.html` (`favicon.png`). Renaming them breaks install/offline assets.
- iOS/Safari fallbacks are deliberate: persistent-storage requests, share sheet with file then download fallback, clipboard then prompt fallback, and the file-input focus workaround in `pickBackupFile()`. Preserve the fallback chain when editing these paths.

## Verification before finishing

- Run `npm run typecheck` for any web change.
- If `src/core` changed, also run `cd .. && npm test`.
- For PWA/manifest/service-worker/asset changes, run `npm run build` and confirm `dist/sw.js` and `manifest.webmanifest` are generated.
