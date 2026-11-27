import { BaseModel, query, toCamelRows } from './base.js';

export const StockTransferModel = {
  ...BaseModel('stock_transfers'),

  async findByShop(shopId, { limit = 100, offset = 0, order = 'created_at DESC', status } = {}) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (status) { where += `AND status = $${idx} `; params.push(status); idx++; }
    const { rows } = await query(
      `SELECT * FROM stock_transfers WHERE shop_id = $1 ${where}ORDER BY ${order} LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return rows.map(r => ({
      id: r.id,
      shop_id: r.shop_id,
      from_branch_id: r.from_branch_id,
      to_branch_id: r.to_branch_id,
      transfer_number: r.transfer_number,
      transfer_date: r.transfer_date,
      status: r.status,
      total_items: r.total_items,
      total_weight: r.total_weight,
      notes: r.notes,
      shipped_by: r.shipped_by,
      shipped_at: r.shipped_at,
      received_by: r.received_by,
      received_at: r.received_at,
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
      `SELECT COUNT(*)::int AS cnt FROM stock_transfers WHERE shop_id = $1 ${where}`,
      params
    );
    return rows[0].cnt;
  },

  async findByNumber(shopId, transferNumber) {
    const { rows } = await query(`SELECT * FROM stock_transfers WHERE shop_id = $1 AND transfer_number = $2 LIMIT 1`, [shopId, transferNumber]);
    return rows[0] || null;
  },
};

export const StockTransferItemModel = {
  ...BaseModel('stock_transfer_items'),

  async findByTransfer(stockTransferId, shopId) {
    const { rows } = await query(
      `SELECT * FROM stock_transfer_items WHERE stock_transfer_id = $1 AND shop_id = $2 ORDER BY created_at`,
      [stockTransferId, shopId]
    );
    return toCamelRows(rows);
  },
};
