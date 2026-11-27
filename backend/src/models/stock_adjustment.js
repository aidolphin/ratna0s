import { BaseModel, query } from './base.js';

export const StockAdjustmentModel = {
  ...BaseModel('stock_adjustments'),

  async findByShop(shopId, { limit = 100, offset = 0, order = 'created_at DESC', status, type } = {}) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (status) { where += `AND status = $${idx} `; params.push(status); idx++; }
    if (type) { where += `AND type = $${idx} `; params.push(type); idx++; }
    const { rows } = await query(
      `SELECT * FROM stock_adjustments WHERE shop_id = $1 ${where}ORDER BY ${order} LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return rows.map(r => ({
      id: r.id,
      shop_id: r.shop_id,
      branch_id: r.branch_id,
      stock_count_id: r.stock_count_id,
      adjustment_number: r.adjustment_number,
      adjustment_date: r.adjustment_date,
      type: r.type,
      reason: r.reason,
      total_value_cents: r.total_value_cents,
      status: r.status,
      posted_by: r.posted_by,
      posted_at: r.posted_at,
      notes: r.notes,
      created_by: r.created_by,
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));
  },

  async countByShop(shopId, { status } = {}) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (status) { where += `AND status = $${idx} `; params.push(status); idx++; }
    const { rows } = await query(
      `SELECT COUNT(*)::int AS cnt FROM stock_adjustments WHERE shop_id = $1 ${where}`,
      params
    );
    return rows[0].cnt;
  },

  async findByNumber(shopId, adjustmentNumber) {
    const { rows } = await query(`SELECT * FROM stock_adjustments WHERE shop_id = $1 AND adjustment_number = $2 LIMIT 1`, [shopId, adjustmentNumber]);
    return rows[0] || null;
  },

  async getItems(stockAdjustmentId, shopId) {
    const { rows } = await query(
      `SELECT * FROM stock_adjustment_items WHERE stock_adjustment_id = $1 AND shop_id = $2 ORDER BY created_at`,
      [stockAdjustmentId, shopId]
    );
    return rows.map(r => ({
      id: r.id,
      shop_id: r.shop_id,
      stock_adjustment_id: r.stock_adjustment_id,
      item_id: r.item_id,
      sku: r.sku,
      name: r.name,
      metal_type: r.metal_type,
      purity: r.purity,
      quantity_delta: r.quantity_delta,
      weight_delta: r.weight_delta,
      unit_cost_cents: r.unit_cost_cents,
      total_value_cents: r.total_value_cents,
      notes: r.notes,
      created_at: r.created_at,
    }));
  },
};
