import { BaseModel, query, toCamelRows } from './base.js';

export const ItemModel = {
  ...BaseModel('items'),
  async findBySku(shopId, sku) {
    const { rows } = await query(`SELECT * FROM items WHERE shop_id = $1 AND sku = $2 LIMIT 1`, [shopId, sku]);
    return rows[0] || null;
  },
  async search(shopId, { q, category, status, metalType, limit = 50, offset = 0 }) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (q) {
      where += `AND (name ILIKE $${idx} OR sku ILIKE $${idx} OR category ILIKE $${idx}) `;
      params.push(`%${q}%`); idx++;
    }
    if (category) { where += `AND category = $${idx} `; params.push(category); idx++; }
    if (status) { where += `AND status = $${idx} `; params.push(status); idx++; }
    if (metalType) { where += `AND metal_type = $${idx} `; params.push(metalType); idx++; }
    const { rows } = await query(
      `SELECT * FROM items WHERE shop_id = $1 ${where}ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return toCamelRows(rows);
  },
};
