import { BaseModel, query } from './base.js';

export const CustomerAdvanceModel = {
  ...BaseModel('customer_advances'),

  async findByShop(shopId, { limit = 100, offset = 0, order = 'created_at DESC', status, customer_id } = {}) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (status) { where += `AND status = $${idx} `; params.push(status); idx++; }
    if (customer_id) { where += `AND customer_id = $${idx} `; params.push(customer_id); idx++; }
    const { rows } = await query(
      `SELECT * FROM customer_advances WHERE shop_id = $1 ${where}ORDER BY ${order} LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return rows.map(r => ({
      id: r.id,
      shop_id: r.shop_id,
      customer_id: r.customer_id,
      amount_cents: r.amount_cents,
      type: r.type,
      reference_type: r.reference_type,
      reference_id: r.reference_id,
      status: r.status,
      applied_at: r.applied_at,
      notes: r.notes,
      created_by: r.created_by,
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));
  },

  async countByShop(shopId, { status, customer_id } = {}) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (status) { where += `AND status = $${idx} `; params.push(status); idx++; }
    if (customer_id) { where += `AND customer_id = $${idx} `; params.push(customer_id); idx++; }
    const { rows } = await query(
      `SELECT COUNT(*)::int AS cnt FROM customer_advances WHERE shop_id = $1 ${where}`,
      params
    );
    return rows[0].cnt;
  },

  async findByCustomer(customerId, shopId, { status } = {}) {
    let where = '';
    const params = [customerId, shopId];
    let idx = 3;
    if (status) { where += `AND status = $${idx} `; params.push(status); idx++; }
    const { rows } = await query(
      `SELECT * FROM customer_advances WHERE customer_id = $1 AND shop_id = $2 ${where}ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, 100, 0]
    );
    return rows.map(r => ({
      id: r.id,
      shop_id: r.shop_id,
      customer_id: r.customer_id,
      amount_cents: r.amount_cents,
      type: r.type,
      reference_type: r.reference_type,
      reference_id: r.reference_id,
      status: r.status,
      applied_at: r.applied_at,
      notes: r.notes,
      created_by: r.created_by,
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));
  },

  async getTotalActiveByCustomer(customerId, shopId) {
    const { rows } = await query(
      `SELECT COALESCE(SUM(amount_cents),0)::bigint AS total FROM customer_advances WHERE customer_id = $1 AND shop_id = $2 AND status = 'active'`,
      [customerId, shopId]
    );
    return Number(rows[0].total);
  },
};
