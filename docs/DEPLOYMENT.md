# RatnaOS — Production Deployment Checklist

This checklist covers the minimal, safe path to running RatnaOS in production
with the persistent backend (Postgres + Redis + JWT). The frontend alone is a
local-only PWA; production multi-user use **requires** the backend.

## 1. Prerequisites

- Node.js 20+ and npm
- PostgreSQL 14+ (Neon, RDS, or self-managed)
- Redis 6+ (recommended for multi-instance rate limiting / sessions)
- A domain with HTTPS (TLS termination at a reverse proxy or platform)

## 2. Configure secrets (fail-fast)

Copy `backend/.env.example` to `backend/.env` and set real values. The server
refuses to start if `JWT_SECRET` or `CORS_ORIGIN` is missing or weak.

| Variable | Required | Notes |
|---|---|---|
| `DATABASE_URL` | yes | Pooled connection string for serverless/edge |
| `JWT_SECRET` | yes | `openssl rand -base64 48` (≥ 32 chars) |
| `CORS_ORIGIN` | yes | Comma-separated explicit origins, no `*` |
| `REDIS_URL` | recommended | `rediss://` for TLS |
| `DISABLE_SECURE_COOKIES` | no | Keep `false` behind HTTPS |
| `PORT` | no | Defaults to 4000 |

## 3. Database + first admin

```bash
cd backend
npm ci
npm run migrate        # runs all migrations
npm run db:seed -- --username admin --password '<strong-pass>' --role owner
```

`db:seed` is idempotent: it creates the default shop and the first privileged
user only if they do not already exist, and forces `must_change_password=true`.

## 4. Run the backend

```bash
npm start              # node src/index.js
```

Health check: `GET /health` returns `{ ok, database, timestamp }`.

## 5. Build + serve the frontend

```bash
npm ci
npm run build          # outputs dist/
```

Serve `dist/` over HTTPS. Point the app at the backend by serving the frontend
and `/api` from the same origin (see `vercel.json`), or set the API base in
`src/api.js` / `DEFAULT_BASE`.

## 6. Container deployment (optional)

```bash
docker build -t ratnaos .
docker run -p 4000:4000 --env-file backend/.env ratnaos
```

The image runs as a non-root user and excludes `.env`, tests, and node_modules
via `.dockerignore`.

## 7. Post-deploy verification

- [ ] `GET /health` reports `database: true`
- [ ] Login with the seeded admin succeeds; password change is forced
- [ ] CORS rejects unknown origins (no wildcard)
- [ ] Rate limiting active (Redis connected; check startup log for the in-memory warning)
- [ ] HTTPS enforced; secure cookies on
- [ ] Nightly `npm run db:backup` scheduled
- [ ] Restore drill completed with `npm run db:restore`

## 8. Operational notes

- **No default users are auto-created.** The first admin must be seeded.
- **Self-registration** is restricted to non-privileged roles; `owner` /
  `super_admin` / `admin` are assigned only via seed or the platform/shops API.
- **Redis** is required for correct rate limiting across multiple instances;
  without it the server falls back to in-memory (single-instance only).
- **Backups**: `backend/scripts/backup.js` + `restore.js`; schedule via cron.