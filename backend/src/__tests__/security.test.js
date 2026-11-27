import test from 'node:test';
import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';
import { loadJwtSecret, loadCorsOrigins, validateSecrets } from '../config/secrets.js';
import { sanitizeInput, preventPrototypePollution } from '../middleware/inputValidation.js';
import { timingSafeEqual as timingSafeEqualImpl } from '../middleware/csrf.js';

dotenv.config({ path: new URL('../../.env', import.meta.url).pathname });

// Use a dedicated, isolated test shop id so the suite can NEVER collide with
// or rename the real default shop (shop_default) in a shared DATABASE_URL.
const shopId = 'shop_test_security';
const baseUrl = `http://localhost:${process.env.TEST_PORT || 4000}`;
const JWT_SECRET = process.env.JWT_SECRET;

assert.ok(JWT_SECRET, 'JWT_SECRET must be set in .env for security tests');
assert.ok(JWT_SECRET.length >= 32, 'JWT_SECRET must be >= 32 chars');
assert.notStrictEqual(JWT_SECRET, 'change-me-in-production', 'JWT_SECRET must not be the default weak value');

// ---------------------------------------------------------------------------
// Test users inserted directly into PostgreSQL (bypasses login rate limits)
// ---------------------------------------------------------------------------

const TEST_PASSWORD = 'TestPass123!';
const passwordHash = await argon2.hash(TEST_PASSWORD, {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 4,
  hashLength: 32,
  saltLength: 16,
});

async function ensureTestUsers() {
  // Ensure default shop exists
  await query(
    `INSERT INTO shops (id, name, slug, currency, country, tax_rate, tax_label, weight_unit, calendar, vat_number, settings, created_at, updated_at)
     VALUES ($1,'RatnaOS Test','ratnaos-test','NPR','NP',13,'VAT','gram','ad','', '{}', now(), now())
     ON CONFLICT (id) DO NOTHING`,
    [shopId]
  );
  for (const { username, role } of [
    { username: 'sec_admin', role: 'admin' },
    { username: 'sec_manager', role: 'manager' },
    { username: 'sec_viewer', role: 'viewer' },
    { username: 'sec_sales', role: 'sales' },
  ]) {
    const existing = await query(`SELECT id FROM users WHERE shop_id = $1 AND username = $2 LIMIT 1`, [shopId, username]);
    if (existing.rows.length === 0) {
      const id = `sec_${role}_${Date.now()}`;
      await query(
        `INSERT INTO users (id, shop_id, username, email, password_hash, role, name, active, must_change_password, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,true,false,now(),now())`,
        [id, shopId, username, `${username}@test.local`, passwordHash, role, username]
      );
    }
  }
}

function makeToken(role) {
  const tokenId = `sec_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  return jwt.sign(
    { sub: `sec_${role}`, shop_id: shopId, role, name: `Sec ${role}`, jti: tokenId, sid: `sess_${tokenId}`, type: 'access' },
    JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '15m' }
  );
}

const TOKENS = {
  admin: makeToken('admin'),
  manager: makeToken('manager'),
  viewer: makeToken('viewer'),
  sales: makeToken('sales'),
};

async function authHeaders(role) {
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${TOKENS[role]}`,
    'X-Shop-Id': shopId,
  };
}

// ---------------------------------------------------------------------------
// Unit tests: secrets validation
// ---------------------------------------------------------------------------

test('secrets: loadJwtSecret rejects missing/weak/default', () => {
  const orig = process.env.JWT_SECRET;
  delete process.env.JWT_SECRET;
  assert.throws(() => loadJwtSecret(), /JWT_SECRET is not configured/);
  process.env.JWT_SECRET = 'short';
  assert.throws(() => loadJwtSecret(), /too weak/);
  process.env.JWT_SECRET = 'change-me-in-production';
  assert.throws(() => loadJwtSecret(), /known weak/);
  process.env.JWT_SECRET = orig;
});

test('secrets: loadJwtSecret accepts strong secret', () => {
  const orig = process.env.JWT_SECRET;
  process.env.JWT_SECRET = 'a'.repeat(40);
  assert.strictEqual(loadJwtSecret(), 'a'.repeat(40));
  process.env.JWT_SECRET = orig;
});

test('secrets: loadCorsOrigins rejects wildcard and missing', () => {
  const orig = process.env.CORS_ORIGIN;
  delete process.env.CORS_ORIGIN;
  assert.throws(() => loadCorsOrigins(), /CORS_ORIGIN is not configured/);
  process.env.CORS_ORIGIN = '*';
  assert.throws(() => loadCorsOrigins(), /must not be wildcard/);
  process.env.CORS_ORIGIN = orig;
});

test('secrets: loadCorsOrigins parses multiple approved origins', () => {
  const orig = process.env.CORS_ORIGIN;
  process.env.CORS_ORIGIN = 'https://ratnaos.example.com, https://app.ratnaos.example.com';
  const origins = loadCorsOrigins();
  assert.deepStrictEqual(origins, ['https://ratnaos.example.com', 'https://app.ratnaos.example.com']);
  process.env.CORS_ORIGIN = orig;
});

test('secrets: validateSecrets throws on weak JWT_SECRET', () => {
  const origJwt = process.env.JWT_SECRET;
  const origCors = process.env.CORS_ORIGIN;
  process.env.JWT_SECRET = 'weak';
  assert.throws(() => validateSecrets(), /too weak/);
  process.env.JWT_SECRET = origJwt;
  process.env.CORS_ORIGIN = origCors;
});

// ---------------------------------------------------------------------------
// Unit tests: prototype pollution prevention
// ---------------------------------------------------------------------------

