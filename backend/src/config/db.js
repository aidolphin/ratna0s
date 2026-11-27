import { Pool } from 'pg';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');

let pool = null;

export function getPool() {
  if (!pool) {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error('DATABASE_URL is not configured. Set it in .env (see backend/.env.example).');
    }
    pool = new Pool({
      connectionString: databaseUrl,
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });

    pool.on('error', (err) => {
      console.error('Unexpected PostgreSQL pool error:', err.message);
    });
  }
  return pool;
}

export async function query(text, params = []) {
  const start = Date.now();
  try {
    const res = await getPool().query(text, params);
    const duration = Date.now() - start;
    if (duration > 1000) {
      console.warn(`Slow query: ${duration}ms - ${text.substring(0, 120)}`);
    }
    return res;
  } catch (err) {
    console.error('Query error:', err.message);
    console.error('Query text:', text.substring(0, 300));
    throw err;
  }
}

export async function connectDb() {
  const p = getPool();
  const client = await p.connect();
  try {
    await client.query('SELECT 1');
    console.log('PostgreSQL connected');
    return true;
  } finally {
    client.release();
  }
}

export async function disconnectDb() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

/**
 * Run a callback within a PostgreSQL transaction.
 * Begins a transaction, runs `work(client)`, commits on success,
 * rolls back on any thrown error, and releases the client.
 * Throws the original error after rollback so callers can handle it.
 */
export async function transaction(work) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      console.error('Transaction rollback failed:', rollbackErr.message);
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function ensureMigrationsTable() {
  await query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      checksum TEXT NOT NULL
    )
  `);
}

export async function getAppliedMigrations() {
  const { rows } = await query('SELECT version FROM schema_migrations ORDER BY version');
  return rows.map((r) => r.version);
}

export async function listMigrationFiles() {
  const fs = await import('fs');
  if (!fs.existsSync(MIGRATIONS_DIR)) return [];
  return fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
}

export async function runMigrations() {
  await ensureMigrationsTable();
  const applied = await getAppliedMigrations();
  const files = await listMigrationFiles();

  let appliedCount = 0;
  for (const file of files) {
    const version = file.replace(/\.sql$/, '');
    if (applied.includes(version)) continue;

    const fs = await import('fs');
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    const checksum = crypto.createHash('sha256').update(sql).digest('hex');

    // Split into individual statements; pg does not support multi-statement queries.
    const statements = sql
      .split(';')
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && !s.startsWith('--'));

    await transaction(async (client) => {
      for (const stmt of statements) {
        await client.query(stmt + ';');
      }
      await client.query(
        `INSERT INTO schema_migrations (version, name, checksum) VALUES ($1, $2, $3)`,
        [version, file, checksum]
      );
    });

    appliedCount += 1;
    console.log(`Migration applied: ${version}`);
  }

  console.log(
    `Migrations complete: ${appliedCount} applied, ${files.length - appliedCount} already applied`
  );
}

export async function rollbackMigration(version) {
  const fs = await import('fs');
  const downFile = path.join(MIGRATIONS_DIR, `${version}.down.sql`);
  if (!fs.existsSync(downFile)) {
    throw new Error(`No down migration found for ${version}`);
  }

  const sql = fs.readFileSync(downFile, 'utf8');
  const statements = sql
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !s.startsWith('--'));

  await transaction(async (client) => {
    for (const stmt of statements) {
      await client.query(stmt + ';');
    }
    await client.query(`DELETE FROM schema_migrations WHERE version = $1`, [version]);
  });

  console.log(`Migration rolled back: ${version}`);
}

export default { getPool, query, transaction, connectDb, disconnectDb, runMigrations, rollbackMigration };
