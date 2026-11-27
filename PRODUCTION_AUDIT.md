# RatnaOS Production-Readiness Audit

**Audit date:** 2026-11-21  
**Scope:** Backend (`backend/`), Frontend (`src/`, `src.js`), Database schema (`backend/schema.sql`)  
**Method:** Compare actual implementation against documented features in `featuredef.md` and `QA_FINAL_REPORT.md`

---

## Summary

| Severity | Count | Description |
|----------|-------|-------------|
| **P0** | 6 | Critical: security bypass, data loss, financial integrity, auth enforcement |
| **P1** | 6 | High: missing workflows, missing API routes, reconciliation gaps |
| **P2** | 6 | Medium: operational hardening, migration fragility, cookie consistency |

**Overall: NOT PRODUCTION READY.** Requires P0/P1 remediation before any production deployment.

---

## P0 — Critical (must fix before production)

### P0-1: CSRF protection bypassed for Bearer-token clients
**File:** `backend/src/middleware/csrf.js:63-65`  
**Issue:** CSRF validation is skipped entirely when no session cookie is present (`hasSessionCookie` check). Any client sending `Authorization: Bearer <token>` bypasses CSRF protection on state-changing endpoints (POST/PUT/DELETE/PATCH). While documented as "acceptable for API clients," browser-based SPA clients using Bearer tokens in headers are vulnerable to CSRF via cross-origin requests.  
**Impact:** Unauthorized state-changing actions on behalf of authenticated users.  
**Fix:** Enforce CSRF on all state-changing requests regardless of auth mechanism, or require a custom request header (e.g., `X-Requested-With`) that cannot be sent cross-origin without CORS preflight.

### P0-2: No database migration version tracking or rollback
**Files:** `backend/src/config/db.js:85-124`, `backend/schema.sql`  
**Issue:** `runMigrations()` uses naive `CREATE TABLE IF NOT EXISTS` with no migration version table, no applied-migration tracking, and no rollback mechanism. Schema drift between environments is undetectable; partial migrations can leave the DB in an inconsistent state. The SQL splitter (naive `;` split) can break on semicolons inside strings/comments.  
**Impact:** Unreliable schema updates, potential data loss during migration, no way to reproduce schema state across environments.  
**Fix:** Implement a migration schema table (e.g., `schema_migrations(version, applied_at)`), run migrations in a transaction, add `down`/rollback SQL for each migration.

### P0-3: No database backup/recovery mechanism
**Files:** Entire backend (no backup scripts found)  
**Issue:** No `pg_dump` cron job, no point-in-time recovery scripts, no backup/restore endpoint or CLI tool. The Settings page documents "Backup & Restore" but no backend endpoint exists for it.  
**Impact:** Total data loss is unrecoverable.  
**Fix:** Add scheduled `pg_dump` backups to object storage, a restore CLI, and test restoration procedures.

### P0-4: Rate limiting uses in-memory store (no Redis)
**Files:** `backend/src/config/redis.js`, `backend/src/middleware/rateLimiter.js:6-39`  
**Issue:** `createStore()` falls back to an in-memory `Map` when Redis is unavailable/not configured. Rate-limit counters are lost on backend restart, and the store is not shared across multiple instances. `.env` has `REDIS_URL` but Redis is not running (`redis-cli` not available).  
**Impact:** Rate limits can be bypassed by restarting the server or by distributing requests across instances. Brute-force login protection is ineffective.  
**Fix:** Require Redis for production; fail fast if Redis is unavailable in `NODE_ENV=production`; do not silently fall back to in-memory.

### P0-5: `must_change_password` flag is never enforced
**Files:** `backend/schema.sql:31`, `backend/src/routes/auth.js:206`, `backend/src/models/user.js:10`  
**Issue:** New users are created with `must_change_password = true`, and the flag is returned in login responses, but no middleware checks it. Users can continue accessing all endpoints without ever changing their password.  
**Impact:** Weak/default passwords persist indefinitely.  
**Fix:** Add middleware that redirects/blocks users with `must_change_password = true` to `/api/auth/password/reset` before allowing other state-changing operations.

