-- Creates cash_drawers and cash_drawer_txns tables for shift/cash drawer management.
CREATE TABLE IF NOT EXISTS cash_drawers (
  id           TEXT PRIMARY KEY,
  shop_id      TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status       TEXT NOT NULL DEFAULT 'open',          -- 'open' | 'closed'
  opening_balance BIGINT NOT NULL DEFAULT 0,         -- cents
  closing_balance BIGINT,                            -- cents (set on close)
  expected_close BIGINT,                            -- cents (computed on close)
  variance     BIGINT DEFAULT 0,                     -- cents (actual - expected)
  opened_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at    TIMESTAMPTZ,
  notes        TEXT DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_cash_drawers_shop_id   ON cash_drawers(shop_id);
CREATE INDEX IF NOT EXISTS idx_cash_drawers_user_id   ON cash_drawers(user_id);
CREATE INDEX IF NOT EXISTS idx_cash_drawers_status    ON cash_drawers(status);
CREATE INDEX IF NOT EXISTS idx_cash_drawers_opened_at ON cash_drawers(opened_at);

CREATE TABLE IF NOT EXISTS cash_drawer_txns (
  id            TEXT PRIMARY KEY,
  cash_drawer_id TEXT NOT NULL REFERENCES cash_drawers(id) ON DELETE CASCADE,
  type          TEXT NOT NULL,                          -- 'cash_in' | 'cash_out' | 'sale' | 'refund' | 'expense'
  amount_cents  BIGINT NOT NULL DEFAULT 0,
  reason        TEXT NOT NULL DEFAULT '',
  reference     TEXT DEFAULT '',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cash_drawer_txns_drawer_id ON cash_drawer_txns(cash_drawer_id);
CREATE INDEX IF NOT EXISTS idx_cash_drawer_txns_created_at ON cash_drawer_txns(created_at);
