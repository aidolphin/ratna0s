import { BaseModel, query } from './base.js';

export const ShopModel = {
  ...BaseModel('shops'),
  async findBySlug(slug) {
    const { rows } = await query(`SELECT * FROM shops WHERE slug = $1`, [slug]);
    return rows[0] || null;
  },
  async updateSettings(shopId, settings) {
    await query(`UPDATE shops SET settings = $1, updated_at = now() WHERE id = $2`, [JSON.stringify(settings), shopId]);
    return this.findById(shopId);
  },
};