### P0-6: Registration allows any role including admin
**File:** `backend/src/routes/auth.js:182-185`  
**Issue:** `/api/auth/register` accepts any `role` from the request body (`admin`, `manager`, `sales`, etc.) with no restriction. The first user to register can self-assign `admin`.  
**Impact:** Privilege escalation — any unauthenticated user can create an admin account.  
**Fix:** Restrict registration to non-admin roles by default; require an existing admin to create admin accounts (or a separate admin-creation flow with step-up auth).

---

## P1 — High (fix before production pilot)

### P1-1: No automatic metal transaction creation from sales
**File:** `backend/src/routes/financial.js:178-313`  
**Issue:** Sales deduct stock (`items` status → `sold`) but do not create corresponding `metal_transactions`. The metal ledger and sales are not reconciled automatically. Documented as a known gap in QA_FINAL_REPORT.md.  
**Impact:** Metal inventory (gold/silver) cannot be reconciled against sales; financial statements are incomplete.  
**Fix:** In the sale transaction, insert a `metal_transactions` row of type `SALE` or `ISSUE` for each item's metal weight.

### P1-2: Stock deduction is binary, not quantity-based
**File:** `backend/src/routes/financial.js:260-278`  
**Issue:** Items are marked `status = 'sold'` in a single row. There is no quantity column on `items`. Selling 2 units of the same SKU requires 2 separate item rows.  
**Impact:** Cannot track inventory quantities; stock levels are inaccurate for multi-unit items.  
**Fix:** Add `quantity` and `quantity_sold` columns to `items`; decrement quantity on sale instead of flipping status.

### P1-3: No sale cancellation/reversal endpoint
**File:** Missing — no `/api/sales/:id/cancel` or `/api/sales/:id/reverse` route  
**Issue:** `sales` table exists but there is no endpoint to cancel a sale, reverse inventory deduction, or create a credit note. WF12 only tests that re-selling a sold item is rejected (400).  
**Impact:** Mistaken sales cannot be financially unwound; inventory stays marked sold erroneously.  
**Fix:** Add `/api/sales/:id/reverse` POST endpoint that marks items back to `stock`, creates a reversal journal entry, and records an audit event.

### P1-4: No `customers` table; customer_name is free-text
**File:** `backend/schema.sql:82-99` (`sales.customer_name`), `backend/schema.sql` (no `customers` table)  
**Issue:** Customers are stored as free-text `customer_name` on `sales` and `exchanges`. There is no customer master data, no credit limits, no customer statements, no reliable balance aggregation across sales.  
**Impact:** Cannot track customer credit, send statements, or deduplicate customers.  
**Fix:** Add `customers` table (id, shop_id, name, phone, email, credit_limit, balance_cents, active); add `customer_id` foreign key on `sales` and `exchanges`.

### P1-5: Missing API routes for existing tables
**File:** `backend/src/routes/financial.js`  
**Issue:** The schema defines `suppliers`, `supplier_payments`, `boms`, and `fiscal_years` tables with seed data, but there are **no API routes** for any of them. The frontend `pages/suppliers.js` and `pages/expenses.js` reference supplier/expense features that have no backend support.  
**Impact:** Supplier management, BOM, and fiscal year features are non-functional despite schema support.  
**Fix:** Add CRUD routes for `suppliers`, `supplier_payments`, `boms`, and `fiscal_years` with appropriate role checks.

### P1-6: Offline queue conflicts require manual resolution
**File:** `src/api.js:362-423` (`resolveConflict`)  
**Issue:** When a sync op receives HTTP 409, it is marked `conflict` and the user must manually choose `overwrite`/`abandon`/`keepServer`. There is no automatic merge strategy (e.g., last-write-wins, field-level merge).  
**Impact:** Offline edits on the same record across devices can be lost or require user intervention for every conflict.  
**Fix:** Implement automatic conflict resolution (configurable: last-write-wins or server-wins) with manual override as an option.

---

## P2 — Medium (operational hardening)

### P2-1: Naive SQL statement splitting in `runMigrations()`
**File:** `backend/src/config/db.js:91-94`  
**Issue:** Schema SQL is split on `;` characters without accounting for semicolons inside strings, comments, or dollar-quoted strings. Could break migration execution.  
**Fix:** Use a proper SQL parser or `pg-migrate`/`umzug` for migration management.

