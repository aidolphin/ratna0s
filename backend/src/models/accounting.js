import { BaseModel, query, toCamelRows } from './base.js';

export const AccountModel = {
  ...BaseModel('accounts'),
  async findByCode(shopId, code) {
    const { rows } = await query(`SELECT * FROM accounts WHERE shop_id = $1 AND code = $2 LIMIT 1`, [shopId, code]);
    return rows[0] || null;
  },
  async findByType(shopId, type) {
    const { rows } = await query(`SELECT * FROM accounts WHERE shop_id = $1 AND type = $2 AND active = true ORDER BY code`, [shopId, type]);
    return toCamelRows(rows);
  },
};

export const FiscalYearModel = {
  ...BaseModel('fiscal_years'),
  async findOpen(shopId) {
    const { rows } = await query(`SELECT * FROM fiscal_years WHERE shop_id = $1 AND status = 'open' ORDER BY start_date DESC LIMIT 1`, [shopId]);
    return rows[0] || null;
  },
};

export const JournalEntryModel = {
  ...BaseModel('journal_entries'),
  async findByVoucher(shopId, voucherNumber) {
    const { rows } = await query(`SELECT * FROM journal_entries WHERE shop_id = $1 AND voucher_number = $2 LIMIT 1`, [shopId, voucherNumber]);
    return rows[0] || null;
  },
  async lines(entryId) {
    const { rows } = await query(`SELECT * FROM journal_lines WHERE entry_id = $1 ORDER BY id`, [entryId]);
    return rows;
  },
  async summary(shopId, { startDate, endDate }) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (startDate) { where += `AND date >= $${idx} `; params.push(startDate); idx++; }
    if (endDate) { where += `AND date <= $${idx} `; params.push(endDate); idx++; }
    const { rows } = await query(
      `SELECT COUNT(*)::int AS entry_count, COALESCE(SUM(debit_cents),0)::bigint AS total_debit, COALESCE(SUM(credit_cents),0)::bigint AS total_credit FROM journal_lines jl JOIN journal_entries je ON je.id = jl.entry_id WHERE je.shop_id = $1 ${where}`,
      params
    );
    return rows[0];
  },
};

export const JournalLineModel = {
  ...BaseModel('journal_lines'),
};

export const ShopSettingModel = {
  ...BaseModel('shop_settings'),
  async get(shopId, key) {
    const { rows } = await query(`SELECT value FROM shop_settings WHERE shop_id = $1 AND key = $2 LIMIT 1`, [shopId, key]);
    return rows[0]?.value ?? null;
  },
  async set(shopId, key, value) {
    await query(
      `INSERT INTO shop_settings (id, shop_id, key, value, updated_at) VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (shop_id, key) DO UPDATE SET value = $4, updated_at = now()`,
      [randomUUID(), shopId, key, JSON.stringify(value)]
    );
    return this.get(shopId, key);
  },
};

import { randomUUID } from 'crypto';

export const AuditModel = {
  ...BaseModel('audit_log'),
  async record(shopId, event, detail, userId) {
    return this.create({ id: randomUUID(), shop_id: shopId, event, detail: detail || {}, user_id: userId });
  },
  async list(shopId, { limit = 100, offset = 0, event }) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (event) { where += `AND event = $${idx} `; params.push(event); idx++; }
    const { rows } = await query(
      `SELECT * FROM audit_log WHERE shop_id = $1 ${where}ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return rows;
  },
};
