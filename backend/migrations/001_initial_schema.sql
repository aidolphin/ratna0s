-- Migration 001: Initial schema (baseline)
-- This migration captures the existing schema.sql state as a versioned migration.
-- All DDL uses IF NOT EXISTS and all seeds use ON CONFLICT DO NOTHING,
-- making this safe to apply on databases that already have the schema.

-- Enable uuid generation via app-side crypto.randomUUID() (TEXT PKs, portable, no extensions required)

CREATE TABLE IF NOT EXISTS shops (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  slug         TEXT UNIQUE NOT NULL,
  currency     TEXT NOT NULL DEFAULT 'NPR',
  country      TEXT NOT NULL DEFAULT 'NP',
  tax_rate     NUMERIC(5,2) NOT NULL DEFAULT 13,
  tax_label    TEXT NOT NULL DEFAULT 'VAT',
  weight_unit  TEXT NOT NULL DEFAULT 'tola',
  calendar     TEXT NOT NULL DEFAULT 'bs',
  vat_number   TEXT DEFAULT '',
  settings     JSONB NOT NULL DEFAULT '{}',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  username       TEXT NOT NULL,
  email          TEXT DEFAULT '',
  password_hash  TEXT NOT NULL,
  role           TEXT NOT NULL DEFAULT 'viewer',
  name           TEXT NOT NULL,
  active         BOOLEAN NOT NULL DEFAULT true,
  must_change_password BOOLEAN NOT NULL DEFAULT true,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT users_shop_username_unique UNIQUE (shop_id, username)
);

