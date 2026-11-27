import { BaseModel, query, toCamelRows } from './base.js';

export const PurchaseReturnModel = {
  ...BaseModel('purchase_returns'),

  async findByShop(shopId, { limit = 100, offset = 0, order = 'created_at DESC', status } = {}) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (status) { where += `AND status = $${idx} `; params.push(status); idx++; }
    const { rows } = await query(
      `SELECT * FROM purchase_returns WHERE shop_id = $1 ${where}ORDER BY ${order} LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return rows.map(r => ({
      id: r.id,
      shop_id: r.shop_id,
      supplier_id: r.supplier_id,
      original_purchase_id: r.original_purchase_id,
      return_number: r.return_number,
      return_date: r.return_date,
      status: r.status,
      subtotal_cents: r.subtotal_cents,
      tax_cents: r.tax_cents,
      total_cents: r.total_cents,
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
      `SELECT COUNT(*)::int AS cnt FROM purchase_returns WHERE shop_id = $1 ${where}`,
      params
    );
    return rows[0].cnt;
  },

  async findByNumber(shopId, returnNumber) {
    const { rows } = await query(`SELECT * FROM purchase_returns WHERE shop_id = $1 AND return_number = $2 LIMIT 1`, [shopId, returnNumber]);
    return rows[0] || null;
  },
};

export const PurchaseReturnItemModel = {
  ...BaseModel('purchase_return_items'),

  async findByReturn(purchaseReturnId, shopId) {
    const { rows } = await query(
      `SELECT * FROM purchase_return_items WHERE purchase_return_id = $1 AND shop_id = $2 ORDER BY created_at`,
      [purchaseReturnId, shopId]
    );
    return toCamelRows(rows);
  },
};
