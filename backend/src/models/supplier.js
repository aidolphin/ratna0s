import { BaseModel, query } from './base.js';

export const SupplierModel = {
  ...BaseModel('suppliers'),

  async findByShop(shopId, { limit = 100, offset = 0, order = 'created_at DESC' } = {}) {
    const { rows } = await query(
      `SELECT * FROM suppliers WHERE shop_id = $1 ORDER BY ${order} LIMIT $2 OFFSET $3`,
      [shopId, limit, offset]
    );
    return rows.map(r => ({
      id: r.id,
      shop_id: r.shop_id,
      name: r.name,
      contact_person: r.contact_person,
      phone: r.phone,
      address: r.address,
      payment_terms: r.payment_terms,
      total_purchases: r.total_purchases,
      total_amount: r.total_amount,
      balance: r.balance,
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));
  },

  async countByShop(shopId) {
    const { rows } = await query(`SELECT COUNT(*)::int AS cnt FROM suppliers WHERE shop_id = $1`, [shopId]);
    return rows[0].cnt;
  },
};
