-- Migration 004: Multi-tenant shop provisioning + session shop scoping
-- Adds shop_id to sessions table for tenant-aware session tracking.
-- All existing data under shop_default is preserved (no changes to existing rows).

-- Add shop_id to sessions table for tenant-aware session tracking
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS shop_id TEXT REFERENCES shops(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_sessions_shop_id ON sessions(shop_id);
