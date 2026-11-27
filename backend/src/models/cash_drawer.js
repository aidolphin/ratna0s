import { BaseModel, query } from './base.js';

export const CashDrawerModel = {
  ...BaseModel('cash_drawers'),

  async findOpenByShop(shopId) {
    const { rows } = await query(
      `SELECT * FROM cash_drawers WHERE shop_id = $1 AND status = 'open' ORDER BY opened_at DESC LIMIT 1`,
      [shopId]
    );
    return rows.map(r => ({
      id: r.id,
      shop_id: r.shop_id,
      user_id: r.user_id,
      status: r.status,
      opening_balance: r.opening_balance,
      closing_balance: r.closing_balance,
      expected_close: r.expected_close,
      variance: r.variance,
      opened_at: r.opened_at,
      closed_at: r.closed_at,
      notes: r.notes,
    }))[0] || null;
  },

  async findTxns(cashDrawerId, { limit = 100, offset = 0 } = {}) {
    const { rows } = await query(
      `SELECT * FROM cash_drawer_txns WHERE cash_drawer_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
      [cashDrawerId, limit, offset]
    );
    return rows.map(r => ({
      id: r.id,
      cash_drawer_id: r.cash_drawer_id,
      type: r.type,
      amount_cents: r.amount_cents,
      reason: r.reason,
      reference: r.reference,
      created_at: r.created_at,
    }));
  },

  async addTxn(cashDrawerId, { type, amount_cents, reason = '', reference = '' }) {
    await query(
      `INSERT INTO cash_drawer_txns (cash_drawer_id, type, amount_cents, reason, reference)
       VALUES ($1, $2, $3, $4, $5)`,
      [cashDrawerId, type, Number(amount_cents || 0), reason, reference]
    );
  },

  async close(cashDrawerId, shopId, { closing_balance, notes = '' }) {
    const existing = await this.findById(cashDrawerId, shopId);
    if (!existing) return null;
    if (existing.status === 'closed') return existing;

    const opening = Number(existing.opening_balance || 0);
    const closing = Number(closing_balance || 0);

    // Compute expected: opening + sum(cash_in + sale) - sum(cash_out + refund + expense)
    const { rows } = await query(
      `SELECT
         COALESCE(SUM(CASE WHEN type IN ('cash_in','sale') THEN amount_cents ELSE 0 END),0) AS ins,
         COALESCE(SUM(CASE WHEN type IN ('cash_out','refund','expense') THEN amount_cents ELSE 0 END),0) AS outs
       FROM cash_drawer_txns WHERE cash_drawer_id = $1`,
      [cashDrawerId]
    );
    const ins = Number(rows[0].ins || 0);
    const outs = Number(rows[0].outs || 0);
    const expected = opening + ins - outs;
    const variance = closing - expected;

    const { rows: updated } = await query(
      `UPDATE cash_drawers
       SET status = 'closed', closing_balance = $1, expected_close = $2, variance = $3, closed_at = now(), notes = $4
       WHERE id = $5 AND shop_id = $6
       RETURNING *`,
      [closing, expected, variance, notes || existing.notes, cashDrawerId, shopId]
    );
    return updated[0] ? {
      id: updated[0].id,
      shop_id: updated[0].shop_id,
      user_id: updated[0].user_id,
      status: updated[0].status,
      opening_balance: updated[0].opening_balance,
      closing_balance: updated[0].closing_balance,
      expected_close: updated[0].expected_close,
      variance: updated[0].variance,
      opened_at: updated[0].opened_at,
      closed_at: updated[0].closed_at,
      notes: updated[0].notes,
    } : null;
  },
};
