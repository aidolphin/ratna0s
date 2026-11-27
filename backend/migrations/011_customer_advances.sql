-- Migration 011: Customer advances and deposits
-- Tracks customer advance/deposit payments separate from sale balances.

CREATE TABLE IF NOT EXISTS customer_advances (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  customer_id    TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  amount_cents   BIGINT NOT NULL DEFAULT 0,
  type           TEXT NOT NULL DEFAULT 'advance', -- advance, deposit, refund
  reference_type TEXT DEFAULT '', -- sale, payment, manual
  reference_id   TEXT DEFAULT '',
  status         TEXT NOT NULL DEFAULT 'active', -- active, applied, refunded, cancelled
  applied_at     TIMESTAMPTZ,
  notes          TEXT DEFAULT '',
  created_by     TEXT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_advances_shop_id ON customer_advances(shop_id);
CREATE INDEX IF NOT EXISTS idx_customer_advances_customer_id ON customer_advances(customer_id);
CREATE INDEX IF NOT EXISTS idx_customer_advances_status ON customer_advances(status);
CREATE INDEX IF NOT EXISTS idx_customer_advances_type ON customer_advances(type);
CREATE INDEX IF NOT EXISTS idx_customer_advances_created_at ON customer_advances(created_at);
