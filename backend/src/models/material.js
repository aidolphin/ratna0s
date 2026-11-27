import { BaseModel, query, toCamelRows } from './base.js';

export const MaterialModel = {
  ...BaseModel('materials'),
  async findByType(shopId, type) {
    const { rows } = await query(`SELECT * FROM materials WHERE shop_id = $1 AND type = $2 ORDER BY name`, [shopId, type]);
    return toCamelRows(rows);
  },
};

export const ExchangeModel = {
  ...BaseModel('exchanges'),
  async search(shopId, { customerName, startDate, endDate, limit = 50, offset = 0 }) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (customerName) { where += `AND customer_name ILIKE $${idx} `; params.push(`%${customerName}%`); idx++; }
    if (startDate) { where += `AND created_at >= $${idx} `; params.push(startDate); idx++; }
    if (endDate) { where += `AND created_at <= $${idx} `; params.push(endDate); idx++; }
    const { rows } = await query(
      `SELECT * FROM exchanges WHERE shop_id = $1 ${where}ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return toCamelRows(rows);
  },
};

export const ExpenseModel = {
  ...BaseModel('expenses'),
  async search(shopId, { category, status, startDate, endDate, limit = 50, offset = 0 }) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (category) { where += `AND category = $${idx} `; params.push(category); idx++; }
    if (status) { where += `AND status = $${idx} `; params.push(status); idx++; }
    if (startDate) { where += `AND date >= $${idx} `; params.push(startDate); idx++; }
    if (endDate) { where += `AND date <= $${idx} `; params.push(endDate); idx++; }
    const { rows } = await query(
      `SELECT * FROM expenses WHERE shop_id = $1 ${where}ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return toCamelRows(rows);
  },
  async summary(shopId, { startDate, endDate }) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (startDate) { where += `AND date >= $${idx} `; params.push(startDate); idx++; }
    if (endDate) { where += `AND date <= $${idx} `; params.push(endDate); idx++; }
    const { rows } = await query(
      `SELECT COUNT(*)::int AS expense_count, COALESCE(SUM(amount_cents),0)::bigint AS total_cents FROM expenses WHERE shop_id = $1 ${where} AND status <> 'cancelled'`,
      params
    );
    return rows[0];
  },
};

export const MetalTransactionModel = {
  ...BaseModel('metal_transactions'),
  async search(shopId, { type, metal, startDate, endDate, limit = 50, offset = 0 }) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (type) { where += `AND type = $${idx} `; params.push(type); idx++; }
    if (metal) { where += `AND metal = $${idx} `; params.push(metal); idx++; }
    if (startDate) { where += `AND date >= $${idx} `; params.push(startDate); idx++; }
    if (endDate) { where += `AND date <= $${idx} `; params.push(endDate); idx++; }
    const { rows } = await query(
      `SELECT * FROM metal_transactions WHERE shop_id = $1 ${where}ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return toCamelRows(rows);
  },
};
