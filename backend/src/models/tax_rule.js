import { BaseModel, query } from './base.js';

export const TaxRuleModel = {
  ...BaseModel('tax_rules'),

  async findByShop(shopId, { limit = 100, offset = 0 } = {}) {
    const { rows } = await query(
      `SELECT * FROM tax_rules WHERE shop_id = $1 ORDER BY effective_from DESC LIMIT $2 OFFSET $3`,
      [shopId, limit, offset]
    );
    return rows.map(r => ({
      id: r.id,
      shop_id: r.shop_id,
      type: r.type,
      rate: Number(r.rate),
      label: r.label,
      effective_from: r.effective_from,
      effective_to: r.effective_to,
      is_active: r.is_active,
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));
  },

  async findActiveOnDate(shopId, type, date) {
    const { rows } = await query(
      `SELECT * FROM tax_rules
       WHERE shop_id = $1 AND type = $2 AND is_active = true
         AND effective_from <= $3
         AND (effective_to IS NULL OR effective_to >= $3)
       ORDER BY effective_from DESC LIMIT 1`,
      [shopId, type, date]
    );
    return rows[0] ? {
      id: rows[0].id,
      shop_id: rows[0].shop_id,
      type: rows[0].type,
      rate: Number(rows[0].rate),
      label: rows[0].label,
      effective_from: rows[0].effective_from,
      effective_to: rows[0].effective_to,
      is_active: rows[0].is_active,
    } : null;
  },
};
