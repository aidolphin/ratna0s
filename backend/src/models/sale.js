import { BaseModel, query, toCamelRows } from './base.js';

export const SaleModel = {
  ...BaseModel('sales'),
  async findByInvoice(shopId, invoiceNumber) {
    const { rows } = await query(`SELECT * FROM sales WHERE shop_id = $1 AND invoice_number = $2 LIMIT 1`, [shopId, invoiceNumber]);
    return rows[0] || null;
  },
  async search(shopId, { customerName, startDate, endDate, limit = 50, offset = 0 }) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (customerName) { where += `AND customer_name ILIKE $${idx} `; params.push(`%${customerName}%`); idx++; }
    if (startDate) { where += `AND created_at >= $${idx} `; params.push(startDate); idx++; }
    if (endDate) { where += `AND created_at <= $${idx} `; params.push(endDate); idx++; }
    const { rows } = await query(
      `SELECT * FROM sales WHERE shop_id = $1 ${where}ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return toCamelRows(rows);
  },
  async summary(shopId, { startDate, endDate }) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (startDate) { where += `AND created_at >= $${idx} `; params.push(startDate); idx++; }
    if (endDate) { where += `AND created_at <= $${idx} `; params.push(endDate); idx++; }
    const { rows } = await query(
      `SELECT COUNT(*)::int AS sales_count, COALESCE(SUM(total_cents),0)::bigint AS total_cents FROM sales WHERE shop_id = $1 ${where}`,
      params
    );
    return rows[0];
  },
};
