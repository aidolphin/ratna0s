import test from 'node:test';
import assert from 'node:assert/strict';

// ---- Set up browser globals BEFORE importing api.js ----
global.location = { origin: 'http://localhost:5173' };
global.window = undefined;
global.indexedDB = undefined; // force MemoryQueueStore (no real IDB in Node)

const origFetch = global.fetch;
let mockFetch = null;
global.fetch = (...args) => mockFetch(...args);

let apiModule = null;
test('setup: import api', async () => {
  apiModule = await import('../api.js');
});

// ---- fetch mock factory ----
function makeFetch(handler) {
  mockFetch = async (url, opts) => handler(url, opts);
}
function resetFetch() { mockFetch = origFetch; }

function delay(ms) { return new Promise(r => setTimeout(r, ms)); }

const BASE = 'http://localhost:5173';

// Fresh store + fresh API instance per test (isolates queue state).
function newApi(online = true) {
  apiModule.resetQueueStore();
  const RatnaOSAPI = apiModule.default;
  const api = new RatnaOSAPI();
  api.setOnline(online);
  return api;
}

async function flushAndWait(api, ms = 400) {
  await api._flushPending();
  await delay(ms);
  await api._flushPending();
}

// ---------------------------------------------------------------------------
// Test 1: Offline enqueue -> pending, not deleted, _offline true
// ---------------------------------------------------------------------------
test('offline: createItem while offline queues op with txnId + idempotencyKey, returns _offline', async () => {
  const api = newApi(false);
  let queuedEv = null;
  api.onStateChange((ev) => { if (ev.type === 'offline-queued') queuedEv = ev; });

  const res = await api.createItem({ name: 'Test Ring', code: 'R-1' });
  assert.strictEqual(res._offline, true);
  assert.ok(res.txnId, 'txnId present');
  assert.ok(res.idempotencyKey, 'idempotencyKey present');
  assert.ok(queuedEv, 'offline-queued event fired');
  assert.strictEqual(queuedEv.op.path, '/items');
  assert.strictEqual(queuedEv.op.method, 'POST');

  const status = await api.getSyncStatus();
  assert.strictEqual(status.pending, 1);
  assert.strictEqual(status.ops[0].recordType, 'item');
  assert.strictEqual(status.ops[0].status, 'pending');
});

// ---------------------------------------------------------------------------
// Test 2: Online flush marks synced, sends Idempotency-Key
// ---------------------------------------------------------------------------
test('online: flush sends op with Idempotency-Key, marks synced after 2xx', async () => {
  const api = newApi(true);
  let sentKeys = [];
  makeFetch(async (url, opts) => {
    sentKeys.push(opts.headers && opts.headers['Idempotency-Key']);
    assert.ok(opts.body, 'body sent');
    return new Response(JSON.stringify({ success: true }), { status: 200 });
  });

  await api.createItem({ name: 'Test Ring', code: 'R-2' });
  await flushAndWait(api);

  const status = await api.getSyncStatus();
  assert.strictEqual(status.synced, 1);
  assert.strictEqual(status.pending, 0);
  assert.strictEqual(status.failed, 0);
  assert.strictEqual(sentKeys.length, 1, 'Idempotency-Key sent');
  assert.ok(sentKeys[0].startsWith('idem_'), 'idempotency key format');
  resetFetch();
});

// ---------------------------------------------------------------------------
// Test 3: Network failure during flush keeps op pending (never deleted before confirmation)
// ---------------------------------------------------------------------------
test('network-failure: keeps op pending and does not delete', async () => {
  const api = newApi(true);
  let attempts = 0;
  makeFetch(async () => {
    attempts++;
    throw new TypeError('Failed to fetch'); // network failure
  });

  await api.createSale({ customerName: 'Walk-in', items: [], total: 1000 });

  // Poll flush until we observe at least 2 attempts (retries happening) or op gives up.
  let status;
  for (let i = 0; i < 12; i++) {
    await api._flushPending();
    await delay(120);
    status = await api.getSyncStatus();
    if ((status.ops[0] && status.ops[0].attempts >= 2) || status.ops[0]?.status === 'failed') break;
  }

  assert.strictEqual(status.pending, 1, 'op still pending after network failure');
  assert.strictEqual(status.synced, 0);
  assert.strictEqual(status.failed, 0);
  assert.ok(attempts >= 2, 'retry attempted');
  resetFetch();
});

