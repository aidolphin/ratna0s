import { BaseModel, query } from './base.js';

export const RepairModel = {
  ...BaseModel('repairs'),

  async findByShop(shopId, { limit = 100, offset = 0, order = 'created_at DESC', status } = {}) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (status) { where += `AND status = $${idx} `; params.push(status); idx++; }
    const { rows } = await query(
      `SELECT * FROM repairs WHERE shop_id = $1 ${where}ORDER BY ${order} LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return rows.map(r => ({
      id: r.id,
      shop_id: r.shop_id,
      customer_id: r.customer_id,
      customer_name: r.customer_name,
      phone: r.phone,
      item_description: r.item_description,
      metal_type: r.metal_type,
      purity: r.purity,
      weight: r.weight,
      repair_type: r.repair_type,
      status: r.status,
      estimate_cents: r.estimate_cents,
      final_cents: r.final_cents,
      advance_cents: r.advance_cents,
      balance_cents: r.balance_cents,
      delivery_date: r.delivery_date,
      notes: r.notes,
      images: r.images,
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
      `SELECT COUNT(*)::int AS cnt FROM repairs WHERE shop_id = $1 ${where}`,
      params
    );
    return rows[0].cnt;
  },
};
