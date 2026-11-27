import { BaseModel, query } from './base.js';

export const BranchModel = {
  ...BaseModel('branches'),

  async findByShop(shopId, { limit = 100, offset = 0, order = 'created_at DESC', active } = {}) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (active !== undefined) { where += `AND active = $${idx} `; params.push(active); idx++; }
    const { rows } = await query(
      `SELECT * FROM branches WHERE shop_id = $1 ${where}ORDER BY ${order} LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return rows.map(r => ({
      id: r.id,
      shop_id: r.shop_id,
      name: r.name,
      code: r.code,
      address: r.address,
      phone: r.phone,
      is_headquarters: r.is_headquarters,
      active: r.active,
      created_by: r.created_by,
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));
  },

  async countByShop(shopId, { active } = {}) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (active !== undefined) { where += `AND active = $${idx} `; params.push(active); idx++; }
    const { rows } = await query(
      `SELECT COUNT(*)::int AS cnt FROM branches WHERE shop_id = $1 ${where}`,
      params
    );
    return rows[0].cnt;
  },

  async findByCode(shopId, code) {
    const { rows } = await query(`SELECT * FROM branches WHERE shop_id = $1 AND code = $2 LIMIT 1`, [shopId, code]);
    return rows[0] || null;
  },

  async findHq(shopId) {
    const { rows } = await query(`SELECT * FROM branches WHERE shop_id = $1 AND is_headquarters = true LIMIT 1`, [shopId]);
    return rows[0] || null;
  },
};
