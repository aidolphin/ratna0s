const DEFAULT_BASE = location.origin;
const IDB_NAME = 'ratnaos-offline';
const IDB_STORE = 'offline-queue';
const IDB_VERSION = 2;

const MAX_ATTEMPTS = 5;
const BACKOFF_BASE_MS = 150;

// ---------------------------------------------------------------------------
// Queue store interface (IndexedDB by default; injectable for testing)
// ---------------------------------------------------------------------------

/** Shape of a queued operation:
 * {
 *   id, txnId, idempotencyKey, path, method, body, headers, auth,
 *   status: 'pending'|'synced'|'failed'|'conflict',
 *   attempts, maxAttempts, lastError, baseVersion, recordId, recordType,
 *   createdAt, updatedAt, syncedAt, failedAt
 * }
 */

function createMemoryQueueStore() {
  const ops = new Map();
  let seq = 0;
  return {
    async push(op) {
      const id = ++seq;
      const record = { id, ...op, status: 'pending', attempts: 0, maxAttempts: MAX_ATTEMPTS,
        createdAt: Date.now(), updatedAt: Date.now() };
      ops.set(id, record);
      return { ...record };
    },
    async getAll() { return [...ops.values()]; },
    async getPending() {
      return [...ops.values()].filter(o => o.status === 'pending');
    },
    async update(id, patch) {
      const cur = ops.get(id);
      if (!cur) return null;
      const next = { ...cur, ...patch, updatedAt: Date.now() };
      ops.set(id, next);
      return { ...next };
    },
    async del(id) { ops.delete(id); return true; },
    async countByStatus(status) {
      return [...ops.values()].filter(o => o.status === status).length;
    },
    async clear() { ops.clear(); seq = 0; },
  };
}

let queueStore = null;
let idbDb = null;

function idbOpen() {
  return new Promise((resolve, reject) => {
    if (idbDb) return resolve(idbDb);
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        const store = db.createObjectStore(IDB_STORE, { keyPath: 'id', autoIncrement: true });
        store.createIndex('status', 'status', { unique: false });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    req.onsuccess = () => { idbDb = req.result; resolve(idbDb); };
    req.onerror = () => reject(req.error);
  });
}

function idbTx(mode) {
  return idbOpen().then(db => db.transaction(IDB_STORE, mode));
}