### P2-2: CSRF cookie `sameSite: strict` vs other cookies `sameSite: lax`
**File:** `backend/src/middleware/cookies.js:28`  
**Issue:** `ratnaos_csrf` uses `sameSite: 'strict'` while access/refresh/session cookies use `sameSite: 'lax'`. Mixed SameSite policies can cause unexpected CSRF token cookie behavior in cross-site navigations.  
**Fix:** Align SameSite policies; ensure CSRF cookie is sent on same-site requests where the SPA operates.

### P2-3: No enforcement of production CORS origins
**File:** `backend/.env:5` (`CORS_ORIGIN=http://localhost:5173`)  
**Issue:** `CORS_ORIGIN` defaults to localhost. The validation rejects wildcards but does not prevent non-HTTPS origins in production.  
**Fix:** Add startup validation that rejects `http://` origins when `NODE_ENV=production`.

### P2-4: `getCsrfToken` reads header OR cookie; middleware reads cookie only
**Files:** `backend/src/middleware/cookies.js:59-61`, `backend/src/middleware/csrf.js:67-68`  
**Issue:** `getCsrfToken()` in cookies.js returns the header token as fallback, but `csrfProtection` middleware only reads `ratnaos_csrf` cookie. Inconsistent token source between helpers and middleware.  
**Fix:** Align: either middleware accepts header token as fallback, or cookies.js helper matches middleware behavior.

### P2-5: `window.RatnaOS.ready` depends on `reliability.js.atomicOperation`
**File:** `src.js:60-70`  
**Issue:** `src.js` sets up `window.RatnaOS.ready` as a Promise that waits for `window.RatnaOS.atomicOperation` (from `reliability.js`). If `reliability.js` fails to load or `atomicOperation` is undefined, the Promise falls back to 5s timeout but the app may be in a degraded state without clear signaling.  
**Fix:** Add explicit error handling and readiness state exposure; don't silently degrade.

### P2-6: Rate limit `retry-after` calculation may be inaccurate
**File:** `backend/src/middleware/rateLimiter.js:77,111`  
**Issue:** `retryAfter` is computed from `req.rateLimit.resetTime` which may not be set consistently across the in-memory store fallback. The `increment` method returns `resetTime` but `express-rate-limit` may not attach it to `req.rateLimit` in all versions.  
**Fix:** Verify `req.rateLimit.resetTime` is populated; fall back to `limitConfig.windowMs / 1000` if missing.

---

## Verification Notes (implementation matches documentation)

| Feature | Status | Evidence |
|---------|--------|----------|
| Server-authoritative sale recalculation | ✅ Matches | `backend/src/routes/financial.js:225-234` calls `calcInvoiceTotal` |
| JWT + refresh token rotation | ✅ Matches | `backend/src/middleware/secureTokens.js:147-186` |
| Argon2id password hashing | ✅ Matches | `backend/src/routes/auth.js:28-35,196` |
| Offline IndexedDB queue | ✅ Matches | `src/api.js:55-153` (`createIdbQueueStore`) |
| Exponential backoff with jitter | ✅ Matches | `src/api.js:183-187` |
| Conflict resolution (overwrite/abandon/keepServer) | ✅ Matches | `src/api.js:393-423` |
| Role-based access control (6 roles) | ✅ Matches | `backend/src/routes/auth.js:419-426` (`checkRole`) |
| Audit logging on mutations | ✅ Matches | `AuditModel.record()` called in every route handler |
| Idempotency keys on sales | ✅ Matches | `backend/src/routes/financial.js:184-204` |
| `FOR UPDATE` stock locking | ✅ Matches | `backend/src/routes/financial.js:264` |
| Health check endpoint | ✅ Matches | `backend/src/index.js:62-71` |

---

## Remediation Order

1. **P0-4** (Redis required) — enables all other rate-limit security
2. **P0-6** (registration role restriction) — prevents privilege escalation
3. **P0-1** (CSRF for Bearer) — closes auth bypass
4. **P0-2** (migration versioning) — prevents schema drift/data loss
5. **P0-3** (backups) — prevents unrecoverable data loss
6. **P0-5** (must_change_password enforcement) — forces credential rotation
7. **P1-1** through **P1-6** — financial/data integrity and missing workflows
8. **P2-1** through **P2-6** — operational hardening