import { BaseModel, query, toCamelRows } from './base.js';

export const PurchaseModel = {
  ...BaseModel('purchases'),

  async findByInvoice(shopId, invoiceNumber) {
    const { rows } = await query(`SELECT * FROM purchases WHERE shop_id = $1 AND invoice_number = $2 LIMIT 1`, [shopId, invoiceNumber]);
    return rows[0] || null;
  },

  async search(shopId, { status, startDate, endDate, limit = 50, offset = 0 }) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (status) { where += `AND status = $${idx} `; params.push(status); idx++; }
    if (startDate) { where += `AND date >= $${idx} `; params.push(startDate); idx++; }
    if (endDate) { where += `AND date <= $${idx} `; params.push(endDate); idx++; }
    const { rows } = await query(
      `SELECT * FROM purchases WHERE shop_id = $1 ${where}ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return toCamelRows(rows);
  },
};

export const PurchaseItemModel = {
  ...BaseModel('purchase_items'),

  async findByPurchase(purchaseId, shopId) {
    if (shopId) {
      const { rows } = await query(`SELECT * FROM purchase_items WHERE purchase_id = $1 AND shop_id = $2 ORDER BY created_at`, [purchaseId, shopId]);
      return toCamelRows(rows);
    }
    const { rows } = await query(`SELECT * FROM purchase_items WHERE purchase_id = $1 ORDER BY created_at`, [purchaseId]);
    return toCamelRows(rows);
  },

  async findPendingByShop(shopId) {
    const { rows } = await query(`SELECT * FROM purchase_items WHERE shop_id = $1 AND status = 'pending' ORDER BY created_at`, [shopId]);
    return toCamelRows(rows);
  },
};

export const SalesReturnModel = {
  ...BaseModel('sales_returns'),

  async findByReturnNumber(shopId, returnNumber) {
    const { rows } = await query(`SELECT * FROM sales_returns WHERE shop_id = $1 AND return_number = $2 LIMIT 1`, [shopId, returnNumber]);
    return rows[0] || null;
  },

  async search(shopId, { status, startDate, endDate, limit = 50, offset = 0 }) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (status) { where += `AND status = $${idx} `; params.push(status); idx++; }
    if (startDate) { where += `AND created_at >= $${idx} `; params.push(startDate); idx++; }
    if (endDate) { where += `AND created_at <= $${idx} `; params.push(endDate); idx++; }
    const { rows } = await query(
      `SELECT * FROM sales_returns WHERE shop_id = $1 ${where}ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return toCamelRows(rows);
  },

  async findByOriginalSale(shopId, originalSaleId) {
    const { rows } = await query(`SELECT * FROM sales_returns WHERE shop_id = $1 AND original_sale_id = $2 ORDER BY created_at DESC`, [shopId, originalSaleId]);
    return toCamelRows(rows);
  },
};

export const SaleReturnItemModel = {
  ...BaseModel('sale_return_items'),

  async findByReturn(salesReturnId, shopId) {
    if (shopId) {
      const { rows } = await query(`SELECT * FROM sale_return_items WHERE sales_return_id = $1 AND shop_id = $2 ORDER BY created_at`, [salesReturnId, shopId]);
      return toCamelRows(rows);
    }
    const { rows } = await query(`SELECT * FROM sale_return_items WHERE sales_return_id = $1 ORDER BY created_at`, [salesReturnId]);
    return toCamelRows(rows);
  },

  async findPendingRestockByShop(shopId) {
    const { rows } = await query(`SELECT * FROM sale_return_items WHERE shop_id = $1 AND status = 'pending' ORDER BY created_at`, [shopId]);
    return toCamelRows(rows);
  },
};

export const SaleCancellationModel = {
  ...BaseModel('sale_cancellations'),

  async findByCancellationNumber(shopId, cancellationNumber) {
    const { rows } = await query(`SELECT * FROM sale_cancellations WHERE shop_id = $1 AND cancellation_number = $2 LIMIT 1`, [shopId, cancellationNumber]);
    return rows[0] || null;
  },

  async search(shopId, { status, startDate, endDate, limit = 50, offset = 0 }) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (status) { where += `AND status = $${idx} `; params.push(status); idx++; }
    if (startDate) { where += `AND created_at >= $${idx} `; params.push(startDate); idx++; }
    if (endDate) { where += `AND created_at <= $${idx} `; params.push(endDate); idx++; }
    const { rows } = await query(
      `SELECT * FROM sale_cancellations WHERE shop_id = $1 ${where}ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return toCamelRows(rows);
  },

  async findByOriginalSale(shopId, originalSaleId) {
    const { rows } = await query(`SELECT * FROM sale_cancellations WHERE shop_id = $1 AND original_sale_id = $2 ORDER BY created_at DESC`, [shopId, originalSaleId]);
    return toCamelRows(rows);
  },
};
