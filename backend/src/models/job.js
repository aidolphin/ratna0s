import { BaseModel, query, toCamelRows } from './base.js';

export const KarigarModel = {
  ...BaseModel('karigars'),
  async updateStats(karigarId, stats, shopId) {
    if (shopId) {
      await query(
        `UPDATE karigars SET total_jobs = $1, total_weight_issued = $2, total_weight_returned = $3, total_wastage = $4, total_labour_earned = $5, updated_at = now() WHERE id = $6 AND shop_id = $7`,
        [stats.totalJobs, stats.totalWeightIssued, stats.totalWeightReturned, stats.totalWastage, stats.totalLabourEarned, karigarId, shopId]
      );
    } else {
      await query(
        `UPDATE karigars SET total_jobs = $1, total_weight_issued = $2, total_weight_returned = $3, total_wastage = $4, total_labour_earned = $5, updated_at = now() WHERE id = $6`,
        [stats.totalJobs, stats.totalWeightIssued, stats.totalWeightReturned, stats.totalWastage, stats.totalLabourEarned, karigarId]
      );
    }
    return this.findById(karigarId);
  },
};

export const JobModel = {
  ...BaseModel('jobs'),
  async findByCode(shopId, code) {
    const { rows } = await query(`SELECT * FROM jobs WHERE shop_id = $1 AND code = $2 LIMIT 1`, [shopId, code]);
    return rows[0] || null;
  },
  async search(shopId, { status, assignedKarigarId, priority, limit = 50, offset = 0 }) {
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (status) { where += `AND status = $${idx} `; params.push(status); idx++; }
    if (assignedKarigarId) { where += `AND assigned_karigar_id = $${idx} `; params.push(assignedKarigarId); idx++; }
    if (priority) { where += `AND priority = $${idx} `; params.push(priority); idx++; }
    const { rows } = await query(
      `SELECT * FROM jobs WHERE shop_id = $1 ${where}ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset]
    );
    return toCamelRows(rows);
  },
};

export const JobMetalIssueModel = {
  ...BaseModel('job_metal_issues'),
  async findByJob(jobId, shopId) {
    if (shopId) {
      const { rows } = await query(`SELECT * FROM job_metal_issues WHERE job_id = $1 AND shop_id = $2 ORDER BY created_at DESC`, [jobId, shopId]);
      return toCamelRows(rows);
    }
    const { rows } = await query(`SELECT * FROM job_metal_issues WHERE job_id = $1 ORDER BY created_at DESC`, [jobId]);
    return toCamelRows(rows);
  },
  async findByKarigar(shopId, karigarId) {
    const { rows } = await query(`SELECT * FROM job_metal_issues WHERE shop_id = $1 AND karigar = $2 ORDER BY created_at DESC`, [shopId, karigarId]);
    return toCamelRows(rows);
  },
};

export const JobMaterialReturnModel = {
  ...BaseModel('job_material_returns'),
  async findByJob(jobId, shopId) {
    if (shopId) {
      const { rows } = await query(`SELECT * FROM job_material_returns WHERE job_id = $1 AND shop_id = $2 ORDER BY created_at DESC`, [jobId, shopId]);
      return toCamelRows(rows);
    }
    const { rows } = await query(`SELECT * FROM job_material_returns WHERE job_id = $1 ORDER BY created_at DESC`, [jobId]);
    return toCamelRows(rows);
  },
  async findByKarigar(shopId, karigarId) {
    const { rows } = await query(`SELECT * FROM job_material_returns WHERE shop_id = $1 AND karigar = $2 ORDER BY created_at DESC`, [shopId, karigarId]);
    return toCamelRows(rows);
  },
};
