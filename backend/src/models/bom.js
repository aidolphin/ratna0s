import { BaseModel, query } from './base.js';

export const BomModel = {
  ...BaseModel('boms'),

  async findByShop(shopId, { limit = 100, offset = 0, order = 'created_at DESC' } = {}) {
    const { rows } = await query(
      `SELECT * FROM boms WHERE shop_id = $1 ORDER BY ${order} LIMIT $2 OFFSET $3`,
      [shopId, limit, offset]
    );
    return rows.map(r => ({
      id: r.id,
      shop_id: r.shop_id,
      job_id: r.job_id,
      item_id: r.item_id,
      name: r.name,
      data: r.data,
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));
  },

  async countByShop(shopId) {
    const { rows } = await query(`SELECT COUNT(*)::int AS cnt FROM boms WHERE shop_id = $1`, [shopId]);
    return rows[0].cnt;
  },
};
