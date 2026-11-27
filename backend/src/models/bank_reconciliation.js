import { BaseModel, query, toCamelRows } from './base.js';

export const BankStatementModel = {
  ...BaseModel('bank_statements'),

  async findByShop(shopId, { limit = 100, offset = 0, order = 'created_at DESC', status } = {}) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (status) { where += `AND status = $${idx} `; params.push(status); idx++; }
    const { rows } = await query(
      `SELECT * FROM bank_statements WHERE shop_id = $1 ${where}ORDER BY ${order} LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return rows.map(r => ({
      id: r.id,
      shop_id: r.shop_id,
      statement_name: r.statement_name,
      statement_date: r.statement_date,
      source: r.source,
      status: r.status,
      opening_balance_cents: r.opening_balance_cents,
      closing_balance_cents: r.closing_balance_cents,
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
      `SELECT COUNT(*)::int AS cnt FROM bank_statements WHERE shop_id = $1 ${where}`,
      params
    );
    return rows[0].cnt;
  },

  async getLines(bankStatementId, shopId) {
    const { rows } = await query(
      `SELECT * FROM bank_statement_lines WHERE bank_statement_id = $1 AND shop_id = $2 ORDER BY transaction_date`,
      [bankStatementId, shopId]
    );
    return toCamelRows(rows);
  },
};

export const BankReconciliationModel = {
  ...BaseModel('bank_reconciliations'),

  async findByShop(shopId, { limit = 100, offset = 0, order = 'created_at DESC', status } = {}) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (status) { where += `AND status = $${idx} `; params.push(status); idx++; }
    const { rows } = await query(
      `SELECT * FROM bank_reconciliations WHERE shop_id = $1 ${where}ORDER BY ${order} LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return rows.map(r => ({
      id: r.id,
      shop_id: r.shop_id,
      bank_statement_id: r.bank_statement_id,
      reconciliation_date: r.reconciliation_date,
      status: r.status,
      book_balance_cents: r.book_balance_cents,
      bank_balance_cents: r.bank_balance_cents,
      difference_cents: r.difference_cents,
      notes: r.notes,
      created_by: r.created_by,
      created_at: r.created_at,
      completed_at: r.completed_at,
    }));
  },

  async getMatches(reconciliationId, shopId) {
    const { rows } = await query(
      `SELECT * FROM reconciliation_matches WHERE bank_reconciliation_id = $1 AND shop_id = $2 ORDER BY matched_at`,
      [reconciliationId, shopId]
    );
    return toCamelRows(rows);
  },
};

export const BankStatementLineModel = {
  ...BaseModel('bank_statement_lines'),

  async findByShop(shopId, { limit = 100, offset = 0, status, statement_id } = {}) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (status) { where += `AND status = $${idx} `; params.push(status); idx++; }
    if (statement_id) { where += `AND bank_statement_id = $${idx} `; params.push(statement_id); idx++; }
    const { rows } = await query(
      `SELECT * FROM bank_statement_lines WHERE shop_id = $1 ${where}ORDER BY transaction_date LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return toCamelRows(rows);
  },
};

export const ReconciliationMatchModel = {
  ...BaseModel('reconciliation_matches'),
};
