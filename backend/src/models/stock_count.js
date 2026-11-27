import { BaseModel, query } from './base.js';

export const StockCountModel = {
  ...BaseModel('stock_counts'),

  async findByShop(shopId, { limit = 100, offset = 0, order = 'created_at DESC', status, branch_id } = {}) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (status) { where += `AND status = $${idx} `; params.push(status); idx++; }
    if (branch_id) { where += `AND branch_id = $${idx} `; params.push(branch_id); idx++; }
    const { rows } = await query(
      `SELECT * FROM stock_counts WHERE shop_id = $1 ${where}ORDER BY ${order} LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return rows.map(r => ({
      id: r.id,
      shop_id: r.shop_id,
      branch_id: r.branch_id,
      count_number: r.count_number,
      count_date: r.count_date,
      status: r.status,
      counted_by: r.counted_by,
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
      `SELECT COUNT(*)::int AS cnt FROM stock_counts WHERE shop_id = $1 ${where}`,
      params
    );
    return rows[0].cnt;
  },

  async findByNumber(shopId, countNumber) {
    const { rows } = await query(`SELECT * FROM stock_counts WHERE shop_id = $1 AND count_number = $2 LIMIT 1`, [shopId, countNumber]);
    return rows[0] || null;
  },

  async getItems(stockCountId, shopId) {
    const { rows } = await query(
      `SELECT * FROM stock_count_items WHERE stock_count_id = $1 AND shop_id = $2 ORDER BY created_at`,
      [stockCountId, shopId]
    );
    return rows.map(r => ({
      id: r.id,
      shop_id: r.shop_id,
      stock_count_id: r.stock_count_id,
      item_id: r.item_id,
      sku: r.sku,
      name: r.name,
      category: r.category,
      metal_type: r.metal_type,
      purity: r.purity,
      system_quantity: r.system_quantity,
      system_weight: r.system_weight,
      counted_quantity: r.counted_quantity,
      counted_weight: r.counted_weight,
      variance_quantity: r.variance_quantity,
      variance_weight: r.variance_weight,
      status: r.status,
      notes: r.notes,
      created_by: r.created_by,
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));
  },
};
