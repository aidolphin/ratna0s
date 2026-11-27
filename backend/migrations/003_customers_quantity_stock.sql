-- Migration 003: Customers table + quantity-based stock tracking
-- Adds a customers master table and links sales to customers via customer_id FK.
-- Adds stock_quantity to items for quantity-based inventory tracking.

-- Customers master table
CREATE TABLE IF NOT EXISTS customers (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  phone          TEXT DEFAULT '',
  email          TEXT DEFAULT '',
  address        TEXT DEFAULT '',
  gst_number     TEXT DEFAULT '',
  total_purchases INTEGER NOT NULL DEFAULT 0,
  total_amount   NUMERIC(12,2) NOT NULL DEFAULT 0,
  balance        NUMERIC(12,2) NOT NULL DEFAULT 0,
  status         TEXT NOT NULL DEFAULT 'active', -- active, inactive, blacklisted
  created_by     TEXT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customers_shop_id ON customers(shop_id);
CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
CREATE INDEX IF NOT EXISTS idx_customers_status ON customers(status);

-- Add stock_quantity to items for quantity-based tracking
ALTER TABLE items ADD COLUMN IF NOT EXISTS stock_quantity INTEGER NOT NULL DEFAULT 1;
ALTER TABLE items ADD COLUMN IF NOT EXISTS min_stock_level INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_items_stock_quantity ON items(stock_quantity);

-- Link sales to customers via customer_id FK (customer_name kept for backward compatibility)
ALTER TABLE sales ADD COLUMN IF NOT EXISTS customer_id TEXT REFERENCES customers(id);

CREATE INDEX IF NOT EXISTS idx_sales_customer_id ON sales(customer_id);

-- Seed default customers (idempotent)
INSERT INTO customers (id, shop_id, name, phone, email, address, status, created_by)
SELECT
  'cust_walkin', 'shop_default', 'Walk-in Customer', '', '', '', 'active', NULL
WHERE NOT EXISTS (SELECT 1 FROM customers WHERE id = 'cust_walkin');