function createIdbQueueStore() {
  return {
    async push(op) {
      const tx = await idbTx('readwrite');
      const store = tx.objectStore(IDB_STORE);
      const record = { ...op, status: 'pending', attempts: 0, maxAttempts: MAX_ATTEMPTS,
        createdAt: Date.now(), updatedAt: Date.now() };
      return new Promise((resolve, reject) => {
        const req = store.add(record);
        req.onsuccess = () => resolve({ ...record, id: req.result });
        req.onerror = () => reject(req.error);
      });
    },
    async getAll() {
      const tx = await idbTx('readonly');
      const store = tx.objectStore(IDB_STORE);
      return new Promise((resolve, reject) => {
        const req = store.getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    },
    async getPending() {
      const tx = await idbTx('readonly');
      const store = tx.objectStore(IDB_STORE);
      const index = store.index('status');
      return new Promise((resolve, reject) => {
        const req = index.getAll(IDBKeyRange.only('pending'));
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    },
    async update(id, patch) {
      const tx = await idbTx('readwrite');
      const store = tx.objectStore(IDB_STORE);
      const cur = await new Promise((resolve, reject) => {
        const req = store.get(id);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      if (!cur) return null;
      const next = { ...cur, ...patch, updatedAt: Date.now() };
      return new Promise((resolve, reject) => {
        const req = store.put(next);
        req.onsuccess = () => resolve({ ...next });
        req.onerror = () => reject(req.error);
      });
    },
    async del(id) {
      const tx = await idbTx('readwrite');
      const store = tx.objectStore(IDB_STORE);
      return new Promise((resolve, reject) => {
        const req = store.delete(id);
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
      });
    },
    async countByStatus(status) {
      const tx = await idbTx('readonly');
      const store = tx.objectStore(IDB_STORE);
      const index = store.index('status');
      return new Promise((resolve, reject) => {
        const req = index.count(IDBKeyRange.only(status));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    },
    async clear() {
      const tx = await idbTx('readwrite');
      const store = tx.objectStore(IDB_STORE);
      return new Promise((resolve, reject) => {
        const req = store.clear();
        req.onsuccess = () => resolve(true);
        req.onerror = () => reject(req.error);
      });
    },
  };
}

function resolveQueueStore() {
  if (queueStore) return queueStore;
  if (typeof window !== 'undefined' && window.indexedDB) {
    queueStore = createIdbQueueStore();
  } else {
    queueStore = createMemoryQueueStore();
  }
  return queueStore;
}

/** Inject a queue store (used by tests). Returns the previous store. */
export function setQueueStore(store) {
  const prev = queueStore;
  queueStore = store;
  idbDb = null;
  return prev;
}

/** Reset the queue store for a fresh environment. */
export async function resetQueueStore() {
  const store = resolveQueueStore();
  await store.clear();
}

// ---------------------------------------------------------------------------
// Backoff & retry helpers
// ---------------------------------------------------------------------------

function backoffMs(attempts) {
  // Exponential backoff with jitter: base * 2^attempts, capped, plus jitter.
  const exp = Math.min(BACKOFF_BASE_MS * Math.pow(2, attempts), 30000);
  return exp + Math.floor(Math.random() * 1000);
}

function isRetryableError(err) {
  // Network failure (TypeError) and 5xx are retryable. 4xx (except 409 conflict)
  // are NOT retried blindly; 409 is a conflict handled separately.
  if (err instanceof TypeError) return true;
  if (err && err.status) {
    if (err.status === 409) return false; // conflict -> user resolution
    if (err.status >= 500) return true;
    return false; // 4xx -> not retried automatically
  }
  return false;
}

// ---------------------------------------------------------------------------
// API client
// ---------------------------------------------------------------------------

class RatnaOSAPI {
  constructor({ baseURL = DEFAULT_BASE, shopId = null, token = null } = {}) {
    this.baseURL = baseURL;
    this.shopId = shopId;
    this._token = token;
    this._refreshing = null;
    this._listeners = [];
    this.online = true;
    this.loading = new Set();
    this._syncing = false;
    this.sync = {
      pending: 0, synced: 0, failed: 0, conflict: 0,
      ops: [], lastSync: null,
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => { this.online = true; this._flushPending(); });
      window.addEventListener('offline', () => { this.online = false; });
    }
  }

  setToken(token) { this._token = token; }
  setShopId(shopId) { this.shopId = shopId; }
  setOnline(flag) { this.online = flag; }
  onStateChange(cb) { this._listeners.push(cb); }

  _emitSync() {
    this.sync.pending = this.sync.ops.filter(o => o.status === 'pending').length;
    this.sync.synced = this.sync.ops.filter(o => o.status === 'synced').length;
    this.sync.failed = this.sync.ops.filter(o => o.status === 'failed').length;
    this.sync.conflict = this.sync.ops.filter(o => o.status === 'conflict').length;
    this._listeners.forEach((cb) => cb && cb({ type: 'sync-status', sync: { ...this.sync } }));
  }

  async _refreshSyncState() {
    try {
      const store = resolveQueueStore();
      const ops = await store.getAll();
      this.sync.ops = ops.sort((a, b) => b.createdAt - a.createdAt);
      this.sync.lastSync = this.sync.ops.filter(o => o.status === 'synced')
        .map(o => o.syncedAt).filter(Boolean).sort((a, b) => b - a)[0] || null;
      this._emitSync();
    } catch (_) {}
  }

  _headers(extra = {}) {
    const h = { 'Content-Type': 'application/json' };
    if (this.shopId) h['X-Shop-Id'] = String(this.shopId);
    if (this._token) h.Authorization = `Bearer ${this._token}`;
    return { ...h, ...extra };
  }

  async _request(path, { method = 'GET', body, headers = {}, auth = true } = {}) {
    const url = `${this.baseURL}/api${path}`;
    const opts = { method, headers: this._headers(auth ? headers : {}) };
    if (body && method !== 'GET') opts.body = JSON.stringify(body);

    this.loading.add(url);
    try {
      const res = await fetch(url, opts);
      if (res.status === 401 && auth && this._token) {
        const refreshed = await this._refreshToken();
        if (refreshed) {
          return this._request(path, { method, body, headers, auth: false });
        }
        this._token = null;
        this.online = true;
        this._listeners.forEach((cb) => cb({ type: 'unauthenticated' }));
        throw new Error('unauthenticated');
      }
      this.online = true;
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        err.status = res.status;
        try { err.data = await res.json(); } catch (_) { err.data = await res.text(); }
        throw err;
      }
      if (res.status === 204) return { success: true };
      return res.json();
    } catch (err) {
      throw err;
    } finally {
      this.loading.delete(url);
    }
  }

  async _refreshToken() {
    if (this._refreshing) return this._refreshing;
    this._refreshing = (async () => {
      try {
        const res = await fetch(`${this.baseURL}/api/auth/token/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        });
        if (!res.ok) return false;
        const data = await res.json();
        if (data.accessToken) {
          this._token = data.accessToken;
          return true;
        }
        return false;
      } catch (err) {
        return false;
      } finally {
        this._refreshing = null;
      }
    })();
    return this._refreshing;
  }

  // ---- Offline queue ----

  async _enqueue({ path, method, body, headers, auth = true, recordId, recordType, baseVersion }) {
    const store = resolveQueueStore();
    const txnId = `txn_${crypto.randomUUID()}`;
    const idempotencyKey = `idem_${crypto.randomUUID()}`;
    const op = await store.push({
      path, method, body, headers: headers || {}, auth,
      recordId, recordType, baseVersion,
      txnId, idempotencyKey,
    });
    this.sync.ops.unshift({ ...op, status: 'pending' });
    this._emitSync();
    this._listeners.forEach((cb) => cb && cb({ type: 'offline-queued', op: { ...op, status: 'pending' } }));
    // If we are online, attempt flush immediately so the op doesn't sit idle.
    if (this.online) this._flushPending();
    return { success: true, _offline: true, _pending: true, txnId, idempotencyKey, opId: op.id };
  }

  async _flushPending() {
    if (this._syncing || !this.online) return;
    this._syncing = true;
    try {
      let processed = false;
      do {
        processed = false;
        const store = resolveQueueStore();
        const pending = await store.getPending();
        if (!pending.length) break;
        for (const op of pending) {
          // Backoff check: first attempt is immediate; retries wait after backoff.
          const waitUntil = op.attempts === 0 ? op.updatedAt : op.updatedAt + backoffMs(op.attempts);
          if (Date.now() < waitUntil) continue;

          processed = true;
          try {
            const reqHeaders = { ...op.headers, 'Idempotency-Key': op.idempotencyKey };
            await this._request(op.path, {
              method: op.method, body: op.body, headers: reqHeaders, auth: op.auth,
            });
            // Server confirmed (2xx). Mark synced; keep record for status display.
            await store.update(op.id, { status: 'synced', syncedAt: Date.now() });
            const updated = await store.update(op.id, {});
            Object.assign(op, { status: 'synced', syncedAt: Date.now() });
          } catch (err) {
            const attempts = op.attempts + 1;
            const patch = { attempts, lastError: err && err.message ? String(err.message) : String(err), updatedAt: Date.now() };
            if (err && err.status === 409) {
              // Conflict: server rejected because the record changed underneath.
              await store.update(op.id, { ...patch, status: 'conflict' });
              Object.assign(op, { ...patch, status: 'conflict' });
            } else if (isRetryableError(err) && attempts < op.maxAttempts) {
              // Retryable: keep pending, will retry after backoff.
              await store.update(op.id, { ...patch, status: 'pending' });
              Object.assign(op, { ...patch, status: 'pending' });
            } else {
              // Non-retryable or max attempts exceeded: mark failed, keep for user resolution.
              await store.update(op.id, { ...patch, status: 'failed' });
              Object.assign(op, { ...patch, status: 'failed' });
            }
          }
        }
        this._refreshSyncState();
      } while (processed);
    } finally {
      this._syncing = false;
    }
  }

  async pendingCount() {
    try {
      const store = resolveQueueStore();
      return await store.countByStatus('pending');
    } catch (_) { return 0; }
  }

  /** Resolve a conflicted op: 'overwrite' re-sends with a fresh idempotency key,
   *  'abandon' removes it, 'keepServer' marks it failed-without-retry. */
  async resolveConflict(opId, resolution) {
    const store = resolveQueueStore();
    const op = this.sync.ops.find(o => o.id === opId);
    if (!op || op.status !== 'conflict') return false;
    if (resolution === 'abandon') {
      await store.del(opId);
      this.sync.ops = this.sync.ops.filter(o => o.id !== opId);
      this._emitSync();
      return true;
    }
    if (resolution === 'overwrite') {
      // Re-queue with a fresh idempotency key so the server treats it as new.
      await store.update(opId, {
        status: 'pending', attempts: 0, lastError: null,
        idempotencyKey: `idem_${crypto.randomUUID()}`,
        updatedAt: Date.now(),
      });
      Object.assign(op, { status: 'pending', attempts: 0, lastError: null,
        idempotencyKey: `idem_${crypto.randomUUID()}`, updatedAt: Date.now() });
      this._emitSync();
      if (this.online) this._flushPending();
      return true;
    }
    if (resolution === 'keepServer') {
      await store.update(opId, { status: 'failed', lastError: 'Resolved: keep server version', updatedAt: Date.now() });
      Object.assign(op, { status: 'failed', lastError: 'Resolved: keep server version', updatedAt: Date.now() });
      this._emitSync();
      return true;
    }
    return false;
  }

  async getSyncStatus() {
    await this._refreshSyncState();
    return { ...this.sync };
  }

  // ---------- Auth ----------
  async login({ username, password, shopId }) {
    const res = await this._request('/auth/login', { method: 'POST', body: { username, password, shopId } });
    if (res.success) {
      this._token = res.accessToken;
      this.shopId = res.shopId;
      this._listeners.forEach((cb) => cb({ type: 'authenticated', user: res.user, shopId: res.shopId, token: res.accessToken }));
    }
    return res;
  }

  async register({ username, password, role, name, email, shopId }) {
    return this._request('/auth/register', { method: 'POST', body: { username, password, role, name, email, shopId } });
  }

  async logout() {
    try { await this._request('/auth/logout', { method: 'POST' }); } catch (_) {}
    this._token = null;
    this._listeners.forEach((cb) => cb({ type: 'unauthenticated' }));
  }

  async me() {
    return this._request('/auth/authenticate-token', { method: 'POST' });
  }

  // ---------- Items ----------
  async getItems({ q, category, status, metalType, limit, offset } = {}) {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (category) params.set('category', category);
    if (status) params.set('status', status);
    if (metalType) params.set('metalType', metalType);
    if (limit) params.set('limit', limit);
    if (offset) params.set('offset', offset);
    const path = `/items?${params.toString()}`;
    const res = await this._request(path);
    return res;
  }

  async createItem(item) {
    return this._enqueue({ path: '/items', method: 'POST', body: item, recordType: 'item' });
  }

  async updateItem(id, item) {
    return this._enqueue({ path: `/items/${id}`, method: 'PUT', body: item, recordId: id, recordType: 'item', baseVersion: item._baseVersion });
  }

  async deleteItem(id) {
    return this._enqueue({ path: `/items/${id}`, method: 'DELETE', recordId: id, recordType: 'item' });
  }

  // ---------- Sales ----------
  async getSales({ customerName, startDate, endDate, limit, offset } = {}) {
    const params = new URLSearchParams();
    if (customerName) params.set('customerName', customerName);
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    if (limit) params.set('limit', limit);
    if (offset) params.set('offset', offset);
    const res = await this._request(`/sales?${params.toString()}`);
    return res;
  }

  async createSale(sale) {
    return this._enqueue({ path: '/sales', method: 'POST', body: sale, recordType: 'sale' });
  }

  // ---------- Purchases / Stock Receiving ----------
  async getPurchases({ status, startDate, endDate, limit, offset } = {}) {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    if (limit) params.set('limit', limit);
    if (offset) params.set('offset', offset);
    const res = await this._request(`/purchases?${params.toString()}`);
    return res;
  }

  async createPurchase(purchase) {
    return this._enqueue({ path: '/purchases', method: 'POST', body: purchase, recordType: 'purchase' });
  }

  async receivePurchase(purchaseId) {
    return this._enqueue({ path: `/purchases/${purchaseId}/receive`, method: 'POST', recordId: purchaseId, recordType: 'purchase_receive' });
  }

  // ---------- Sales Return / Refund / Cancellation ----------
  async getSaleReturns({ status, startDate, endDate, limit, offset } = {}) {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    if (limit) params.set('limit', limit);
    if (offset) params.set('offset', offset);
    const res = await this._request(`/sales/returns?${params.toString()}`);
    return res;
  }

  async createSaleReturn(saleId, returnData) {
    return this._enqueue({
      path: `/sales/${saleId}/return`,
      method: 'POST',
      body: returnData,
      recordId: saleId,
      recordType: 'sale_return',
    });
  }

  async cancelSale(saleId, cancelData) {
    return this._enqueue({
      path: `/sales/${saleId}/cancel`,
      method: 'POST',
      body: cancelData,
      recordId: saleId,
      recordType: 'sale_cancellation',
    });
  }

  // ---------- Exchanges ----------
  async getExchanges({ customerName, startDate, endDate, limit, offset } = {}) {
    const params = new URLSearchParams();
    if (customerName) params.set('customerName', customerName);
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    if (limit) params.set('limit', limit);
    if (offset) params.set('offset', offset);
    const res = await this._request(`/exchanges?${params.toString()}`);
    return res;
  }

  async createExchange(exchange) {
    return this._enqueue({ path: '/exchanges', method: 'POST', body: exchange, recordType: 'exchange' });
  }

  // ---------- Karigars ----------
  async getKarigars() {
    const res = await this._request('/karigars');
    return res;
  }

  async createKarigar(karigar) {
    return this._enqueue({ path: '/karigars', method: 'POST', body: karigar, recordType: 'karigar' });
  }

  async updateKarigar(id, karigar) {
    return this._enqueue({ path: `/karigars/${id}`, method: 'PUT', body: karigar, recordId: id, recordType: 'karigar', baseVersion: karigar._baseVersion });
  }

  async updateKarigarStats(id, stats) {
    return this._enqueue({ path: `/karigars/${id}/stats`, method: 'PUT', body: stats, recordId: id, recordType: 'karigar_stats' });
  }

  // ---------- Jobs ----------
  async getJobs({ status, assignedKarigarId, priority, limit, offset } = {}) {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (assignedKarigarId) params.set('assignedKarigarId', assignedKarigarId);
    if (priority) params.set('priority', priority);
    if (limit) params.set('limit', limit);
    if (offset) params.set('offset', offset);
    const res = await this._request(`/jobs?${params.toString()}`);
    return res;
  }

  async createJob(job) {
    return this._enqueue({ path: '/jobs', method: 'POST', body: job, recordType: 'job' });
  }

  async updateJob(id, job) {
    return this._enqueue({ path: `/jobs/${id}`, method: 'PUT', body: job, recordId: id, recordType: 'job', baseVersion: job._baseVersion });
  }

  async addJobMetalIssue(jobId, issue) {
    return this._enqueue({ path: `/jobs/${jobId}/metal-issues`, method: 'POST', body: issue, recordId: jobId, recordType: 'job_metal_issue' });
  }

  async getJobMetalIssues(jobId) {
    return this._request(`/jobs/${jobId}/metal-issues`);
  }

  async addJobMaterialReturn(jobId, ret) {
    return this._enqueue({ path: `/jobs/${jobId}/material-returns`, method: 'POST', body: ret, recordId: jobId, recordType: 'job_material_return' });
  }

  // ---------- Materials ----------
  async getMaterials({ type } = {}) {
    const params = new URLSearchParams();
    if (type) params.set('type', type);
    const res = await this._request(`/materials?${params.toString()}`);
    return res;
  }

  async createMaterial(material) {
    return this._enqueue({ path: '/materials', method: 'POST', body: material, recordType: 'material' });
  }

  // ---------- Expenses ----------
  async getExpenses({ category, status, startDate, endDate, limit, offset } = {}) {
    const params = new URLSearchParams();
    if (category) params.set('category', category);
    if (status) params.set('status', status);
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    if (limit) params.set('limit', limit);
    if (offset) params.set('offset', offset);
    const res = await this._request(`/expenses?${params.toString()}`);
    return res;
  }

  async createExpense(expense) {
    return this._enqueue({ path: '/expenses', method: 'POST', body: expense, recordType: 'expense' });
  }

  async updateExpense(id, expense) {
    return this._enqueue({ path: `/expenses/${id}`, method: 'PUT', body: expense, recordId: id, recordType: 'expense', baseVersion: expense._baseVersion });
  }

  async deleteExpense(id) {
    return this._enqueue({ path: `/expenses/${id}`, method: 'DELETE', recordId: id, recordType: 'expense' });
  }

  async getSettings() {
    if (!this.online) return { success: true, _offline: true, shop: null, settings: {} };
    return this._request('/settings');
  }

  async updateSettings(settings) {
    return this._enqueue({ path: '/settings', method: 'PUT', body: settings, recordType: 'settings' });
  }

  // ---------- Metal transactions ----------
  async getMetalTransactions({ type, metal, startDate, endDate, limit, offset } = {}) {
    const params = new URLSearchParams();
    if (type) params.set('type', type);
    if (metal) params.set('metal', metal);
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    if (limit) params.set('limit', limit);
    if (offset) params.set('offset', offset);
    const res = await this._request(`/metal-transactions?${params.toString()}`);
    return res;
  }

  async createMetalTransaction(txn) {
    return this._enqueue({ path: '/metal-transactions', method: 'POST', body: txn, recordType: 'metal_transaction' });
  }

  async updateMetalTransaction(id, txn) {
    return this._enqueue({ path: `/metal-transactions/${id}`, method: 'PUT', body: txn, recordId: id, recordType: 'metal_transaction', baseVersion: txn._baseVersion });
  }

  async deleteMetalTransaction(id) {
    return this._enqueue({ path: `/metal-transactions/${id}`, method: 'DELETE', recordId: id, recordType: 'metal_transaction' });
  }

  // ---------- Accounting ----------
  async getAccounts({ type } = {}) {
    const params = new URLSearchParams();
    if (type) params.set('type', type);
    const res = await this._request(`/accounts?${params.toString()}`);
    return res;
  }

  async createAccount(account) {
    return this._enqueue({ path: '/accounts', method: 'POST', body: account, recordType: 'account' });
  }

  async createJournalEntry(entry) {
    return this._enqueue({ path: '/journal-entries', method: 'POST', body: entry, recordType: 'journal_entry' });
  }

  async getJournalEntries({ startDate, endDate, limit, offset } = {}) {
    const params = new URLSearchParams();
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    if (limit) params.set('limit', limit);
    if (offset) params.set('offset', offset);
    const res = await this._request(`/journal-entries?${params.toString()}`);
    return res;
  }

  async getSummary({ startDate, endDate } = {}) {
    const params = new URLSearchParams();
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    const res = await this._request(`/reports/summary?${params.toString()}`);
    return res;
  }

  // ---------- Audit ----------
  async getAudit({ limit, offset, event } = {}) {
    const params = new URLSearchParams();
    if (limit) params.set('limit', limit);
    if (offset) params.set('offset', offset);
    if (event) params.set('event', event);
    const res = await this._request(`/audit?${params.toString()}`);
    return res;
  }

  // ---------- Shops ----------
  async getShops() {
    return this._request('/shops', { method: 'GET' });
  }

  // ---------- User Management ----------
  async getUsers(shopId) {
    return this._request(`/shops/${shopId}/users`, { method: 'GET' });
  }

  async createUser(shopId, userData) {
    return this._request(`/shops/${shopId}/users`, { method: 'POST', body: userData });
  }

  async updateUser(shopId, userId, updates) {
    return this._request(`/shops/${shopId}/users/${userId}`, { method: 'PUT', body: updates });
  }

  async deactivateUser(shopId, userId) {
    return this._request(`/shops/${shopId}/users/${userId}`, { method: 'DELETE' });
  }

  // ---------- Platform (Super Admin) ----------
  async getPlatformShops() {
    return this._request('/platform/shops', { method: 'GET' });
  }

  async getPlatformShop(id) {
    return this._request(`/platform/shops/${id}`, { method: 'GET' });
  }

  async createPlatformShop(shopData) {
    return this._request('/platform/shops', { method: 'POST', body: shopData });
  }

  async updatePlatformShop(id, shopData) {
    return this._request(`/platform/shops/${id}`, { method: 'PUT', body: shopData });
  }

  async deletePlatformShop(id) {
    return this._request(`/platform/shops/${id}`, { method: 'DELETE' });
  }

  async getPlatformUsers({ shopId, role, active, limit, offset } = {}) {
    const params = new URLSearchParams();
    if (shopId) params.set('shopId', shopId);
    if (role) params.set('role', role);
    if (active !== undefined) params.set('active', active);
    if (limit) params.set('limit', limit);
    if (offset) params.set('offset', offset);
    return this._request(`/platform/users?${params.toString()}`, { method: 'GET' });
  }

  async updatePlatformUser(id, updates) {
    return this._request(`/platform/users/${id}`, { method: 'PUT', body: updates });
  }

  async deactivatePlatformUser(id) {
    return this._request(`/platform/users/${id}`, { method: 'DELETE' });
  }

  async getPlatformSubscriptions() {
    return this._request('/platform/subscriptions', { method: 'GET' });
  }

  async getPlatformStats() {
    return this._request('/platform/stats', { method: 'GET' });
  }

  // ---------- Subscription Management ----------
  async getSubscriptionPlans() {
    return this._request('/subscription/plans', { method: 'GET' });
  }

  async getSubscriptionPlan(slug) {
    return this._request(`/subscription/plans/${slug}`, { method: 'GET' });
  }

  async getMySubscription() {
    return this._request('/subscription/subscription', { method: 'GET' });
  }

  async createSubscription(planSlug, { interval = 'month', paymentMethod = 'manual', trialDays = 0 } = {}) {
    return this._request('/subscription/subscription', {
      method: 'POST',
      body: { planSlug, interval, paymentMethod, trialDays },
    });
  }

  async renewSubscription({ planSlug, interval = 'month', paymentMethod = 'manual' } = {}) {
    return this._request('/subscription/subscription/renew', {
      method: 'POST',
      body: { planSlug, interval, paymentMethod },
    });
  }

  async cancelSubscription({ atPeriodEnd = true } = {}) {
    return this._request('/subscription/subscription/cancel', {
      method: 'POST',
      body: { atPeriodEnd },
    });
  }

  async getPaymentHistory({ limit = 50, offset = 0 } = {}) {
    const params = new URLSearchParams();
    if (limit) params.set('limit', limit);
    if (offset) params.set('offset', offset);
    return this._request(`/subscription/payments?${params.toString()}`, { method: 'GET' });
  }

  async recordPayment({ subscriptionId, amount, currency = 'NPR', description, paymentMethod = 'manual', receiptUrl }) {
    return this._request('/subscription/payments', {
      method: 'POST',
      body: { subscriptionId, amount, currency, description, paymentMethod, receiptUrl },
    });
  }

  async checkFeatureAccess(feature) {
    return this._request(`/subscription/check/${feature}`, { method: 'GET' });
  }

  async getUsageStats() {
    return this._request('/subscription/usage', { method: 'GET' });
  }

  // ---------- Customers ----------
  async getCustomers({ status, limit, offset } = {}) {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (limit) params.set('limit', limit);
    if (offset) params.set('offset', offset);
    const res = await this._request(`/customers?${params.toString()}`);
    return res;
  }

  async createCustomer(customer) {
    return this._enqueue({ path: '/customers', method: 'POST', body: customer, recordType: 'customer' });
  }

  async updateCustomer(id, customer) {
    return this._enqueue({ path: `/customers/${id}`, method: 'PUT', body: customer, recordId: id, recordType: 'customer', baseVersion: customer._baseVersion });
  }

  async deleteCustomer(id) {
    return this._enqueue({ path: `/customers/${id}`, method: 'DELETE', recordId: id, recordType: 'customer' });
  }

  // ---------- Repairs ----------
  async getRepairs({ status, limit, offset } = {}) {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (limit) params.set('limit', limit);
    if (offset) params.set('offset', offset);
    const res = await this._request(`/repairs?${params.toString()}`);
    return res;
  }

  async createRepair(repair) {
    return this._enqueue({ path: '/repairs', method: 'POST', body: repair, recordType: 'repair' });
  }

  async getRepair(id) {
    return this._request(`/repairs/${id}`);
  }

  async updateRepair(id, repair) {
    return this._enqueue({ path: `/repairs/${id}`, method: 'PUT', body: repair, recordId: id, recordType: 'repair', baseVersion: repair._baseVersion });
  }

  async deleteRepair(id) {
    return this._enqueue({ path: `/repairs/${id}`, method: 'DELETE', recordId: id, recordType: 'repair' });
  }

  // ---------- Cash Drawers ----------
  async getCashDrawers({ status } = {}) {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    const res = await this._request(`/cash-drawers?${params.toString()}`);
    return res;
  }

  async createCashDrawer(drawer) {
    return this._enqueue({ path: '/cash-drawers', method: 'POST', body: drawer, recordType: 'cash_drawer' });
  }

  async getCashDrawer(id) {
    return this._request(`/cash-drawers/${id}`);
  }

  async addCashDrawerTxn(id, txn) {
    return this._enqueue({ path: `/cash-drawers/${id}/txns`, method: 'POST', body: txn, recordType: 'cash_drawer_txn' });
  }

  async closeCashDrawer(id, data) {
    return this._enqueue({ path: `/cash-drawers/${id}/close`, method: 'PUT', body: data, recordId: id, recordType: 'cash_drawer' });
  }

  async deleteCashDrawer(id) {
    return this._enqueue({ path: `/cash-drawers/${id}`, method: 'DELETE', recordId: id, recordType: 'cash_drawer' });
  }

  // ---------- Tax Rules ----------
  async getTaxRules() {
    const res = await this._request(`/tax-rules`);
    return res;
  }

  async createTaxRule(rule) {
    return this._enqueue({ path: '/tax-rules', method: 'POST', body: rule, recordType: 'tax_rule' });
  }

  async updateTaxRule(id, rule) {
    return this._enqueue({ path: `/tax-rules/${id}`, method: 'PUT', body: rule, recordId: id, recordType: 'tax_rule' });
  }

  async deleteTaxRule(id) {
    return this._enqueue({ path: `/tax-rules/${id}`, method: 'DELETE', recordId: id, recordType: 'tax_rule' });
  }

  async getActiveTaxRule({ type, date } = {}) {
    const params = new URLSearchParams();
    if (type) params.set('type', type);
    if (date) params.set('date', date);
    return this._request(`/tax-rules/active?${params.toString()}`);
  }

  // ---------- Branches ----------
  async getBranches({ active } = {}) {
    const params = new URLSearchParams();
    if (active !== undefined) params.set('active', active === true ? 'true' : 'false');
    const res = await this._request(`/branches?${params.toString()}`);
    return res;
  }

  async createBranch(branch) {
    return this._enqueue({ path: '/branches', method: 'POST', body: branch, recordType: 'branch' });
  }

  async updateBranch(id, branch) {
    return this._enqueue({ path: `/branches/${id}`, method: 'PUT', body: branch, recordId: id, recordType: 'branch', baseVersion: branch._baseVersion });
  }

  async deleteBranch(id) {
    return this._enqueue({ path: `/branches/${id}`, method: 'DELETE', recordId: id, recordType: 'branch' });
  }

  // ---------- Stock Counts ----------
  async getStockCounts({ status, branch_id } = {}) {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (branch_id) params.set('branch_id', branch_id);
    const res = await this._request(`/stock-counts?${params.toString()}`);
    return res;
  }

  async createStockCount(count) {
    return this._enqueue({ path: '/stock-counts', method: 'POST', body: count, recordType: 'stock_count' });
  }

  async getStockCount(id) {
    return this._request(`/stock-counts/${id}`);
  }

  async updateStockCount(id, count) {
    return this._enqueue({ path: `/stock-counts/${id}`, method: 'PUT', body: count, recordId: id, recordType: 'stock_count', baseVersion: count._baseVersion });
  }

  async deleteStockCount(id) {
    return this._enqueue({ path: `/stock-counts/${id}`, method: 'DELETE', recordId: id, recordType: 'stock_count' });
  }

  async addStockCountItem(stockCountId, item) {
    return this._enqueue({ path: `/stock-counts/${stockCountId}/items`, method: 'POST', body: item, recordType: 'stock_count_item' });
  }

  async updateStockCountItem(stockCountId, itemId, item) {
    return this._enqueue({ path: `/stock-counts/${stockCountId}/items/${itemId}`, method: 'PUT', body: item, recordId: itemId, recordType: 'stock_count_item' });
  }

  async postStockCount(id, notes) {
    return this._enqueue({ path: `/stock-counts/${id}/post`, method: 'POST', body: { notes }, recordId: id, recordType: 'stock_count' });
  }

  // ---------- Stock Adjustments ----------
  async getStockAdjustments({ status, type } = {}) {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (type) params.set('type', type);
    const res = await this._request(`/stock-adjustments?${params.toString()}`);
    return res;
  }

  async createStockAdjustment(adjustment) {
    return this._enqueue({ path: '/stock-adjustments', method: 'POST', body: adjustment, recordType: 'stock_adjustment' });
  }

  async getStockAdjustment(id) {
    return this._request(`/stock-adjustments/${id}`);
  }

  async addStockAdjustmentItem(adjustmentId, item) {
    return this._enqueue({ path: `/stock-adjustments/${adjustmentId}/items`, method: 'POST', body: item, recordType: 'stock_adjustment_item' });
  }

  async postStockAdjustment(id) {
    return this._enqueue({ path: `/stock-adjustments/${id}/post`, method: 'POST', recordId: id, recordType: 'stock_adjustment' });
  }

  async deleteStockAdjustment(id) {
    return this._enqueue({ path: `/stock-adjustments/${id}`, method: 'DELETE', recordId: id, recordType: 'stock_adjustment' });
  }

  // ---------- Fiscal Years ----------
  async getFiscalYears({ limit, offset } = {}) {
    const params = new URLSearchParams();
    if (limit) params.set('limit', limit);
    if (offset) params.set('offset', offset);
    const res = await this._request(`/fiscal-years?${params.toString()}`);
    return res;
  }

  async getOpenFiscalYear() {
    return this._request('/fiscal-years/open');
  }

  async createFiscalYear(fiscalYear) {
    return this._enqueue({ path: '/fiscal-years', method: 'POST', body: fiscalYear, recordType: 'fiscal_year' });
  }

  async updateFiscalYear(id, fiscalYear) {
    return this._enqueue({ path: `/fiscal-years/${id}`, method: 'PUT', body: fiscalYear, recordId: id, recordType: 'fiscal_year', baseVersion: fiscalYear._baseVersion });
  }

  async deleteFiscalYear(id) {
    return this._enqueue({ path: `/fiscal-years/${id}`, method: 'DELETE', recordId: id, recordType: 'fiscal_year' });
  }

  // ---------- Suppliers ----------
  async getSuppliers({ limit, offset } = {}) {
    const params = new URLSearchParams();
    if (limit) params.set('limit', limit);
    if (offset) params.set('offset', offset);
    const res = await this._request(`/suppliers?${params.toString()}`);
    return res;
  }

  async createSupplier(supplier) {
    return this._enqueue({ path: '/suppliers', method: 'POST', body: supplier, recordType: 'supplier' });
  }

  async updateSupplier(id, supplier) {
    return this._enqueue({ path: `/suppliers/${id}`, method: 'PUT', body: supplier, recordId: id, recordType: 'supplier', baseVersion: supplier._baseVersion });
  }

  async deleteSupplier(id) {
    return this._enqueue({ path: `/suppliers/${id}`, method: 'DELETE', recordId: id, recordType: 'supplier' });
  }

  // ---------- Backup / Restore ----------
  async getBackups() {
    return this._request('/backup');
  }

  async createBackup() {
    return this._request('/backup', { method: 'POST' });
  }

  async restoreBackup(backupName) {
    return this._request('/restore', { method: 'POST', body: { backupName } });
  }

  async deleteBackup(backupName) {
    return this._request(`/backup/${encodeURIComponent(backupName)}`, { method: 'DELETE' });
  }

  // ---------- Backup Schedules ----------
  async getBackupSchedules() {
    return this._request('/backup/schedules');
  }

  async createBackupSchedule(cronExpression, enabled) {
    return this._request('/backup/schedules', { method: 'POST', body: { cron_expression: cronExpression, enabled } });
  }

  async updateBackupSchedule(id, cronExpression, enabled) {
    return this._request(`/backup/schedules/${id}`, { method: 'PUT', body: { cron_expression: cronExpression, enabled } });
  }

  async deleteBackupSchedule(id) {
    return this._request(`/backup/schedules/${id}`, { method: 'DELETE' });
  }

  // ---------- Backup Verifications ----------
  async getBackupVerifications() {
    return this._request('/backup/verifications');
  }

  async verifyBackup(backupName) {
    return this._request(`/backup/verify/${encodeURIComponent(backupName)}`, { method: 'POST' });
  }

  async getPaymentGateways() {
    return this._request('/subscription/gateways', { method: 'GET' });
  }
}

export const api = new RatnaOSAPI();
export default RatnaOSAPI;
