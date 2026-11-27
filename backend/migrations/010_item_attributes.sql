-- Migration 010: Jewellery-specific product attributes
-- Adds gemstone details, ring size, hallmark, certification to items table.

ALTER TABLE items ADD COLUMN IF NOT EXISTS gemstone_details JSONB NOT NULL DEFAULT '[]';
ALTER TABLE items ADD COLUMN IF NOT EXISTS ring_size TEXT DEFAULT '';
ALTER TABLE items ADD COLUMN IF NOT EXISTS hallmark TEXT DEFAULT '';
ALTER TABLE items ADD COLUMN IF NOT EXISTS certification_no TEXT DEFAULT '';
ALTER TABLE items ADD COLUMN IF NOT EXISTS stone_count INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_items_hallmark ON items(hallmark);
CREATE INDEX IF NOT EXISTS idx_items_certification_no ON items(certification_no);
