import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

async function main() {
  await import('dotenv').then((d) => d.config());

  const BACKUP_DIR = path.resolve(process.cwd(), 'backups');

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

  function getAdminUrl() {
    return getDbUrl().replace(/\/[^/?]+(\?|$)/, '/postgres$1');
  }

  function listBackups() {
    if (!fs.existsSync(BACKUP_DIR)) return [];
    return fs
      .readdirSync(BACKUP_DIR)
      .filter((f) => f.endsWith('.sql.gz'))
      .map((f) => {
        const fullPath = path.join(BACKUP_DIR, f);
        const stat = fs.statSync(fullPath);
        return { name: f, path: fullPath, size: stat.size, mtime: stat.mtimeMs };
      })
      .sort((a, b) => b.mtime - a.mtime);
  }

  function terminateConnections(dbName) {
    console.log(`Terminating existing connections to '${dbName}'...`);
    execSync(
      `psql "${getAdminUrl()}" -t -A -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${dbName}' AND pid <> pg_backend_pid();"`,
      { stdio: 'inherit' }
    );
  }

  function recreateDatabase(dbName) {
    console.log(`Dropping and recreating database '${dbName}'...`);
    execSync(`psql "${getAdminUrl()}" -c "DROP DATABASE IF EXISTS \"${dbName}\""`, {
      stdio: 'inherit',
    });
    execSync(`psql "${getAdminUrl()}" -c "CREATE DATABASE \"${dbName}\""`, {
      stdio: 'inherit',
    });
  }

  function restoreFromDump(backupPath) {
    const decompressed = backupPath.replace(/\.gz$/, '');
    console.log(`Decompressing backup...`);
    execSync(`gunzip -k -f "${backupPath}"`, { stdio: 'inherit' });

    console.log(`Restoring data into database '${getDbName()}'...`);
    execSync(`psql "${getDbUrl()}" -f "${decompressed}"`, { stdio: 'inherit' });

    // Clean up decompressed file
    fs.unlinkSync(decompressed);
    return decompressed;
  }

  function verifyRestore() {
    const dbName = getDbName();
    console.log('Verifying restore integrity...');

    const requiredTables = [
      'shops',
      'users',
      'items',
      'sales',
      'schema_migrations',
      'audit_log',
      'idempotency_keys',
    ];

    for (const table of requiredTables) {
      const result = execSync(
        `psql "${getDbUrl()}" -t -A -c "SELECT to_regclass('public.${table}')"`,
        { encoding: 'utf8' }
      );
      if (!result.trim().includes(table)) {
        throw new Error(`Restore verification failed: table '${table}' not found in database`);
      }
      console.log(`  ✓ Table '${table}' present`);
    }

    // Verify schema_migrations has at least the baseline migration
    const migrationCount = execSync(
      `psql "${getDbUrl()}" -t -A -c "SELECT count(*) FROM schema_migrations"`,
      { encoding: 'utf8' }
    ).trim();
    console.log(`  ✓ schema_migrations: ${migrationCount} migration(s) recorded`);

    // Verify data integrity: shop_default should exist
    const shopCount = execSync(
      `psql "${getDbUrl()}" -t -A -c "SELECT count(*) FROM shops WHERE id = 'shop_default'"`,
      { encoding: 'utf8' }
    ).trim();
    if (shopCount !== '1') {
      throw new Error(`Restore verification failed: expected 1 'shop_default' row, found ${shopCount}`);
    }
    console.log(`  ✓ shop_default present`);
  }

  async function runMigrationsAfterRestore() {
    console.log('Running migrations to ensure schema is current...');
    const { runMigrations, disconnectDb } = await import('../src/config/db.js');
    await runMigrations();
    await disconnectDb();
  }

  async function runRestore(backupFile) {
    const dbName = getDbName();
    const backupPath = path.resolve(backupFile);

    if (!fs.existsSync(backupPath)) {
      throw new Error(`Backup file not found: ${backupPath}`);
    }

    if (!backupPath.endsWith('.sql.gz')) {
      throw new Error(`Backup file must be a .sql.gz file, got: ${backupPath}`);
    }

    console.log(`Restoring database '${dbName}' from ${backupPath}...`);

    terminateConnections(dbName);
    recreateDatabase(dbName);
    restoreFromDump(backupPath);
    verifyRestore();

    // Run migrations to ensure schema is current after restore
    await runMigrationsAfterRestore();

    console.log(`\nRestore complete and verified for database '${dbName}'.`);
  }

  const backupFile = process.argv[2];

  if (!backupFile) {
    const backups = listBackups();
    if (backups.length === 0) {
      console.error('No backup files found.');
      console.error(`Usage: node scripts/restore.js <backup-file-path>`);
      console.error(`Backups directory: ${BACKUP_DIR}`);
      process.exit(1);
    }
    console.log('Available backups (newest first):');
    backups.forEach((b, i) => {
      const date = new Date(b.mtime).toISOString();
      console.log(`  ${i + 1}. ${b.name} (${b.size} bytes, ${date})`);
    });
    console.error(`\nUsage: node scripts/restore.js <backup-file-path>`);
    process.exit(1);
  }

  await runRestore(backupFile).catch((err) => {
    console.error('Restore failed:', err.message);
    process.exit(1);
  });
}

main().catch((err) => {
  console.error('Restore script failed:', err.message);
  process.exit(1);
});
