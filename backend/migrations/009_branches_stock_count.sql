-- Migration 009: Multi-branch support and physical stock counting
-- Adds branches table, stock count sheets, stock count items, and stock adjustments.

-- Branches (multi-location support within a shop)
CREATE TABLE IF NOT EXISTS branches (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  code           TEXT NOT NULL,
  address        TEXT DEFAULT '',
  phone          TEXT DEFAULT '',
  is_headquarters BOOLEAN NOT NULL DEFAULT false,
  active         BOOLEAN NOT NULL DEFAULT true,
  created_by     TEXT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT branches_shop_code_unique UNIQUE (shop_id, code)
);

CREATE INDEX IF NOT EXISTS idx_branches_shop_id ON branches(shop_id);
CREATE INDEX IF NOT EXISTS idx_branches_code ON branches(code);
CREATE INDEX IF NOT EXISTS idx_branches_active ON branches(active);

-- Stock count sheets (physical inventory counting)
CREATE TABLE IF NOT EXISTS stock_counts (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  branch_id      TEXT REFERENCES branches(id) ON DELETE SET NULL,
  count_number   TEXT NOT NULL,
  count_date     TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'open', -- open, counted, posted, cancelled
  counted_by     TEXT REFERENCES users(id),
  posted_by      TEXT REFERENCES users(id),
  posted_at      TIMESTAMPTZ,
  notes          TEXT DEFAULT '',
  created_by     TEXT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_counts_shop_id ON stock_counts(shop_id);
CREATE INDEX IF NOT EXISTS idx_stock_counts_branch_id ON stock_counts(branch_id);
CREATE INDEX IF NOT EXISTS idx_stock_counts_status ON stock_counts(status);
CREATE INDEX IF NOT EXISTS idx_stock_counts_count_number ON stock_counts(count_number);
CREATE INDEX IF NOT EXISTS idx_stock_counts_count_date ON stock_counts(count_date);

-- Stock count items (items counted in a stock count)
CREATE TABLE IF NOT EXISTS stock_count_items (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  stock_count_id TEXT NOT NULL REFERENCES stock_counts(id) ON DELETE CASCADE,
  item_id        TEXT REFERENCES items(id) ON DELETE SET NULL,
  sku            TEXT NOT NULL,
  name           TEXT NOT NULL,
  category       TEXT NOT NULL DEFAULT 'gold',
  metal_type     TEXT NOT NULL DEFAULT 'Gold',
  purity         TEXT NOT NULL DEFAULT '22K',
  system_quantity INTEGER NOT NULL DEFAULT 0,
  system_weight   NUMERIC(10,3) NOT NULL DEFAULT 0,
  counted_quantity INTEGER NOT NULL DEFAULT 0,
  counted_weight   NUMERIC(10,3) NOT NULL DEFAULT 0,
  variance_quantity INTEGER NOT NULL DEFAULT 0,
  variance_weight   NUMERIC(10,3) NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'pending', -- pending, counted, adjusted
  notes          TEXT DEFAULT '',
  created_by     TEXT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_count_items_count_id ON stock_count_items(stock_count_id);
CREATE INDEX IF NOT EXISTS idx_stock_count_items_shop_id ON stock_count_items(shop_id);
CREATE INDEX IF NOT EXISTS idx_stock_count_items_item_id ON stock_count_items(item_id);
CREATE INDEX IF NOT EXISTS idx_stock_count_items_status ON stock_count_items(status);

-- Stock adjustments (variance postings from stock counts)
CREATE TABLE IF NOT EXISTS stock_adjustments (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  branch_id      TEXT REFERENCES branches(id) ON DELETE SET NULL,
  stock_count_id TEXT REFERENCES stock_counts(id) ON DELETE SET NULL,
  adjustment_number TEXT NOT NULL,
  adjustment_date TEXT NOT NULL,
  type           TEXT NOT NULL DEFAULT 'count_variance', -- count_variance, damage, loss, found
  reason         TEXT NOT NULL,
  total_value_cents BIGINT NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'draft', -- draft, posted, cancelled
  posted_by      TEXT REFERENCES users(id),
  posted_at      TIMESTAMPTZ,
  notes          TEXT DEFAULT '',
  created_by     TEXT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_adjustments_shop_id ON stock_adjustments(shop_id);
CREATE INDEX IF NOT EXISTS idx_stock_adjustments_branch_id ON stock_adjustments(branch_id);
CREATE INDEX IF NOT EXISTS idx_stock_adjustments_count_id ON stock_adjustments(stock_count_id);
CREATE INDEX IF NOT EXISTS idx_stock_adjustments_status ON stock_adjustments(status);
CREATE INDEX IF NOT EXISTS idx_stock_adjustments_number ON stock_adjustments(adjustment_number);

-- Stock adjustment line items (per item posting)
CREATE TABLE IF NOT EXISTS stock_adjustment_items (
  id                 TEXT PRIMARY KEY,
  shop_id            TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  stock_adjustment_id TEXT NOT NULL REFERENCES stock_adjustments(id) ON DELETE CASCADE,
  item_id            TEXT REFERENCES items(id) ON DELETE SET NULL,
  sku                TEXT NOT NULL,
  name               TEXT NOT NULL,
  metal_type         TEXT NOT NULL DEFAULT 'Gold',
  purity             TEXT NOT NULL DEFAULT '22K',
  quantity_delta     INTEGER NOT NULL DEFAULT 0,
  weight_delta       NUMERIC(10,3) NOT NULL DEFAULT 0,
  unit_cost_cents    BIGINT NOT NULL DEFAULT 0,
  total_value_cents  BIGINT NOT NULL DEFAULT 0,
  notes              TEXT DEFAULT '',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_adjustment_items_adj_id ON stock_adjustment_items(stock_adjustment_id);
CREATE INDEX IF NOT EXISTS idx_stock_adjustment_items_shop_id ON stock_adjustment_items(shop_id);
