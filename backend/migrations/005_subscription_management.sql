-- Migration 005: SaaS subscription management
-- Adds subscription_plans, subscriptions, and payment_history tables.
-- All DDL uses IF NOT EXISTS for safe re-application.

-- Subscription plan definitions (Free, Starter, Business, Enterprise)
CREATE TABLE IF NOT EXISTS subscription_plans (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  slug           TEXT UNIQUE NOT NULL,
  description    TEXT DEFAULT '',
  price_monthly  INTEGER NOT NULL DEFAULT 0,   -- in cents (NPR minor units)
  price_yearly   INTEGER NOT NULL DEFAULT 0,   -- in cents (NPR minor units)
  currency       TEXT NOT NULL DEFAULT 'NPR',
  interval       TEXT NOT NULL DEFAULT 'month', -- 'month' | 'year'
  is_active      BOOLEAN NOT NULL DEFAULT true,
  is_public      BOOLEAN NOT NULL DEFAULT true, -- can be self-selected by shops

  -- Feature limits
  max_users      INTEGER NOT NULL DEFAULT 1,
  max_items      INTEGER NOT NULL DEFAULT 100,
  max_sales_per_month INTEGER NOT NULL DEFAULT 100,
  max_purchases_per_month INTEGER NOT NULL DEFAULT 50,
  max_karigars   INTEGER NOT NULL DEFAULT 0,
  max_storage_mb INTEGER NOT NULL DEFAULT 100,

  -- Feature flags (JSONB)
  features       JSONB NOT NULL DEFAULT '{}',

  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_subscription_plans_slug ON subscription_plans(slug);
CREATE INDEX IF NOT EXISTS idx_subscription_plans_active ON subscription_plans(is_active);

-- Current subscription per shop
CREATE TABLE IF NOT EXISTS subscriptions (
  id                   TEXT PRIMARY KEY,
  shop_id              TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  plan_id              TEXT NOT NULL REFERENCES subscription_plans(id),
  status               TEXT NOT NULL DEFAULT 'active', -- active, past_due, canceled, expired, suspended
  current_period_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  current_period_end   TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT false,
  canceled_at          TIMESTAMPTZ,
  ended_at             TIMESTAMPTZ,
  trial_start          TIMESTAMPTZ,
  trial_end            TIMESTAMPTZ,
  payment_method       TEXT DEFAULT '', -- 'stripe', 'razorpay', 'manual', 'bank_transfer', etc.
  gateway_customer_id  TEXT DEFAULT '', -- external gateway customer reference
  gateway_subscription_id TEXT DEFAULT '', -- external gateway subscription reference
  metadata             JSONB NOT NULL DEFAULT '{}',
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_shop_id ON subscriptions(shop_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status ON subscriptions(status);
CREATE INDEX IF NOT EXISTS idx_subscriptions_plan_id ON subscriptions(plan_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_period_end ON subscriptions(current_period_end);

-- Payment history
CREATE TABLE IF NOT EXISTS payment_history (
  id               TEXT PRIMARY KEY,
  shop_id          TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  subscription_id  TEXT REFERENCES subscriptions(id) ON DELETE SET NULL,
  amount           INTEGER NOT NULL DEFAULT 0, -- in cents
  currency         TEXT NOT NULL DEFAULT 'NPR',
  status           TEXT NOT NULL DEFAULT 'pending', -- pending, paid, failed, refunded, canceled
  payment_date     TIMESTAMPTZ NOT NULL DEFAULT now(),
  due_date         TIMESTAMPTZ,
  invoice_number   TEXT DEFAULT '',
  description      TEXT DEFAULT '',
  payment_method   TEXT DEFAULT '',
  gateway_payment_id TEXT DEFAULT '', -- external gateway payment reference
  receipt_url      TEXT DEFAULT '',
  metadata         JSONB NOT NULL DEFAULT '{}',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_history_shop_id ON payment_history(shop_id);
CREATE INDEX IF NOT EXISTS idx_payment_history_subscription_id ON payment_history(subscription_id);
CREATE INDEX IF NOT EXISTS idx_payment_history_status ON payment_history(status);
CREATE INDEX IF NOT EXISTS idx_payment_history_date ON payment_history(payment_date);
