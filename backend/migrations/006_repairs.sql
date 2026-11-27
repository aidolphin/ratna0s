-- Migration 006: Repairs / Job work tracking
-- Tracks customer repair jobs (resize, polish, stone setting, etc.)

CREATE TABLE IF NOT EXISTS repairs (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  customer_id    TEXT REFERENCES customers(id),
  customer_name  TEXT NOT NULL DEFAULT '',
  phone          TEXT DEFAULT '',
  item_description TEXT NOT NULL,
  metal_type     TEXT NOT NULL DEFAULT 'Gold',
  purity         TEXT NOT NULL DEFAULT '22K',
  weight         NUMERIC(10,3) NOT NULL DEFAULT 0,
  repair_type    TEXT NOT NULL DEFAULT 'resize', -- resize, polish, stone_setting, rhodium, other
  status         TEXT NOT NULL DEFAULT 'received', -- received, in_progress, quality_check, ready, delivered, cancelled
  estimate_cents BIGINT NOT NULL DEFAULT 0,
  final_cents    BIGINT NOT NULL DEFAULT 0,
  advance_cents  BIGINT NOT NULL DEFAULT 0,
  balance_cents  BIGINT NOT NULL DEFAULT 0,
  delivery_date  TEXT DEFAULT '',
  notes          TEXT DEFAULT '',
  images         JSONB NOT NULL DEFAULT '[]',
  created_by     TEXT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_repairs_shop_id ON repairs(shop_id);
CREATE INDEX IF NOT EXISTS idx_repairs_customer_id ON repairs(customer_id);
CREATE INDEX IF NOT EXISTS idx_repairs_status ON repairs(status);
CREATE INDEX IF NOT EXISTS idx_repairs_created_at ON repairs(created_at);
