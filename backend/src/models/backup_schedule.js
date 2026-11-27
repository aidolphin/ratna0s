import { BaseModel, query, toCamel } from './base.js';

export const BackupScheduleModel = {
  ...BaseModel('backup_schedules'),

  async findByShop(shopId, { enabled } = {}) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (enabled !== undefined) { where += `AND enabled = $${idx} `; params.push(enabled); idx++; }
    const { rows } = await query(
      `SELECT * FROM backup_schedules WHERE shop_id = $1 ${where}ORDER BY created_at DESC`,
      params
    );
    return rows.map(r => ({
      id: r.id,
      shop_id: r.shop_id,
      cron_expression: r.cron_expression,
      enabled: r.enabled,
      last_run: r.last_run,
      next_run: r.next_run,
      created_by: r.created_by,
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));
  },

  async findById(id, shopId) {
    const { rows } = await query(`SELECT * FROM backup_schedules WHERE id = $1 AND shop_id = $2 LIMIT 1`, [id, shopId]);
    return toCamel(rows[0]) || null;
  },

  async updateRun(id, lastRun, nextRun, shopId) {
    await query(
      `UPDATE backup_schedules SET last_run = $1, next_run = $2, updated_at = $3 WHERE id = $4 AND shop_id = $5`,
      [lastRun, nextRun, new Date().toISOString(), id, shopId]
    );
  },
};

export const BackupVerificationModel = {
  ...BaseModel('backup_verifications'),

  async findByShop(shopId, { limit = 100, offset = 0 } = {}) {
    const { rows } = await query(
      `SELECT * FROM backup_verifications WHERE shop_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
      [shopId, limit, offset]
    );
    return rows.map(r => ({
      id: r.id,
      shop_id: r.shop_id,
      backup_name: r.backup_name,
      verified: r.verified,
      verified_at: r.verified_at,
      checksum: r.checksum,
      row_counts: r.row_counts,
      notes: r.notes,
      created_by: r.created_by,
      created_at: r.created_at,
    }));
  },

  async findByBackup(shopId, backupName) {
    const { rows } = await query(`SELECT * FROM backup_verifications WHERE shop_id = $1 AND backup_name = $2 ORDER BY created_at DESC LIMIT 1`, [shopId, backupName]);
    return rows[0] || null;
  },
};