CREATE TABLE IF NOT EXISTS sessions (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_id       TEXT NOT NULL,
  refresh_token_hash TEXT,
  ip             TEXT,
  user_agent     TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at     TIMESTAMPTZ NOT NULL,
  revoked_at     TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token_id ON sessions(token_id);

CREATE TABLE IF NOT EXISTS items (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  sku            TEXT NOT NULL,
  barcode        TEXT DEFAULT '',
  name           TEXT NOT NULL,
  category       TEXT NOT NULL DEFAULT 'gold',
  metal_type     TEXT NOT NULL DEFAULT 'Gold',
  purity         TEXT NOT NULL DEFAULT '22K',
  gross_weight   NUMERIC(10,3) NOT NULL DEFAULT 0,
  net_weight     NUMERIC(10,3) NOT NULL DEFAULT 0,
  stone_weight   NUMERIC(10,3) NOT NULL DEFAULT 0,
  making_charge  NUMERIC(10,2) NOT NULL DEFAULT 0,
  wastage_percent NUMERIC(6,2) NOT NULL DEFAULT 0,
  cost_price_cents   BIGINT NOT NULL DEFAULT 0,
  selling_price_cents BIGINT NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'stock',
  location       TEXT NOT NULL DEFAULT 'Showcase',
  images         JSONB NOT NULL DEFAULT '[]',
  tags           JSONB NOT NULL DEFAULT '[]',
  schema_version INTEGER NOT NULL DEFAULT 2,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_items_shop_id ON items(shop_id);
CREATE INDEX IF NOT EXISTS idx_items_sku ON items(sku);
CREATE INDEX IF NOT EXISTS idx_items_category ON items(category);
CREATE INDEX IF NOT EXISTS idx_items_status ON items(status);

CREATE TABLE IF NOT EXISTS sales (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL,
  customer_name  TEXT NOT NULL DEFAULT '',
  customer_id    TEXT DEFAULT '',
  items          JSONB NOT NULL DEFAULT '[]',
  subtotal_cents     BIGINT NOT NULL DEFAULT 0,
  discount_cents     BIGINT NOT NULL DEFAULT 0,
  taxable_cents      BIGINT NOT NULL DEFAULT 0,
  tax_cents          BIGINT NOT NULL DEFAULT 0,
  total_cents        BIGINT NOT NULL DEFAULT 0,
  payment_method TEXT NOT NULL DEFAULT 'Cash',
  notes          TEXT DEFAULT '',
  created_by     TEXT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sales_shop_id ON sales(shop_id);
CREATE INDEX IF NOT EXISTS idx_sales_invoice ON sales(invoice_number);
CREATE INDEX IF NOT EXISTS idx_sales_created_at ON sales(created_at);

CREATE TABLE IF NOT EXISTS exchanges (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  customer_name  TEXT NOT NULL DEFAULT '',
  weight         NUMERIC(10,3) NOT NULL DEFAULT 0,
  purity         TEXT NOT NULL DEFAULT '22K',
  rate           NUMERIC(10,2) NOT NULL DEFAULT 0,
  deductions     NUMERIC(10,2) NOT NULL DEFAULT 0,
  payout_cents   BIGINT NOT NULL DEFAULT 0,
  notes          TEXT DEFAULT '',
  created_by     TEXT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_exchanges_shop_id ON exchanges(shop_id);
CREATE INDEX IF NOT EXISTS idx_exchanges_created_at ON exchanges(created_at);

CREATE TABLE IF NOT EXISTS karigars (
  id                   TEXT PRIMARY KEY,
  shop_id              TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name                 TEXT NOT NULL,
  phone                TEXT DEFAULT '',
  address              TEXT DEFAULT '',
  specialties          JSONB NOT NULL DEFAULT '[]',
  rate_per_gram        NUMERIC(10,2) NOT NULL DEFAULT 0,
  rate_per_tola        NUMERIC(10,2) NOT NULL DEFAULT 0,
  status               TEXT NOT NULL DEFAULT 'active',
  total_jobs           INTEGER NOT NULL DEFAULT 0,
  total_weight_issued  NUMERIC(10,3) NOT NULL DEFAULT 0,
  total_weight_returned NUMERIC(10,3) NOT NULL DEFAULT 0,
  total_wastage        NUMERIC(10,3) NOT NULL DEFAULT 0,
  total_labour_earned  NUMERIC(10,2) NOT NULL DEFAULT 0,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_karigars_shop_id ON karigars(shop_id);

CREATE TABLE IF NOT EXISTS jobs (
  id                   TEXT PRIMARY KEY,
  shop_id              TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  code                 TEXT NOT NULL,
  name                 TEXT NOT NULL DEFAULT 'Job',
  description          TEXT DEFAULT '',
  status               TEXT NOT NULL DEFAULT 'Pending',
  priority             TEXT NOT NULL DEFAULT 'normal',
  metal_type           TEXT NOT NULL DEFAULT 'Gold',
  purity               TEXT NOT NULL DEFAULT '22K',
  wastage_allowed      NUMERIC(10,3) NOT NULL DEFAULT 0,
  labour_method        TEXT NOT NULL DEFAULT 'perGram',
  labour_rate          NUMERIC(10,2) NOT NULL DEFAULT 0,
  labour_total         NUMERIC(10,2) NOT NULL DEFAULT 0,
  net_weight           NUMERIC(10,3) NOT NULL DEFAULT 0,
  issued_weight        NUMERIC(10,3) NOT NULL DEFAULT 0,
  returned_weight      NUMERIC(10,3) NOT NULL DEFAULT 0,
  wastage_actual       NUMERIC(10,3) NOT NULL DEFAULT 0,
  output_weight        NUMERIC(10,3) NOT NULL DEFAULT 0,
  assigned_karigar_id  TEXT REFERENCES karigars(id),
  assigned_karigar_name TEXT DEFAULT '',
  due                  TEXT DEFAULT '',
  deadline             TEXT DEFAULT '',
  stages               JSONB NOT NULL DEFAULT '[]',
  photos               JSONB NOT NULL DEFAULT '[]',
  quality_checks       JSONB NOT NULL DEFAULT '[]',
  notes                TEXT DEFAULT '',
  schema_version       INTEGER NOT NULL DEFAULT 3,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_jobs_shop_id ON jobs(shop_id);
CREATE INDEX IF NOT EXISTS idx_jobs_code ON jobs(code);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
CREATE INDEX IF NOT EXISTS idx_jobs_assigned_karigar ON jobs(assigned_karigar_id);

CREATE TABLE IF NOT EXISTS job_metal_issues (
  id        TEXT PRIMARY KEY,
  job_id    TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  shop_id   TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  voucher   TEXT NOT NULL,
  date      TEXT NOT NULL,
  metal     TEXT NOT NULL,
  purity    TEXT NOT NULL,
  weight    NUMERIC(10,3) NOT NULL DEFAULT 0,
  notes     TEXT DEFAULT '',
  karigar   TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_job_metal_issues_job_id ON job_metal_issues(job_id);
CREATE INDEX IF NOT EXISTS idx_job_metal_issues_shop_id ON job_metal_issues(shop_id);

CREATE TABLE IF NOT EXISTS job_material_returns (
  id        TEXT PRIMARY KEY,
  job_id    TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  shop_id   TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  voucher   TEXT NOT NULL,
  date      TEXT NOT NULL,
  metal     TEXT NOT NULL,
  purity    TEXT NOT NULL,
  weight    NUMERIC(10,3) NOT NULL DEFAULT 0,
  type      TEXT NOT NULL DEFAULT 'RETURN',
  notes     TEXT DEFAULT '',
  karigar   TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_job_material_returns_job_id ON job_material_returns(job_id);
CREATE INDEX IF NOT EXISTS idx_job_material_returns_shop_id ON job_material_returns(shop_id);

CREATE TABLE IF NOT EXISTS materials (
  id          TEXT PRIMARY KEY,
  shop_id     TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  type        TEXT NOT NULL CHECK (type IN ('metal','gemstone','consumable')),
  name        TEXT NOT NULL,
  rate_cents  BIGINT NOT NULL DEFAULT 0,
  stock_weight NUMERIC(10,3) NOT NULL DEFAULT 0,
  unit        TEXT NOT NULL DEFAULT 'gram',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_materials_shop_id ON materials(shop_id);
CREATE INDEX IF NOT EXISTS idx_materials_type ON materials(type);

CREATE TABLE IF NOT EXISTS boms (
  id          TEXT PRIMARY KEY,
  shop_id     TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  job_id      TEXT REFERENCES jobs(id) ON DELETE SET NULL,
  item_id     TEXT REFERENCES items(id) ON DELETE SET NULL,
  name        TEXT NOT NULL,
  data        JSONB NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_boms_shop_id ON boms(shop_id);

CREATE TABLE IF NOT EXISTS accounts (
  id          TEXT PRIMARY KEY,
  shop_id     TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  code        TEXT NOT NULL,
  name        TEXT NOT NULL,
  type        TEXT NOT NULL CHECK (type IN ('asset','liability','equity','income','expense')),
  is_system   BOOLEAN NOT NULL DEFAULT false,
  active      BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_accounts_shop_id ON accounts(shop_id);
CREATE INDEX IF NOT EXISTS idx_accounts_code ON accounts(code);

CREATE TABLE IF NOT EXISTS fiscal_years (
  id          TEXT PRIMARY KEY,
  shop_id     TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  start_date  DATE NOT NULL,
  end_date    DATE NOT NULL,
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fiscal_years_shop_id ON fiscal_years(shop_id);

CREATE TABLE IF NOT EXISTS journal_entries (
  id          TEXT PRIMARY KEY,
  shop_id     TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  voucher_number TEXT NOT NULL,
  date        DATE NOT NULL,
  reference   TEXT DEFAULT '',
  posted      BOOLEAN NOT NULL DEFAULT false,
  created_by  TEXT REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_journal_entries_shop_id ON journal_entries(shop_id);
CREATE INDEX IF NOT EXISTS idx_journal_entries_voucher ON journal_entries(voucher_number);
CREATE INDEX IF NOT EXISTS idx_journal_entries_date ON journal_entries(date);

CREATE TABLE IF NOT EXISTS journal_lines (
  id          TEXT PRIMARY KEY,
  entry_id    TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  account_id  TEXT NOT NULL REFERENCES accounts(id),
  debit_cents BIGINT NOT NULL DEFAULT 0,
  credit_cents BIGINT NOT NULL DEFAULT 0,
  description TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_journal_lines_entry_id ON journal_lines(entry_id);

CREATE TABLE IF NOT EXISTS suppliers (
  id              TEXT PRIMARY KEY,
  shop_id         TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  contact_person  TEXT DEFAULT '',
  phone           TEXT DEFAULT '',
  address         TEXT DEFAULT '',
  payment_terms   TEXT DEFAULT '',
  total_purchases INTEGER NOT NULL DEFAULT 0,
  total_amount    NUMERIC(12,2) NOT NULL DEFAULT 0,
  balance         NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_suppliers_shop_id ON suppliers(shop_id);

CREATE TABLE IF NOT EXISTS supplier_payments (
  id          TEXT PRIMARY KEY,
  shop_id     TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  supplier_id TEXT NOT NULL REFERENCES suppliers(id),
  date        TEXT NOT NULL,
  amount_cents BIGINT NOT NULL DEFAULT 0,
  method      TEXT NOT NULL DEFAULT 'Cash',
  reference   TEXT DEFAULT '',
  notes       TEXT DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_supplier_payments_shop_id ON supplier_payments(shop_id);

CREATE TABLE IF NOT EXISTS expenses (
  id          TEXT PRIMARY KEY,
  shop_id     TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  category    TEXT NOT NULL DEFAULT 'General',
  amount_cents BIGINT NOT NULL DEFAULT 0,
  description TEXT NOT NULL,
  date        TEXT NOT NULL,
  method      TEXT NOT NULL DEFAULT 'Cash',
  reference   TEXT DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'paid',
  created_by  TEXT REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_expenses_shop_id ON expenses(shop_id);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(date);

CREATE TABLE IF NOT EXISTS metal_transactions (
  id          TEXT PRIMARY KEY,
  shop_id     TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  type        TEXT NOT NULL,
  metal       TEXT NOT NULL,
  purity      TEXT NOT NULL,
  unit        TEXT NOT NULL DEFAULT 'gram',
  weight      NUMERIC(10,3) NOT NULL DEFAULT 0,
  rate        NUMERIC(10,2) NOT NULL DEFAULT 0,
  value_cents BIGINT NOT NULL DEFAULT 0,
  adjustment  NUMERIC(10,3) NOT NULL DEFAULT 0,
  reference   TEXT DEFAULT '',
  notes       TEXT DEFAULT '',
  karigar     TEXT DEFAULT '',
  job_code    TEXT DEFAULT '',
  customer    TEXT DEFAULT '',
  date        TEXT NOT NULL,
  posted      BOOLEAN NOT NULL DEFAULT true,
  posted_at   TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_metal_transactions_shop_id ON metal_transactions(shop_id);
CREATE INDEX IF NOT EXISTS idx_metal_transactions_date ON metal_transactions(date);
CREATE INDEX IF NOT EXISTS idx_metal_transactions_type ON metal_transactions(type);

CREATE TABLE IF NOT EXISTS shop_settings (
  id        TEXT PRIMARY KEY,
  shop_id   TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  key       TEXT NOT NULL,
  value     JSONB NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT shop_settings_shop_key_unique UNIQUE (shop_id, key)
);

CREATE INDEX IF NOT EXISTS idx_shop_settings_shop_id ON shop_settings(shop_id);

CREATE TABLE IF NOT EXISTS audit_log (
  id        TEXT PRIMARY KEY,
  shop_id   TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  event     TEXT NOT NULL,
  detail    JSONB NOT NULL DEFAULT '{}',
  user_id   TEXT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_shop_id ON audit_log(shop_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_created_at ON audit_log(created_at);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  id          TEXT PRIMARY KEY,
  shop_id     TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  request_hash TEXT NOT NULL,
  response_body JSONB NOT NULL DEFAULT '{}',
  status      TEXT NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','complete','failed')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_idempotency_keys_shop_id ON idempotency_keys(shop_id);
CREATE INDEX IF NOT EXISTS idx_idempotency_keys_status ON idempotency_keys(status);

-- Default shop seed (idempotent)
INSERT INTO shops (id, name, slug, currency, country, tax_rate, tax_label, weight_unit, calendar, vat_number, settings)
VALUES ('shop_default', 'RatnaOS Jewellery', 'ratnaos', 'NPR', 'NP', 13, 'VAT', 'tola', 'bs', '', '{}')
ON CONFLICT (id) DO NOTHING;

-- Default system accounts seed (idempotent)
INSERT INTO accounts (id, shop_id, code, name, type, is_system, active)
VALUES
  ('acc_cash', 'shop_default', '1000', 'Cash', 'asset', true, true),
  ('acc_bank', 'shop_default', '1100', 'Bank', 'asset', true, true),
  ('acc_gold_inventory', 'shop_default', '1200', 'Gold Inventory', 'asset', true, true),
  ('acc_silver_inventory', 'shop_default', '1210', 'Silver Inventory', 'asset', true, true),
  ('acc_sales_revenue', 'shop_default', '4000', 'Sales Revenue', 'income', true, true),
  ('acc_purchase_expense', 'shop_default', '5000', 'Purchases', 'expense', true, true),
  ('acc_labour_expense', 'shop_default', '5100', 'Labour / Making Charges', 'expense', true, true),
  ('acc_tax_payable', 'shop_default', '2000', 'VAT / Tax Payable', 'liability', true, true)
ON CONFLICT (id) DO NOTHING;
