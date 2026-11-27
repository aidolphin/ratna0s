-- Migration 015: Automated backup scheduling and restore verification
CREATE TABLE IF NOT EXISTS backup_schedules (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  cron_expression TEXT NOT NULL DEFAULT '0 2 * * *', -- daily at 02:00
  enabled        BOOLEAN NOT NULL DEFAULT true,
  last_run       TIMESTAMPTZ,
  next_run       TIMESTAMPTZ,
  created_by     TEXT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_backup_schedules_shop_id ON backup_schedules(shop_id);
CREATE INDEX IF NOT EXISTS idx_backup_schedules_enabled ON backup_schedules(enabled);

CREATE TABLE IF NOT EXISTS backup_verifications (
  id             TEXT PRIMARY KEY,
  shop_id        TEXT NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  backup_name    TEXT NOT NULL,
  verified       BOOLEAN NOT NULL DEFAULT false,
  verified_at    TIMESTAMPTZ,
  checksum       TEXT DEFAULT '',
  row_counts     JSONB NOT NULL DEFAULT '{}',
  notes          TEXT DEFAULT '',
  created_by     TEXT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_backup_verifications_shop_id ON backup_verifications(shop_id);
CREATE INDEX IF NOT EXISTS idx_backup_verifications_backup_name ON backup_verifications(backup_name);
CREATE INDEX IF NOT EXISTS idx_backup_verifications_verified ON backup_verifications(verified);
