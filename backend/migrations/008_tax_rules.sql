-- Creates tax_rules table for configurable tax rates with effective date ranges.
CREATE TABLE IF NOT EXISTS tax_rules (
  id            TEXT PRIMARY KEY,
  shop_id       TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  type          TEXT NOT NULL DEFAULT 'VAT',            -- 'VAT' | 'TDS' | 'ServiceCharge' | etc.
  rate          NUMERIC(5,2) NOT NULL DEFAULT 13,       -- percentage rate
  label         TEXT NOT NULL DEFAULT 'VAT',
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to   DATE,                                   -- null = ongoing
  is_active     BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tax_rules_shop_id ON tax_rules(shop_id);
CREATE INDEX IF NOT EXISTS idx_tax_rules_type ON tax_rules(type);
CREATE INDEX IF NOT EXISTS idx_tax_rules_effective ON tax_rules(effective_from, effective_to);