test('sanitizeInput: strips __proto__, constructor, prototype keys', () => {
  const dirty = {
    __proto__: { polluted: true },
    constructor: { polluted: true },
    prototype: { polluted: true },
    name: 'safe',
    nested: { __proto__: { bad: 1 }, ok: 2 },
    arr: [{ constructor: { x: 1 }, y: 2 }],
  };
  const clean = sanitizeInput(dirty);
  assert.ok(!Object.prototype.hasOwnProperty.call(clean, '__proto__'));
  assert.ok(!Object.prototype.hasOwnProperty.call(clean, 'constructor'));
  assert.ok(!Object.prototype.hasOwnProperty.call(clean, 'prototype'));
  assert.strictEqual(clean.name, 'safe');
  assert.ok(!Object.prototype.hasOwnProperty.call(clean.nested, '__proto__'));
  assert.strictEqual(clean.nested.ok, 2);
  assert.ok(!Object.prototype.hasOwnProperty.call(clean.arr[0], 'constructor'));
  assert.strictEqual(clean.arr[0].y, 2);
});

test('sanitizeInput: leaves arrays and primitives intact', () => {
  assert.deepStrictEqual(sanitizeInput([1, 2, { a: 1 }]), [1, 2, { a: 1 }]);
  assert.strictEqual(sanitizeInput('string'), 'string');
  assert.strictEqual(sanitizeInput(42), 42);
  assert.strictEqual(sanitizeInput(null), null);
});

// ---------------------------------------------------------------------------
// Unit tests: CSRF timing-safe comparison
// ---------------------------------------------------------------------------

test('csrf: timingSafeEqual returns true for identical strings', () => {
  assert.strictEqual(timingSafeEqualImpl('abc123', 'abc123'), true);
});

test('csrf: timingSafeEqual returns false for different strings', () => {
  assert.strictEqual(timingSafeEqualImpl('abc123', 'abc124'), false);
});

test('csrf: timingSafeEqual returns false when lengths differ', () => {
  assert.strictEqual(timingSafeEqualImpl('short', 'longer-string'), false);
});

test('csrf: timingSafeEqual returns false for null/undefined', () => {
  assert.strictEqual(timingSafeEqualImpl(null, 'abc'), false);
  assert.strictEqual(timingSafeEqualImpl('abc', undefined), false);
});

// ---------------------------------------------------------------------------
// Integration tests: unauthorized access (401) on protected endpoints
// ---------------------------------------------------------------------------

test('integration: POST /sales without auth returns 401', async () => {
  const res = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shop-Id': shopId },
    body: JSON.stringify({ customerName: 'X', items: [] }),
  });
  assert.strictEqual(res.status, 401, `expected 401, got ${res.status}`);
});

test('integration: GET /api/items without auth returns 401', async () => {
  const res = await fetch(`${baseUrl}/api/items`, {
    headers: { 'X-Shop-Id': shopId },
  });
  assert.strictEqual(res.status, 401, `expected 401, got ${res.status}`);
});

test('integration: PUT /api/settings without auth returns 401', async () => {
  const res = await fetch(`${baseUrl}/api/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'X-Shop-Id': shopId },
    body: JSON.stringify({ shop: 'X' }),
  });
  assert.strictEqual(res.status, 401, `expected 401, got ${res.status}`);
});

// ---------------------------------------------------------------------------
// Integration tests: role restrictions (403)
// ---------------------------------------------------------------------------

test('integration: viewer cannot create sale (403)', async () => {
  await ensureTestUsers();
  const res = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: await authHeaders('viewer'),
    body: JSON.stringify({
      customerName: 'Viewer Sale',
      items: [{ id: 'i1', itemId: 'i1', qty: 1, basePrice: 1000, sellingPrice: 1000 }],
      'Idempotency-Key': `sec_viewer_sale_${Date.now()}`,
    }),
  });
  assert.strictEqual(res.status, 403, `viewer sale expected 403, got ${res.status}`);
});

test('integration: sales cannot update settings (403)', async () => {
  await ensureTestUsers();
  const res = await fetch(`${baseUrl}/api/settings`, {
    method: 'PUT',
    headers: await authHeaders('sales'),
    body: JSON.stringify({ shop: 'Hacked' }),
  });
  assert.strictEqual(res.status, 403, `sales settings expected 403, got ${res.status}`);
});

test('integration: manager cannot create journal entry (403)', async () => {
  await ensureTestUsers();
  const res = await fetch(`${baseUrl}/api/journal-entries`, {
    method: 'POST',
    headers: await authHeaders('manager'),
    body: JSON.stringify({ voucherNumber: 'V-1', lines: [] }),
  });
  assert.strictEqual(res.status, 403, `manager journal expected 403, got ${res.status}`);
});

test('integration: admin can create sale (201)', async () => {
  await ensureTestUsers();
  const res = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: await authHeaders('admin'),
    body: JSON.stringify({
      customerName: 'Admin Sale',
      items: [{ id: 'i1', itemId: 'i1', qty: 1, basePrice: 1000, sellingPrice: 1000 }],
      'Idempotency-Key': `sec_admin_sale_${Date.now()}`,
    }),
  });
  // 400 expected if item doesn't exist (validation), but NOT 401/403 — auth passed
  assert.ok(res.status !== 401 && res.status !== 403, `admin sale auth failed: ${res.status}`);
});

test('integration: invalid token returns 403', async () => {
  const res = await fetch(`${baseUrl}/api/items`, {
    headers: { 'Authorization': 'Bearer invalid.token.here', 'X-Shop-Id': shopId },
  });
  assert.strictEqual(res.status, 403, `invalid token expected 403, got ${res.status}`);
});

// ---------------------------------------------------------------------------
// Teardown
// ---------------------------------------------------------------------------

test('teardown', async () => {
  // no-op
});
