-- Migration 013: Stock transfers between branches
CREATE TABLE IF NOT EXISTS stock_transfers (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  from_branch_id TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  to_branch_id   TEXT NOT NULL REFERENCES branches(id) ON DELETE CASCADE,
  transfer_number TEXT NOT NULL,
  transfer_date  TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'draft', -- draft, shipped, received, cancelled
  total_items    INTEGER NOT NULL DEFAULT 0,
  total_weight   NUMERIC(10,3) NOT NULL DEFAULT 0,
  notes          TEXT DEFAULT '',
  shipped_by     TEXT REFERENCES users(id),
  shipped_at     TIMESTAMPTZ,
  received_by    TEXT REFERENCES users(id),
  received_at    TIMESTAMPTZ,
  created_by     TEXT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_transfers_shop_id ON stock_transfers(shop_id);
CREATE INDEX IF NOT EXISTS idx_stock_transfers_from_branch ON stock_transfers(from_branch_id);
CREATE INDEX IF NOT EXISTS idx_stock_transfers_to_branch ON stock_transfers(to_branch_id);
CREATE INDEX IF NOT EXISTS idx_stock_transfers_number ON stock_transfers(transfer_number);
CREATE INDEX IF NOT EXISTS idx_stock_transfers_status ON stock_transfers(status);

CREATE TABLE IF NOT EXISTS stock_transfer_items (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  stock_transfer_id TEXT NOT NULL REFERENCES stock_transfers(id) ON DELETE CASCADE,
  item_id        TEXT REFERENCES items(id) ON DELETE SET NULL,
  sku            TEXT NOT NULL,
  name           TEXT NOT NULL,
  category       TEXT NOT NULL DEFAULT 'gold',
  metal_type     TEXT NOT NULL DEFAULT 'Gold',
  purity         TEXT NOT NULL DEFAULT '22K',
  quantity       INTEGER NOT NULL DEFAULT 0,
  weight         NUMERIC(10,3) NOT NULL DEFAULT 0,
  unit_cost_cents BIGINT NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'pending', -- pending, shipped, received
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_transfer_items_transfer_id ON stock_transfer_items(stock_transfer_id);
CREATE INDEX IF NOT EXISTS idx_stock_transfer_items_shop_id ON stock_transfer_items(shop_id);
CREATE INDEX IF NOT EXISTS idx_stock_transfer_items_status ON stock_transfer_items(status);
