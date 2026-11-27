import { BaseModel, query } from './base.js';

export const CustomerModel = {
  ...BaseModel('customers'),

  async findByShop(shopId, { limit = 100, offset = 0, order = 'created_at DESC', status } = {}) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (status) { where += `AND status = $${idx} `; params.push(status); idx++; }
    const { rows } = await query(
      `SELECT * FROM customers WHERE shop_id = $1 ${where}ORDER BY ${order} LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return rows.map(r => ({
      id: r.id,
      shop_id: r.shop_id,
      name: r.name,
      phone: r.phone,
      email: r.email,
      address: r.address,
      gst_number: r.gst_number,
      total_purchases: r.total_purchases,
      total_amount: r.total_amount,
      balance: r.balance,
      status: r.status,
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
      `SELECT COUNT(*)::int AS cnt FROM customers WHERE shop_id = $1 ${where}`,
      params
    );
    return rows[0].cnt;
  },

  async findByPhone(shopId, phone) {
    const { rows } = await query(`SELECT * FROM customers WHERE shop_id = $1 AND phone = $2 LIMIT 1`, [shopId, phone]);
    return rows[0] || null;
  },
};
