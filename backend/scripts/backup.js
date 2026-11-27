import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

async function main() {
  await import('dotenv').then((d) => d.config());

  const BACKUP_DIR = path.resolve(process.cwd(), 'backups');
  const KEEP_COUNT = 10;

  function getDbUrl() {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error('DATABASE_URL is not configured. Set it in .env');
    }
    return url;
  }

  function getDbName() {
    const url = getDbUrl();
    const match = url.match(/\/([^/?]+)(\?|$)/);
    return match ? match[1] : 'ratnaos';
  }

  function ensureBackupDir() {
    if (!fs.existsSync(BACKUP_DIR)) {
      fs.mkdirSync(BACKUP_DIR, { recursive: true });
    }
  }

  function rotateBackups() {
    const files = fs
      .readdirSync(BACKUP_DIR)
      .filter((f) => f.endsWith('.sql.gz'))
      .map((f) => ({
        name: f,
        mtime: fs.statSync(path.join(BACKUP_DIR, f)).mtimeMs,
      }))
      .sort((a, b) => b.mtime - a.mtime);

    for (let i = KEEP_COUNT; i < files.length; i++) {
      const oldFile = path.join(BACKUP_DIR, files[i].name);
      fs.unlinkSync(oldFile);
      console.log(`Rotated out old backup: ${files[i].name}`);
    }
  }

  ensureBackupDir();
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dbName = getDbName();
  const backupFile = path.join(BACKUP_DIR, `${dbName}_${timestamp}.sql`);
  const compressedFile = `${backupFile}.gz`;

  console.log(`Backing up database '${dbName}'...`);

  // Run pg_dump with --no-owner --no-privileges for portability across environments
  execSync(`pg_dump "${getDbUrl()}" --no-owner --no-privileges > "${backupFile}"`, {
    stdio: 'inherit',
  });

  // Compress with gzip (removes the uncompressed file)
  execSync(`gzip -f "${backupFile}"`, { stdio: 'inherit' });

  // Verify backup integrity: gzip self-test
  console.log('Verifying backup integrity (gzip self-test)...');
  execSync(`gzip -t "${compressedFile}"`, { stdio: 'inherit' });

  // Verify the dump starts with valid PostgreSQL content
  const gunzipped = execSync(`gunzip -c "${compressedFile}"`, { encoding: 'utf8' });
  const firstLines = gunzipped.split('\n').slice(0, 5).join('\n');
  if (!firstLines.includes('PostgreSQL') && !firstLines.includes('SET') && !firstLines.includes('CREATE')) {
    throw new Error('Backup verification failed: dump does not appear to be a valid PostgreSQL SQL dump');
  }

  const stats = fs.statSync(compressedFile);
  console.log(`Backup created: ${compressedFile} (${stats.size} bytes)`);

  // Rotate old backups beyond KEEP_COUNT
  rotateBackups();

  return compressedFile;
}

main().catch((err) => {
  console.error('Backup failed:', err.message);
  process.exit(1);
});
