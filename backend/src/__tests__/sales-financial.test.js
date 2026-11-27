import test from 'node:test';
import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import { connectDb, disconnectDb, query } from '../config/db.js';

dotenv.config({ path: new URL('../../.env', import.meta.url).pathname });

const shopId = 'shop_default';
const RUN = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
const concurrentName = `Concurrent Customer ${RUN}`;
const retryName = `Retry Customer ${RUN}`;
const baseUrl = `http://localhost:${process.env.TEST_PORT || 4000}`;
const JWT_SECRET = process.env.JWT_SECRET || 'change-me-in-production';

// Construct a valid admin access JWT directly (bypasses login rate limiter)
function makeAccessToken() {
  const tokenId = `test_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  return jwt.sign(
    {
      sub: 'admin',
      shop_id: shopId,
      role: 'admin',
      name: 'Administrator',
      jti: tokenId,
      sid: `sess_${tokenId}`,
      type: 'access',
    },
    JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '8h' }
  );
}

const TOKEN = makeAccessToken();
const AUTH_HEADERS = {
  'Content-Type': 'application/json',
  'Authorization': `Bearer ${TOKEN}`,
  'X-Shop-Id': shopId,
};

async function assertJson(res, expectedStatus, label) {
  const text = await res.text();
  assert.strictEqual(res.status, expectedStatus, `${label}: ${text}`);
  return text.length ? JSON.parse(text) : {};
}

async function createItem(overrides = {}) {
  const item = {
    id: `test_item_${Date.now()}_${Math.random().toString(36).slice(2)}`,
    sku: `TEST-${Date.now()}`,
    name: 'Test 22K Ring',
    category: 'gold',
    metalType: 'Gold',
    purity: '22K',
    grossWeight: 5,
    netWeight: 5,
    stoneWeight: 0,
    makingCharge: 200,
    wastagePercent: 3,
    costPriceCents: 4000000,
    sellingPriceCents: 5000000,
    status: 'stock',
    location: 'Showcase',
    images: [],
    tags: [],
    schemaVersion: 2,
    ...overrides,
  };
  const res = await fetch(`${baseUrl}/api/items`, {
    method: 'POST',
    headers: AUTH_HEADERS,
    body: JSON.stringify(item),
  });
  await assertJson(res, 201, 'create item failed');
  return item;
}

async function getItemStatus(itemId) {
  const { rows } = await query(`SELECT status FROM items WHERE id = $1`, [itemId]);
  return rows[0] ? rows[0].status : null;
}

test('setup: verify server reachable and DB connected', async () => {
  await connectDb();
  let ok = false;
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`${baseUrl}/health`);
      if (res.status === 200) { ok = true; break; }
    } catch (_) {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.ok(ok, `test server not reachable at ${baseUrl}`);
});

test('POST /sales: creates sale with authoritative totals and deducts stock (transaction)', async () => {
  const item = await createItem({ sellingPriceCents: 5000000, netWeight: 10, purity: '22K' });

  const res = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: { ...AUTH_HEADERS, 'Idempotency-Key': `sale_test_${Date.now()}` },
    body: JSON.stringify({
      customerName: 'Walk-in Customer',
      customerId: '',
      items: [
        {
          id: item.id, itemId: item.id, qty: 1,
          basePrice: 50000, sellingPrice: 50000, discount: 0,
          netWeight: 10, purity: '22K', metalRate: 8000,
        },
      ],
      paymentMethod: 'Cash',
      notes: '',
    }),
  });
  const data = await assertJson(res, 201, 'sale failed');
  assert.strictEqual(data.success, true);
  assert.ok(data.sale.id);
  assert.ok(Number(data.sale.total_cents) > 0);
  assert.ok(Number.isInteger(Number(data.sale.subtotal_cents)));
  assert.ok(Number.isInteger(Number(data.sale.total_cents)));
  assert.strictEqual(data.sale.recalculated, true);

  const status = await getItemStatus(item.id);
  assert.strictEqual(status, 'sold');
});

test('POST /sales: duplicate idempotency key returns cached result (no double save)', async () => {
  const item = await createItem({ sellingPriceCents: 5000000 });
  const idempotencyKey = `sale_dup_${Date.now()}`;
  const body = JSON.stringify({
    customerName: 'Dup Customer',
    items: [
      { id: item.id, itemId: item.id, qty: 1, basePrice: 50000, sellingPrice: 50000, discount: 0,
        netWeight: 10, purity: '22K', metalRate: 8000 },
    ],
    paymentMethod: 'Cash',
  });

  const res1 = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: { ...AUTH_HEADERS, 'Idempotency-Key': idempotencyKey },
    body,
  });
  const data1 = await assertJson(res1, 201, 'first sale failed');

  const res2 = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: { ...AUTH_HEADERS, 'Idempotency-Key': idempotencyKey },
    body,
  });
  const data2 = await assertJson(res2, 200, 'duplicate sale should return cached');
  assert.strictEqual(data2.sale.id, data1.sale.id, 'cached sale id should match');
});

test('POST /sales: idempotency key with different body returns 409 conflict', async () => {
  const item = await createItem({ sellingPriceCents: 5000000 });
  const idempotencyKey = `sale_conf_${Date.now()}`;

  const res1 = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: { ...AUTH_HEADERS, 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({
      customerName: 'Customer A',
      items: [{ id: item.id, itemId: item.id, qty: 1, basePrice: 50000, sellingPrice: 50000, discount: 0,
        netWeight: 10, purity: '22K', metalRate: 8000 }],
      paymentMethod: 'Cash',
    }),
  });
  assert.strictEqual(res1.status, 201, `first sale failed: ${await res1.text()}`);

  const res2 = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: { ...AUTH_HEADERS, 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({
      customerName: 'Customer B',
      items: [{ id: item.id, itemId: item.id, qty: 1, basePrice: 99999, sellingPrice: 99999, discount: 0,
        netWeight: 10, purity: '22K', metalRate: 8000 }],
      paymentMethod: 'Cash',
    }),
  });
  assert.strictEqual(res2.status, 409, `conflicting body should return 409: ${await res2.text()}`);
});

test('POST /sales: missing idempotency key returns 400', async () => {
  const res = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: AUTH_HEADERS,
    body: JSON.stringify({ customerName: 'No Key', items: [] }),
  });
  await assertJson(res, 400, 'missing idempotency key should return 400');
});

test('POST /sales: empty items returns 400', async () => {
  const res = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: { ...AUTH_HEADERS, 'Idempotency-Key': `sale_empty_${Date.now()}` },
    body: JSON.stringify({ customerName: 'Empty', items: [] }),
  });
  await assertJson(res, 400, 'empty items should return 400');
});

test('POST /sales: invalid quantity returns 400', async () => {
  const item = await createItem({ sellingPriceCents: 5000000 });
  const res = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: { ...AUTH_HEADERS, 'Idempotency-Key': `sale_badqty_${Date.now()}` },
    body: JSON.stringify({
      customerName: 'Bad Qty',
      items: [{ id: item.id, itemId: item.id, qty: 0, basePrice: 50000, sellingPrice: 50000, discount: 0 }],
    }),
  });
  await assertJson(res, 400, 'invalid qty should return 400');
});

test('POST /sales: nonexistent item returns 400 and rolls back (no partial save)', async () => {
  const res = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: { ...AUTH_HEADERS, 'Idempotency-Key': `sale_noitem_${Date.now()}` },
    body: JSON.stringify({
      customerName: 'No Item',
      items: [{ id: 'nonexistent_id', itemId: 'nonexistent_id', qty: 1, basePrice: 50000, sellingPrice: 50000 }],
    }),
  });
  await assertJson(res, 400, 'nonexistent item should return 400');

  const { rows } = await query(`SELECT COUNT(*) AS cnt FROM sales WHERE customer_name = 'No Item'`);
  assert.strictEqual(Number(rows[0].cnt), 0, 'no partial sale should be persisted');
});

test('POST /sales: already-sold item returns 400 (stock guard)', async () => {
  const item = await createItem({ sellingPriceCents: 5000000, status: 'sold' });
  const res = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: { ...AUTH_HEADERS, 'Idempotency-Key': `sale_already_${Date.now()}` },
    body: JSON.stringify({
      customerName: 'Already Sold',
      items: [{ id: item.id, itemId: item.id, qty: 1, basePrice: 50000, sellingPrice: 50000, discount: 0 }],
    }),
  });
  await assertJson(res, 400, 'already-sold item should return 400');
});

test('POST /sales: concurrent duplicate idempotency keys produce exactly one sale', async () => {
  const item = await createItem({ sellingPriceCents: 5000000 });
  const idempotencyKey = `sale_concurrent_${Date.now()}`;
  const body = JSON.stringify({
    customerName: concurrentName,
    items: [
      { id: item.id, itemId: item.id, qty: 1, basePrice: 50000, sellingPrice: 50000, discount: 0,
        netWeight: 10, purity: '22K', metalRate: 8000 },
    ],
    paymentMethod: 'Cash',
  });

  // Fire two requests simultaneously with the same idempotency key
  const [res1, res2] = await Promise.all([
    fetch(`${baseUrl}/api/sales`, {
      method: 'POST',
      headers: { ...AUTH_HEADERS, 'Idempotency-Key': idempotencyKey },
      body,
    }),
    fetch(`${baseUrl}/api/sales`, {
      method: 'POST',
      headers: { ...AUTH_HEADERS, 'Idempotency-Key': idempotencyKey },
      body,
    }),
  ]);

  const data1 = await res1.json();
  const data2 = await res2.json();

  const statuses = [res1.status, res2.status];

  // Exactly one should be 201 (created)
  const has201 = statuses.includes(201);
  assert.ok(has201, 'one request should succeed with 201');

  // The other should be 200 (cached) or 409 (conflict)
  const hasCachedOrConflict = statuses.some(s => s === 200 || s === 409);
  assert.ok(hasCachedOrConflict, 'second request should return cached or conflict, got: ' + statuses.join(','));

  // Verify only one sale exists in the database
  const { rows } = await query(`SELECT COUNT(*) AS cnt FROM sales WHERE customer_name = $1`, [concurrentName]);
  assert.strictEqual(Number(rows[0].cnt), 1, 'exactly one sale should be persisted');
});

test('POST /sales: server-side recalculation overrides inflated client totals', async () => {
  const item = await createItem({ sellingPriceCents: 5000000, netWeight: 10, purity: '22K' });

  // Client submits a wildly inflated total — server must ignore it and recalculate
  const res = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: { ...AUTH_HEADERS, 'Idempotency-Key': `sale_inflated_${Date.now()}` },
    body: JSON.stringify({
      customerName: 'Inflated Total',
      items: [
        { id: item.id, itemId: item.id, qty: 1, basePrice: 50000, sellingPrice: 50000, discount: 0,
          netWeight: 10, purity: '22K', metalRate: 8000 },
      ],
      paymentMethod: 'Cash',
      totalCents: 999999999, // inflated — should be ignored
    }),
  });
  const data = await assertJson(res, 201, 'sale with inflated total should still succeed');
  assert.strictEqual(data.success, true);
  assert.strictEqual(data.sale.recalculated, true);
  // Total should NOT equal the inflated client value
  assert.notStrictEqual(Number(data.sale.total_cents), 999999999, 'server must ignore inflated client total');
  // Total should be a sane value (50000 NPR = 5000000 cents for one item at 50000 basePrice)
  assert.ok(Number(data.sale.total_cents) > 0 && Number(data.sale.total_cents) < 10000000, 'total should be a sane recalculated value');
});

test('POST /sales: failed sale frees idempotency key for retry', async () => {
  const idempotencyKey = `sale_retry_${Date.now()}`;

  // First attempt fails (nonexistent item)
  const res1 = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: { ...AUTH_HEADERS, 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({
      customerName: retryName,
      items: [{ id: 'nonexistent_id', itemId: 'nonexistent_id', qty: 1, basePrice: 50000, sellingPrice: 50000 }],
    }),
  });
  await assertJson(res1, 400, 'first attempt should fail with 400');

  // Verify idempotency key is rolled back with the transaction (no orphaned row).
  // Failed sales leave no partial records — key does not exist, allowing safe retry.
  const { rows: idemRows } = await query(`SELECT status FROM idempotency_keys WHERE id = $1`, [idempotencyKey]);
  assert.strictEqual(idemRows.length, 0, 'failed sale should roll back idempotency key (no orphaned row)');

  // Verify no partial sale was persisted
  const { rows: saleRows } = await query(`SELECT COUNT(*) AS cnt FROM sales WHERE customer_name = $1`, [retryName]);
  assert.strictEqual(Number(saleRows[0].cnt), 0, 'no partial sale should be persisted');

  // Retry with the same key should succeed (key was rolled back, treated as new)
  const item = await createItem({ sellingPriceCents: 5000000 });
  const res2 = await fetch(`${baseUrl}/api/sales`, {
    method: 'POST',
    headers: { ...AUTH_HEADERS, 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({
      customerName: retryName,
      items: [
        { id: item.id, itemId: item.id, qty: 1, basePrice: 50000, sellingPrice: 50000, discount: 0,
          netWeight: 10, purity: '22K', metalRate: 8000 },
      ],
      paymentMethod: 'Cash',
    }),
  });
  const data2 = await assertJson(res2, 201, 'retry with same key after failed sale should succeed');
  assert.strictEqual(data2.success, true);
});

test('teardown: disconnect DB', async () => {
  await disconnectDb();
});
