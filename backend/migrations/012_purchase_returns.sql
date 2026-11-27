-- Migration 012: Purchase returns to supplier
-- Returns purchased items back to supplier, reverses stock and accounting.

CREATE TABLE IF NOT EXISTS purchase_returns (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  supplier_id    TEXT REFERENCES suppliers(id),
  original_purchase_id TEXT NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  return_number  TEXT NOT NULL,
  return_date    TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending', -- pending, posted, cancelled
  subtotal_cents BIGINT NOT NULL DEFAULT 0,
  tax_cents      BIGINT NOT NULL DEFAULT 0,
  total_cents    BIGINT NOT NULL DEFAULT 0,
  notes          TEXT DEFAULT '',
  created_by     TEXT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_purchase_returns_shop_id ON purchase_returns(shop_id);
CREATE INDEX IF NOT EXISTS idx_purchase_returns_supplier_id ON purchase_returns(supplier_id);
CREATE INDEX IF NOT EXISTS idx_purchase_returns_original_purchase ON purchase_returns(original_purchase_id);
CREATE INDEX IF NOT EXISTS idx_purchase_returns_return_number ON purchase_returns(return_number);
CREATE INDEX IF NOT EXISTS idx_purchase_returns_status ON purchase_returns(status);
CREATE INDEX IF NOT EXISTS idx_purchase_returns_return_date ON purchase_returns(return_date);

-- Purchase return line items
CREATE TABLE IF NOT EXISTS purchase_return_items (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  purchase_return_id TEXT NOT NULL REFERENCES purchase_returns(id) ON DELETE CASCADE,
  original_purchase_item_id TEXT REFERENCES purchase_items(id),
  item_id        TEXT REFERENCES items(id) ON DELETE SET NULL,
  sku            TEXT NOT NULL,
  name           TEXT NOT NULL,
  category       TEXT NOT NULL DEFAULT 'gold',
  metal_type     TEXT NOT NULL DEFAULT 'Gold',
  purity         TEXT NOT NULL DEFAULT '22K',
  gross_weight   NUMERIC(10,3) NOT NULL DEFAULT 0,
  net_weight     NUMERIC(10,3) NOT NULL DEFAULT 0,
  stone_weight   NUMERIC(10,3) NOT NULL DEFAULT 0,
  quantity       INTEGER NOT NULL DEFAULT 0,
  unit_cost_cents BIGINT NOT NULL DEFAULT 0,
  total_value_cents BIGINT NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'pending', -- pending, returned
  returned_at    TIMESTAMPTZ,
  notes          TEXT DEFAULT '',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_purchase_return_items_return_id ON purchase_return_items(purchase_return_id);
CREATE INDEX IF NOT EXISTS idx_purchase_return_items_shop_id ON purchase_return_items(shop_id);
CREATE INDEX IF NOT EXISTS idx_purchase_return_items_item_id ON purchase_return_items(item_id);
CREATE INDEX IF NOT EXISTS idx_purchase_return_items_status ON purchase_return_items(status);