// ---------------------------------------------------------------------------
// Test 4: Server rejection (500) marks failed, keeps op for user resolution
// ---------------------------------------------------------------------------
test('server-rejection-500: keeps op pending for retry, never silently dropped', async () => {
  const api = newApi(true);
  makeFetch(async () => new Response(JSON.stringify({ error: 'boom' }), { status: 500 }));

  await api.createItem({ name: 'X', code: 'Y' });
  await flushAndWait(api);

  const status = await api.getSyncStatus();
  assert.strictEqual(status.pending, 1, 'op kept pending for retry (5xx is retryable)');
  assert.strictEqual(status.synced, 0, 'never reported successful on server rejection');
  assert.strictEqual(status.failed, 0, 'not yet failed; still within retry budget');
  assert.strictEqual(status.ops.length, 1, 'op still present in queue (not deleted)');
  assert.ok(status.ops[0].lastError);
  resetFetch();
});

// ---------------------------------------------------------------------------
// Test 5: Conflict detection: 409 marks op conflict (not silent overwrite)
// ---------------------------------------------------------------------------
test('conflict-409: marks op as conflict for user resolution', async () => {
  const api = newApi(false);
  makeFetch(async () => new Response(JSON.stringify({ error: 'conflict', code: 'RECORD_CHANGED' }), { status: 409 }));

  await api.updateItem('item-1', { name: 'New Name' }); // queued offline
  api.setOnline(true);
  await flushAndWait(api);

  const status = await api.getSyncStatus();
  assert.strictEqual(status.conflict, 1, 'op marked conflict');
  assert.strictEqual(status.ops[0].status, 'conflict');
  assert.strictEqual(status.pending, 0);
  resetFetch();
});

// ---------------------------------------------------------------------------
// Test 6: Conflict resolution: overwrite re-queues with fresh idempotency key
// ---------------------------------------------------------------------------
test('conflict-resolution-overwrite: re-queues with fresh idempotencyKey', async () => {
  const api = newApi(false);
  let callCount = 0, successKey = null;
  makeFetch(async (url, opts) => {
    callCount++;
    if (callCount === 1) {
      // First attempt -> 409 conflict
      return new Response(JSON.stringify({ error: 'conflict' }), { status: 409 });
    }
    // Overwrite retry -> 200
    successKey = opts.headers && opts.headers['Idempotency-Key'];
    return new Response(JSON.stringify({ success: true }), { status: 200 });
  });

  await api.updateItem('item-2', { name: 'V1' }); // queued offline
  api.setOnline(true);
  await flushAndWait(api);

  const status = await api.getSyncStatus();
  const opId = status.ops[0].id;
  const conflictKey = status.ops[0].idempotencyKey;
  assert.strictEqual(status.ops[0].status, 'conflict');
  assert.strictEqual(callCount, 1, 'first attempt hit conflict');

  const resolved = await api.resolveConflict(opId, 'overwrite');
  assert.strictEqual(resolved, true);
  const status2 = await api.getSyncStatus();
  assert.strictEqual(status2.ops[0].status, 'pending', 'back to pending after overwrite');
  assert.notStrictEqual(status2.ops[0].idempotencyKey, conflictKey, 'fresh idempotency key on overwrite');

  await flushAndWait(api);
  const status3 = await api.getSyncStatus();
  assert.strictEqual(status3.synced, 1);
  assert.strictEqual(callCount, 2, 'overwrite retried');
  assert.ok(successKey);
  resetFetch();
});

// ---------------------------------------------------------------------------
// Test 7: Conflict resolution: abandon removes op
// ---------------------------------------------------------------------------
test('conflict-resolution-abandon: removes op from queue', async () => {
  const api = newApi(false);
  makeFetch(async () => new Response(JSON.stringify({ error: 'conflict' }), { status: 409 }));
  await api.updateItem('item-3', { name: 'V1' }); // queued offline
  api.setOnline(true);
  await flushAndWait(api);

  const status = await api.getSyncStatus();
  const opId = status.ops[0].id;
  await api.resolveConflict(opId, 'abandon');
  const status2 = await api.getSyncStatus();
  assert.strictEqual(status2.conflict, 0);
  assert.strictEqual(status2.ops.length, 0, 'op removed on abandon');
  resetFetch();
});

