# RatnaOS

RatnaOS is a jewellery shop control panel built as an installable PWA. It helps a small jewellery business track stock, record sales, manage old-gold exchanges, run workshop jobs with karigars, handle production costing, and keep basic accounting and tax records — mostly in the browser, with an optional Node/Express backend for API routes.

I built this as a working prototype for a jewellery workshop in Nepal, so it leans heavily on Nepali conventions (Bikram Sambat calendar, tola/aana weights, Devanagari numerals, VAT/PAN on invoices) but works for other countries too through the country settings.

## What's inside

- **Dashboard** — stock value, sales total, open jobs, gold/silver balances, recent transactions, daily metal rates.
- **Inventory** — jewellery items with SKUs, barcodes, metal/purity/weight/stones, cost and margin, images, locations.
- **Point of Sale** — sales register with customer, payment method, discount, tax (inclusive or exclusive), downloadable receipts.
- **Old Gold Exchange** — assessment register with weight, purity, rate, deductions, payout.
- **Karigar & Production** — work orders, issued/returned metal ledger, wastage tracking, stage-by-stage progress, quality checks, job card PDF export.
- **Production Costing** — BOM/job card calculator, net metal cost, wastage presets, making charges, stone/setting charges, hallmark/HUID, overheads, pricing and margin simulator, CSV export.
- **Accounting** — double-entry foundation, manual vouchers, Day/Cash/Bank books, chart of accounts, opening balances, fiscal-year close/reopen, trial balance, ledger, reversal, idempotent backfill, live posting from POS sales, metal transactions and supplier payments.
- **Tax (VAT/GST)** — tax rules, purchase/sale VAT registers, liability, returns, TDS categories and deposits.
- **Knowledge Center** — jewellery catalogue (5 categories, 95 types, 12 regional collections), gemstones, metals/purity tables, measurement types and units with a type-safe converter, ring-size finder, currencies, international standards, workshop tool catalogue (40 items), regional compliance for Nepal and India, admin master-data editor, cross-language search.
- **Suppliers & Expenses** — supplier ledger, payments, expense tracking by category.
- **Settings** — language (English / नेपाली / हिन्दी), country profile, currency, tax label/rate, weight unit, date format, calendar (BS/Gregorian/both), VAT/PAN number, daily metal rate sync from a JSON source you control.

## Tech stack

- Frontend: vanilla JS modules, Vite, service worker + PWA manifest, localStorage (no server required to run)
- Backend (optional): Express, PostgreSQL, Redis, JWT auth, bcrypt, rate limiting, helmet, cors
- i18n: `locales/en.json` and `locales/ne.json` (plus Nepali terminology and pending worksheet)
- Tests: Node `--test` (accounting, financial, auth, CSRF, rate limiting, token signing, password security, prototype pollution, concurrency)

## Quick start

You need Node.js 18+ and npm, plus PostgreSQL for the backend.

### Frontend
```bash
npm install
npm run dev            # http://localhost:5173
```

### Backend (persistent, multi-user, scalable)
```bash
# 1. Create the database
createdb ratnaos

# 2. Install and configure
cd backend
npm install
cp .env.example .env   # edit DATABASE_URL if needed

# 3. Run migrations + seed
npm run migrate

# 4. Start the API (http://localhost:4000)
npm run dev
```

The frontend proxies `/api` to `http://localhost:4000` in dev (Vite config). The app works fully offline without the backend — data lives in `localStorage`. The backend is only needed for persistent server-side storage, JWT authentication, role-based access, and multi-user/shop support.

Open `http://localhost:5173` in your browser. For a distributable static build, run `npm run build` and upload the contents of `dist/` to any HTTPS static host. The PWA can then be installed through your browser's install control. For offline caching, visit the deployed app while online first.

## Project structure

