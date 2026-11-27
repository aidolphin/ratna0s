import { BackupScheduleModel } from '../models/index.js';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import { query } from '../config/db.js';

const execFileAsync = promisify(execFile);
const BACKUPS_DIR = path.resolve(process.cwd(), 'backups');

function matchesCronField(value, field) {
  if (field === '*') return true;
  const parts = field.split(',');
  for (const part of parts) {
    if (part.includes('/')) {
      const [base, step] = part.split('/');
      const start = base === '*' ? 0 : parseInt(base, 10);
      const stepNum = parseInt(step, 10);
      if (value >= start && (value - start) % stepNum === 0) return true;
    } else if (part.includes('-')) {
      const [lo, hi] = part.split('-').map(Number);
      if (value >= lo && value <= hi) return true;
    } else if (parseInt(part, 10) === value) {
      return true;
    }
  }
  return false;
}

function matchesCron(now, cronExpression) {
  const [min, hour, dom, month, dow] = cronExpression.trim().split(/\s+/);
  return (
    matchesCronField(now.getMinutes(), min) &&
    matchesCronField(now.getHours(), hour) &&
    matchesCronField(now.getDate(), dom) &&
    matchesCronField(now.getMonth() + 1, month) &&
    matchesCronField(now.getDay(), dow)
  );
}

function nextCronTime(after, cronExpression) {
  const [min, hour, dom, month, dow] = cronExpression.trim().split(/\s+/);
  const t = new Date(after.getTime() + 1000);
  for (let i = 0; i < 366 * 24 * 60; i++) {
    if (matchesCron(t, cronExpression)) return t;
    t.setMinutes(t.getMinutes() + 1);
  }
  return null;
}

let schedulerInterval = null;
let schedules = [];

async function loadSchedules() {
  try {
    const res = await query(`SELECT * FROM backup_schedules WHERE enabled = true`);
    schedules = res.rows.map(r => ({
      id: r.id,
      shop_id: r.shop_id,
      cron_expression: r.cron_expression,
      next_run: r.next_run ? new Date(r.next_run) : null,
    }));
  } catch (err) {
    console.warn('Backup scheduler: failed to load schedules:', err.message);
  }
}

async function runBackupForShop(shopId) {
  const backupName = `backup_${shopId}_${Date.now()}.sql`;
  const backupPath = path.join(BACKUPS_DIR, backupName);
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });

  try {
    await execFileAsync('pg_dump', [
      '-h', 'localhost',
      '-U', 'sagarthapa',
      '-d', 'ratnaos',
      '-f', backupPath,
    ]);
  } catch (err) {
    console.warn(`Backup scheduler: pg_dump failed for shop ${shopId}:`, err.message);
    return;
  }

  const crypto = await import('crypto');
  const fileHash = crypto.createHash('sha256');
  const stream = fs.createReadStream(backupPath);
  for await (const chunk of stream) fileHash.update(chunk);
  const checksum = fileHash.digest('hex');

  await query(
    `INSERT INTO backup_verifications (id, shop_id, backup_name, verified, verified_at, checksum, row_counts, notes, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [randomUUID(), shopId, backupName, true, new Date().toISOString(), checksum, '{}', 'Automated scheduled backup', 'system']
  );

  await query(
    `UPDATE backup_schedules SET last_run = $1, next_run = $2, updated_at = $3 WHERE id = $4`,
    [new Date().toISOString(), new Date().toISOString(), new Date().toISOString(), schedules.find(s => s.shop_id === shopId)?.id]
  );

  console.log(`Backup scheduler: created backup ${backupName} for shop ${shopId}`);
}

async function tick() {
  const now = new Date();
  for (const schedule of schedules) {
    const due = schedule.next_run ? schedule.next_run <= now : false;
    if (!due) continue;
    try {
      await runBackupForShop(schedule.shop_id);
      schedule.next_run = nextCronTime(now, schedule.cron_expression);
      await query(
        `UPDATE backup_schedules SET next_run = $1, updated_at = $2 WHERE id = $3`,
        [schedule.next_run, new Date().toISOString(), schedule.id]
      );
    } catch (err) {
      console.warn(`Backup scheduler: failed for shop ${schedule.shop_id}:`, err.message);
    }
  }
}

export function startBackupScheduler() {
  loadSchedules();
  schedulerInterval = setInterval(tick, 60000);
  tick();
  console.log('Backup scheduler started');
}

export function stopBackupScheduler() {
  if (schedulerInterval) {
    clearInterval(schedulerInterval);
    schedulerInterval = null;
  }
}
