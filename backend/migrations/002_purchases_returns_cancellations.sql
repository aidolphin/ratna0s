-- Migration 002: Purchase/stock receiving, sales return, refund, sale cancellation
-- Adds tables for inventory receipt, sales returns, and sale cancellation with
-- full accounting postings and immutable audit history.

-- Purchases (purchase orders from suppliers)
CREATE TABLE IF NOT EXISTS purchases (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  supplier_id    TEXT REFERENCES suppliers(id),
  invoice_number TEXT NOT NULL,
  date           TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'draft', -- draft, received, cancelled
  subtotal_cents BIGINT NOT NULL DEFAULT 0,
  tax_cents      BIGINT NOT NULL DEFAULT 0,
  total_cents    BIGINT NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'Cash',
  notes          TEXT DEFAULT '',
  created_by     TEXT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_purchases_shop_id ON purchases(shop_id);
CREATE INDEX IF NOT EXISTS idx_purchases_invoice ON purchases(invoice_number);
CREATE INDEX IF NOT EXISTS idx_purchases_status ON purchases(status);
CREATE INDEX IF NOT EXISTS idx_purchases_created_at ON purchases(created_at);

-- Purchase line items (each item row = one physical unit, matching items table pattern)
CREATE TABLE IF NOT EXISTS purchase_items (
  id             TEXT PRIMARY KEY,
  purchase_id    TEXT NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  item_id        TEXT REFERENCES items(id) ON DELETE SET NULL,
  sku            TEXT NOT NULL,
  name           TEXT NOT NULL,
  category       TEXT NOT NULL DEFAULT 'gold',
  metal_type     TEXT NOT NULL DEFAULT 'Gold',
  purity         TEXT NOT NULL DEFAULT '22K',
  gross_weight   NUMERIC(10,3) NOT NULL DEFAULT 0,
  net_weight     NUMERIC(10,3) NOT NULL DEFAULT 0,
  stone_weight   NUMERIC(10,3) NOT NULL DEFAULT 0,
  cost_price_cents BIGINT NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'pending', -- pending, received
  received_at    TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase_id ON purchase_items(purchase_id);
CREATE INDEX IF NOT EXISTS idx_purchase_items_shop_id ON purchase_items(shop_id);
CREATE INDEX IF NOT EXISTS idx_purchase_items_status ON purchase_items(status);

-- Sales returns (customer returns items from a completed sale)
CREATE TABLE IF NOT EXISTS sales_returns (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  original_sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  return_number  TEXT NOT NULL,
  customer_name  TEXT NOT NULL DEFAULT '',
  reason         TEXT DEFAULT '',
  status         TEXT NOT NULL DEFAULT 'pending', -- pending, completed, cancelled
  subtotal_cents BIGINT NOT NULL DEFAULT 0,
  tax_cents      BIGINT NOT NULL DEFAULT 0,
  total_cents    BIGINT NOT NULL DEFAULT 0,
  refund_method  TEXT NOT NULL DEFAULT 'Cash',
  refund_cents   BIGINT NOT NULL DEFAULT 0,
  notes          TEXT DEFAULT '',
  created_by     TEXT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sales_returns_shop_id ON sales_returns(shop_id);
CREATE INDEX IF NOT EXISTS idx_sales_returns_original_sale ON sales_returns(original_sale_id);
CREATE INDEX IF NOT EXISTS idx_sales_returns_return_number ON sales_returns(return_number);
CREATE INDEX IF NOT EXISTS idx_sales_returns_status ON sales_returns(status);
CREATE INDEX IF NOT EXISTS idx_sales_returns_created_at ON sales_returns(created_at);

-- Sales return line items
CREATE TABLE IF NOT EXISTS sale_return_items (
  id             TEXT PRIMARY KEY,
  sales_return_id TEXT REFERENCES sales_returns(id) ON DELETE CASCADE,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  original_sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  item_id        TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  sku            TEXT NOT NULL,
  name           TEXT NOT NULL,
  metal_type     TEXT NOT NULL DEFAULT 'Gold',
  purity         TEXT NOT NULL DEFAULT '22K',
  net_weight     NUMERIC(10,3) NOT NULL DEFAULT 0,
  unit_price_cents BIGINT NOT NULL DEFAULT 0,
  refund_cents   BIGINT NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'pending', -- pending, restocked
  restocked_at   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sale_return_items_return_id ON sale_return_items(sales_return_id);
CREATE INDEX IF NOT EXISTS idx_sale_return_items_shop_id ON sale_return_items(shop_id);
CREATE INDEX IF NOT EXISTS idx_sale_return_items_item_id ON sale_return_items(item_id);
CREATE INDEX IF NOT EXISTS idx_sale_return_items_status ON sale_return_items(status);

-- Sale cancellations (full sale cancellation, authorised)
CREATE TABLE IF NOT EXISTS sale_cancellations (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  original_sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  cancellation_number TEXT NOT NULL,
  reason         TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'pending', -- pending, completed, rejected
  total_refunded_cents BIGINT NOT NULL DEFAULT 0,
  refund_method  TEXT NOT NULL DEFAULT 'Cash',
  authorised_by  TEXT REFERENCES users(id),
  authorised_at  TIMESTAMPTZ,
  notes          TEXT DEFAULT '',
  created_by     TEXT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sale_cancellations_shop_id ON sale_cancellations(shop_id);
CREATE INDEX IF NOT EXISTS idx_sale_cancellations_original_sale ON sale_cancellations(original_sale_id);
CREATE INDEX IF NOT EXISTS idx_sale_cancellations_cancellation_number ON sale_cancellations(cancellation_number);
CREATE INDEX IF NOT EXISTS idx_sale_cancellations_status ON sale_cancellations(status);
CREATE INDEX IF NOT EXISTS idx_sale_cancellations_created_at ON sale_cancellations(created_at);