```
.
├── index.html              # entry HTML (loads reliability.js + src.js)
├── src.js                  # core app: state, calculations, karigar/job helpers, UI helpers
├── src/api.js              # frontend API client (auth + offline fallback to localStorage)
├── style.css               # styles
├── sw.js                   # service worker
├── manifest.webmanifest    # PWA manifest
├── icon.svg                # app icon
├── reliability.js          # client-side reliability/atomic-operation layer
├── i18n.js                 # translations, locales, country profiles, formatting
├── knowledge.js            # knowledge-center data (catalogue, units, metals, gems, tools...)
├── constants.js            # shared constants (categories, purities, statuses, icons...)
├── financial.js            # trusted money/weight calculations (integer minor units)
├── accounting.js           # double-entry accounting engine
├── tax.js                  # VAT/GST and TDS logic
├── export_functions.js     # export helpers
├── pages/*.js              # one module per app page (dashboard, inventory, pos, ...)
├── locales/                # translation dictionaries (en.json, ne.json, ...)
├── scripts/                # i18n extraction, static copy, test suites
├── backend/                # Express API (PostgreSQL, Redis, JWT auth)
│   ├── schema.sql          # multi-tenant PostgreSQL schema
│   ├── src/index.js        # app entry (connects DB, runs migrations, starts server)
│   ├── src/config/db.js    # pg pool + migration runner
│   ├── src/config/redis.js # Redis client (rate limiting, sessions)
│   ├── src/models/         # DB models (shop, user, item, sale, job, karigar, accounting...)
│   ├── src/routes/         # auth, financial, public REST routes
│   └── src/middleware/     # auth tokens, cookies, rate limiting
├── public/                 # static assets
├── vercel.json             # Vercel frontend + backend deployment config
└── vite.config.js          # Vite build config
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start Vite dev server on port 5173 |
| `npm run build` | Build frontend static output, then copy static assets |
| `npm run preview` | Preview the production build locally |
| `npm run i18n:extract` | Rescan source, refresh `en.json` + `ne.pending.json`, print coverage |
| `npm run i18n:check` | i18n coverage report only |
| `npm run ne:check` | Strict Nepali translation audit (banned variants, untranslated strings) |
| `npm run test:accounting` | Accounting precision, balance, rollback, idempotency, reversal, posting tests |
| `cd backend && npm test` | Backend test suite |
| `cd backend && npm run migrate` | Run PostgreSQL schema migrations + seed |
| `cd backend && npm run dev` | Start Express API on port 4000 |

### Backend scripts (run inside `backend/`)

| Command | What it does |
|---|---|
| `npm run dev` | Start Express API on port 4000 |
| `npm run migrate` | Connect to PostgreSQL, run schema + seed |
| `npm test` | Backend test suite (auth, sessions, rate limiting, security) |

## Localization

The app ships with English, Nepali, and Hindi. Switch language from the header pill or Settings → Language; the choice is stored in `settings.language` and survives reloads. Nepali UI uses Devanagari digits by default (switchable to Latin in Settings → Language).

Country profile sets currency, tax label/rate, weight unit, date format, dial code and fiscal-year convention. Included: Nepal (VAT 13%, NPR, tola), India (GST 3%, INR, tola), UAE, Saudi Arabia, Qatar, US, UK, Australia, Canada, Singapore, Hong Kong, Malaysia, Sri Lanka, Bangladesh.

Money/numbers follow the country locale (`NPR 12,34,567.89` lakh grouping for Nepal/India). Dates follow the country pattern (DD/MM/YYYY, MM/DD/YYYY, YYYY-MM-DD). The calendar supports Bikram Sambat, Gregorian, or both.

## Production readiness

The optional backend is production-grade: PostgreSQL with 16 migrations,
Redis-backed rate limiting and sessions, JWT access/refresh tokens, Argon2id
password hashing, CSRF protection, helmet, strict CORS, multi-tenant isolation,
idempotency, and a backup scheduler. The server fails fast on missing/weak
secrets (`JWT_SECRET`, `CORS_ORIGIN`).

The browser-only mode (no backend) remains a local prototype: data lives in
`localStorage`, is not encrypted or synced, and must not be used for real
transactions.

For the full production deployment path (secrets, first-admin seeding,
container build, verification), see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Deployment

The frontend is a static Vite app — any host that serves `dist/` over HTTPS
works (Vercel, Netlify, S3, etc.). `vercel.json` deploys the Vite frontend plus
the Express backend as two services, with `/api` rewritten to the backend.

For production backend deployments (Postgres + Redis, secrets, first-admin
seeding, Docker), follow [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md). The PWA
installs through supported browser controls after the first online visit.

## License

This project is provided as-is for learning and prototyping. No warranty.

Built with care for jewellery workshops. If you extend it, keep the limitations in mind and validate with a domain expert before trusting it with real money or metal.