// ---------------------------------------------------------------------------
// Test 8: Two devices editing the same item -> conflict on second flush
// ---------------------------------------------------------------------------
test('two-devices-same-item: second update conflicts, not silently overwritten', async () => {
  const api = newApi(false);
  let callCount = 0;
  makeFetch(async (url, opts) => {
    const body = JSON.parse(opts.body);
    callCount++;
    if (body.name === 'Device A') {
      return new Response(JSON.stringify({ success: true, item: { id: 'item-shared', updatedAt: 'v2' } }), { status: 200 });
    }
    // Device B's update conflicts because record moved underneath
    return new Response(JSON.stringify({ error: 'conflict', code: 'RECORD_CHANGED', serverVersion: 'v2' }), { status: 409 });
  });

  // Device A queues offline, then comes online -> syncs first
  await api.updateItem('item-shared', { name: 'Device A', _baseVersion: 'v1' });
  api.setOnline(true);
  await flushAndWait(api);

  // Device B queues stale copy offline, then comes online -> conflict
  api.setOnline(false);
  await api.updateItem('item-shared', { name: 'Device B', _baseVersion: 'v1' });
  api.setOnline(true);
  await flushAndWait(api);

  const status = await api.getSyncStatus();
  const synced = status.ops.filter(o => o.status === 'synced');
  const conflicts = status.ops.filter(o => o.status === 'conflict');
  assert.strictEqual(synced.length, 1, 'device A update synced');
  assert.strictEqual(conflicts.length, 1, 'device B update conflicts (not silently overwritten)');
  assert.ok(conflicts[0].recordId === 'item-shared');
  assert.strictEqual(callCount, 2, 'both devices attempted');
  resetFetch();
});

// ---------------------------------------------------------------------------
// Test 9: Internet disconnection during a sale -> queued, synced on reconnect
// ---------------------------------------------------------------------------
test('disconnection-during-sale: sale queued offline, synced when back online', async () => {
  const api = newApi(false);
  const sale = { customerName: 'Walk-in', items: [{ id: 'i1', qty: 1, basePrice: 1000, sellingPrice: 1000 }], total: 1000 };

  const res = await api.createSale(sale);
  assert.strictEqual(res._offline, true);
  let status = await api.getSyncStatus();
  assert.strictEqual(status.pending, 1);

  // Reconnect: server accepts
  api.setOnline(true);
  let saleCustomer = null;
  makeFetch(async (url, opts) => {
    const body = JSON.parse(opts.body);
    saleCustomer = body.customerName;
    return new Response(JSON.stringify({ success: true, sale: { id: 'sale-1', customerName: body.customerName, total_cents: 100000 } }), { status: 201 });
  });
  await flushAndWait(api);

  status = await api.getSyncStatus();
  assert.strictEqual(status.synced, 1, 'sale synced after reconnect');
  assert.strictEqual(status.pending, 0);
  assert.strictEqual(saleCustomer, 'Walk-in');
  resetFetch();
});

// ---------------------------------------------------------------------------
// Test 10: Non-retryable 4xx (400) marks failed, not retried endlessly
// ---------------------------------------------------------------------------
test('non-retryable-400: marks failed immediately without endless retry', async () => {
  const api = newApi(false);
  let attempts = 0;
  makeFetch(async () => { attempts++; return new Response(JSON.stringify({ error: 'bad request' }), { status: 400 }); });

  // Queue while offline
  await api.createItem({ name: 'Bad' });
  // Reconnect and flush: server rejects with 400 -> failed, not retried
  api.setOnline(true);
  await flushAndWait(api);
  await flushAndWait(api);

  const status = await api.getSyncStatus();
  assert.strictEqual(status.failed, 1);
  assert.strictEqual(status.pending, 0);
  assert.strictEqual(attempts, 1, 'not retried for 4xx');
  assert.strictEqual(status.ops.length, 1, 'op kept for user resolution');
  resetFetch();
});

// ---------------------------------------------------------------------------
// Test 11: pendingCount reflects pending ops
// ---------------------------------------------------------------------------
test('pendingCount: returns number of pending ops', async () => {
  const api = newApi(false);
  await api.createItem({ name: 'A', code: 'A' });
  await api.createItem({ name: 'B', code: 'B' });
  assert.strictEqual(await api.pendingCount(), 2);
  const status = await api.getSyncStatus();
  assert.strictEqual(status.pending, 2);
});

// ---------------------------------------------------------------------------
// Teardown
// ---------------------------------------------------------------------------
test('teardown: restore fetch', () => {
  resetFetch();
});
