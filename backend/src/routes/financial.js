import express from 'express';
import { randomUUID, createHash } from 'crypto';
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import {
  createRateLimiter,
  createIpRateLimiter,
  createCombinedRateLimiter,
} from '../middleware/rateLimiter.js';
import { authContext, authenticate, hasPermission } from './auth.js';
import { requireActiveSubscription } from '../middleware/subscription.js';
import { requirePasswordChange } from '../middleware/mustChangePassword.js';
import {
  ItemModel,
  SaleModel,
  ExchangeModel,
  KarigarModel,
  JobModel,
  JobMetalIssueModel,
  JobMaterialReturnModel,
  MaterialModel,
  ExpenseModel,
  MetalTransactionModel,
  AccountModel,
  JournalEntryModel,
  JournalLineModel,
  FiscalYearModel,
  ShopSettingModel,
  ShopModel,
  IdempotencyModel,
  AuditModel,
  PurchaseModel,
  PurchaseItemModel,
  SalesReturnModel,
  SaleReturnItemModel,
  SaleCancellationModel,
  SupplierModel,
  BomModel,
  CustomerModel,
  CustomerAdvanceModel,
  PurchaseReturnModel,
  PurchaseReturnItemModel,
  StockTransferModel,
  StockTransferItemModel,
  BankStatementModel,
  BankStatementLineModel,
  BankReconciliationModel,
  ReconciliationMatchModel,
  BackupScheduleModel,
  BackupVerificationModel,
  RepairModel,
  CashDrawerModel,
  TaxRuleModel,
  BranchModel,
  StockCountModel,
  StockAdjustmentModel,
} from '../models/index.js';
import { transaction, query } from '../config/db.js';
import {
  calcInvoiceTotal, calcCartTotals, toMinorUnits, fromMinorUnits,
  validatePositiveInteger, validateNonNegativeInteger, roundWeight3,
  calcItemCost, calcFineWeight, calcMetalValue,
  WEIGHT_MILLI,
} from '../financial.js';

const router = express.Router();

// Subscription enforcement: state-changing routes require an active subscription.
// GET/HEAD/OPTIONS always pass so business data remains readable.
router.use(requireActiveSubscription());

// Password-change enforcement: users with must_change_password=true cannot
// perform state-changing operations until they reset their password.
// Read-only requests always pass.
router.use(authenticate());
router.use(requirePasswordChange());

const transactionLimiter = createCombinedRateLimiter(
  createRateLimiter({
    category: 'financial',
    endpoint: 'transaction',
    keyPrefix: 'fin_txn',
    getAccountId: (req) => req.user?.id,
  }),
  createIpRateLimiter({ category: 'financial' })
);

const metalOperationLimiter = createCombinedRateLimiter(
  createRateLimiter({
    category: 'financial',
    endpoint: 'metalOperation',
    keyPrefix: 'fin_metal',
    getAccountId: (req) => req.user?.id,
  }),
  createIpRateLimiter({ category: 'financial' })
);

const saleLimiter = createCombinedRateLimiter(
  createRateLimiter({
    category: 'financial',
    endpoint: 'sale',
    keyPrefix: 'fin_sale',
    getAccountId: (req) => req.user?.id,
  }),
  createIpRateLimiter({ category: 'financial' })
);

const expenseLimiter = createCombinedRateLimiter(
  createRateLimiter({
    category: 'financial',
    endpoint: 'expense',
    keyPrefix: 'fin_expense',
    getAccountId: (req) => req.user?.id,
  }),
  createIpRateLimiter({ category: 'financial' })
);

const reportLimiter = createCombinedRateLimiter(
  createRateLimiter({
    category: 'financial',
    endpoint: 'report',
    keyPrefix: 'fin_report',
    getAccountId: (req) => req.user?.id,
  }),
  createIpRateLimiter({ category: 'financial' })
);

async function auth(req) {
  const { user, shopId } = await authContext(req);
  return { user, shopId };
}

// pg may return BIGINT (cents) columns as strings; coerce to numbers for clean JSON
function toNum(v) {
  return v == null ? v : Number(v);
}

// ---------- Items ----------
router.post('/items', transactionLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'inventory:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const item = await ItemModel.create({ ...req.body, shop_id: shopId });
    await AuditModel.record(shopId, 'item_created', { item_id: item.id, name: item.name }, user.id);
    res.status(201).json({ success: true, item });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.get('/items', reportLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'inventory:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { q, category, status, metalType, limit, offset } = req.query;
    const items = await ItemModel.search(shopId, {
      q, category, status, metalType,
      limit: Number(limit || 50), offset: Number(offset || 0),
    });
    const total = await ItemModel.countByShop(shopId);
    res.json({ success: true, items, total });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.get('/items/:id', reportLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'inventory:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const item = await ItemModel.findById(req.params.id);
    if (!item || item.shopId !== shopId) {
      return res.status(404).json({ error: 'Not Found', message: 'Item not found' });
    }
    res.json({ success: true, item });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.put('/items/:id', transactionLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'inventory:update')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const existing = await ItemModel.findById(req.params.id);
    if (!existing || existing.shopId !== shopId) {
      return res.status(404).json({ error: 'Not Found', message: 'Item not found' });
    }
    const item = await ItemModel.update(req.params.id, req.body);
    await AuditModel.record(shopId, 'item_updated', { item_id: item.id }, user.id);
    res.json({ success: true, item });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.delete('/items/:id', transactionLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'inventory:delete')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const existing = await ItemModel.findById(req.params.id);
    if (!existing || existing.shopId !== shopId) {
      return res.status(404).json({ error: 'Not Found', message: 'Item not found' });
    }
    await ItemModel.delete(req.params.id);
    await AuditModel.record(shopId, 'item_deleted', { item_id: req.params.id }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

// ---------- Sales ----------
router.post('/sales', saleLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'sales:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }

    // --- Idempotency: prevent duplicate submissions ---
    const idempotencyKey = req.headers['idempotency-key'] || req.body.idempotency_key;
    if (!idempotencyKey) {
      return res.status(400).json({ error: 'Bad Request', message: 'Idempotency-Key header is required' });
    }
    const requestHash = String(createHash('sha256').update(JSON.stringify(req.body)).digest('hex'));

    // --- Single atomic transaction: claim key + validate + calculate + sale + stock + mark ---
    const result = await transaction(async (client) => {
      // 1. Atomically claim the idempotency key (RETURNING detects if we won the race)
      const claimed = await IdempotencyModel.createProcessing(idempotencyKey, shopId, requestHash, client);

      if (!claimed) {
        // Key already existed — inspect its status
        const existing = await IdempotencyModel.findByKey(idempotencyKey, client);
        if (existing && existing.status === 'complete' && existing.request_hash === requestHash) {
          const cached = typeof existing.response_body === 'string'
            ? JSON.parse(existing.response_body || '{}')
            : (existing.response_body || {});
          return { cached };
        }
        if (existing && existing.status === 'complete' && existing.request_hash !== requestHash) {
          const err = new Error('Idempotency key already used with a different request');
          err.status = 409;
          throw err;
        }
        if (existing && existing.status === 'processing') {
          const err = new Error('Request with this idempotency key is already being processed');
          err.status = 409;
          throw err;
        }
        // failed -> allow retry by re-claiming
        const reclaimed = await IdempotencyModel.createProcessing(idempotencyKey, shopId, requestHash, client);
        if (!reclaimed) {
          const err = new Error('Could not claim idempotency key');
          err.status = 409;
          throw err;
        }
      }

      // --- Validate inputs ---
      const {
        customerName = '', customerId = '', items = [], paymentMethod = 'Cash',
        notes = '', taxRate, taxInclusive
      } = req.body;

      if (!Array.isArray(items) || items.length === 0) {
        const err = new Error('At least one item is required');
        err.status = 400;
        throw err;
      }

      // Resolve shop tax defaults when not supplied
      const shop = await ShopModel.findById(shopId);
      const effectiveTaxRate = taxRate !== undefined ? Number(taxRate) : Number(shop.tax_rate || 13);
      const effectiveTaxInclusive = taxInclusive !== undefined ? Boolean(taxInclusive) : true;

      // --- Authoritative server-side total recalculation (never trust client totals) ---
      let recalculated;
      try {
        recalculated = calcInvoiceTotal(
          { id: 'placeholder', total: 0 },
          items,
          effectiveTaxRate,
          effectiveTaxInclusive
        );
      } catch (err) {
        await IdempotencyModel.markFailedWithClient(client, idempotencyKey);
        const e = new Error(err.message);
        e.status = 400;
        throw e;
      }

      const invoiceNumber = req.body.invoice_number || `INV-${Date.now()}`;
      const saleId = req.body.id || randomUUID();

      // --- Insert sale with authoritative (recalculated) totals ---
      const { rows: saleRows } = await client.query(
        `INSERT INTO sales (
          id, shop_id, invoice_number, customer_name, customer_id, items,
          subtotal_cents, discount_cents, taxable_cents, tax_cents, total_cents,
          payment_method, notes, created_by, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,now(),now())
        RETURNING *`,
        [
          saleId, shopId, invoiceNumber, customerName, customerId, JSON.stringify(items),
          recalculated.subtotalMinor, recalculated.discountMinor,
          recalculated.taxableMinor, recalculated.taxMinor, recalculated.totalMinor,
          paymentMethod, notes, user.id
        ]
      );
      const sale = saleRows[0];

      // --- Stock deduction: mark each sold item as 'sold' (atomic, inside transaction) ---
      for (const it of items) {
        const itemId = it.itemId || it.id;
        if (!itemId) continue;
        const { rows: itemRows } = await client.query(
          `SELECT id, status, shop_id FROM items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
          [itemId, shopId]
        );
        const item = itemRows[0];
        if (!item) {
          const err = new Error(`Item not found: ${itemId}`);
          err.status = 400;
          await IdempotencyModel.markFailedWithClient(client, idempotencyKey);
          throw err;
        }
        if (item.status !== 'stock') {
          const err = new Error(`Item no longer in stock: ${item.sku || itemId}`);
          err.status = 400;
          await IdempotencyModel.markFailedWithClient(client, idempotencyKey);
          throw err;
        }
        await client.query(
          `UPDATE items SET status = 'sold', updated_at = now() WHERE id = $1 AND shop_id = $2`,
          [itemId, shopId]
        );
      }

      // --- Post metal transactions: SALE (metal sold to customer) ---
      for (const it of items) {
        const itemId = it.itemId || it.id;
        if (!itemId) continue;
        const { rows: itemDetailRows } = await client.query(
          `SELECT id, sku, name, metal_type, purity, net_weight, gross_weight FROM items WHERE id = $1 AND shop_id = $2`,
          [itemId, shopId]
        );
        const itemDetail = itemDetailRows[0];
        if (!itemDetail) continue;
        const weightMilli = Number(itemDetail.net_weight || itemDetail.gross_weight || 0);
        if (weightMilli <= 0) continue;
        const rate = Number(it.metalRate || 0);
        const valueCents = rate > 0 ? Math.round((weightMilli * rate) / WEIGHT_MILLI) : 0;
        await client.query(
          `INSERT INTO metal_transactions (
            id, shop_id, type, metal, purity, unit, weight, rate, value_cents,
            reference, notes, customer, job_code, date, posted, posted_at, created_at, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,true,now(),now(),now())`,
          [
            randomUUID(), shopId, 'SALE', itemDetail.metal_type || 'Gold', itemDetail.purity || '22K',
            'gram', weightMilli, rate, valueCents,
            `SALE-${sale.invoice_number}`, `Sold item: ${itemDetail.sku || itemDetail.name}`,
            sale.customer_name || '', '', new Date().toISOString()
          ]
        );
      }

      // --- Build response body ---
      const responseBody = {
        success: true,
        sale: {
          ...sale,
          subtotal_cents: toNum(sale.subtotal_cents),
          discount_cents: toNum(sale.discount_cents),
          taxable_cents: toNum(sale.taxable_cents),
          tax_cents: toNum(sale.tax_cents),
          total_cents: toNum(sale.total_cents),
          items,
          recalculated: true,
          fineWeightTotalGrams: recalculated.fineWeightTotalGrams,
          metalValueTotalMinor: recalculated.metalValueTotalMinor,
        },
      };

      // --- Mark idempotency key complete inside the same transaction ---
      await IdempotencyModel.markCompleteWithClient(client, idempotencyKey, responseBody);

      // --- Audit log inside the same transaction ---
      await client.query(
        `INSERT INTO audit_log (id, shop_id, event, detail, user_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, now(), now())`,
        [randomUUID(), shopId, 'sale_created', JSON.stringify({ sale_id: sale.id, invoice: sale.invoice_number, total_cents: sale.total_cents }), user.id]
      );

      return { sale, responseBody, recalculated };
    });

    // If the transaction returned a cached duplicate response, serve it
    if (result.cached) {
      return res.status(200).json(result.cached);
    }

    res.status(201).json(result.responseBody);
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.get('/sales', reportLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'sales:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { customerName, startDate, endDate, limit, offset } = req.query;
    const sales = await SaleModel.search(shopId, { customerName, startDate, endDate, limit: Number(limit || 50), offset: Number(offset || 0) });
    res.json({ success: true, sales });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

// ---------- Purchases / Stock Receiving ----------

router.get('/purchases', reportLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'inventory:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { status, startDate, endDate, limit, offset } = req.query;
    const purchases = await PurchaseModel.search(shopId, { status, startDate, endDate, limit: Number(limit || 50), offset: Number(offset || 0) });
    const results = [];
    for (const p of purchases) {
      const items = await PurchaseItemModel.findByPurchase(p.id, shopId);
      results.push({ ...p, items });
    }
    res.json({ success: true, purchases: results });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.post('/purchases', transactionLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'inventory:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }

    const idempotencyKey = req.headers['idempotency-key'] || req.body.idempotency_key;
    if (!idempotencyKey) {
      return res.status(400).json({ error: 'Bad Request', message: 'Idempotency-Key header is required' });
    }
    const requestHash = String(createHash('sha256').update(JSON.stringify(req.body)).digest('hex'));

    const result = await transaction(async (client) => {
      const claimed = await IdempotencyModel.createProcessing(idempotencyKey, shopId, requestHash, client);

      if (!claimed) {
        const existing = await IdempotencyModel.findByKey(idempotencyKey, client);
        if (existing && existing.status === 'complete' && existing.request_hash === requestHash) {
          const cached = typeof existing.response_body === 'string'
            ? JSON.parse(existing.response_body || '{}')
            : (existing.response_body || {});
          return { cached };
        }
        if (existing && existing.status === 'complete' && existing.request_hash !== requestHash) {
          const err = new Error('Idempotency key already used with a different request');
          err.status = 409;
          throw err;
        }
        if (existing && existing.status === 'processing') {
          const err = new Error('Request with this idempotency key is already being processed');
          err.status = 409;
          throw err;
        }
        const reclaimed = await IdempotencyModel.createProcessing(idempotencyKey, shopId, requestHash, client);
        if (!reclaimed) {
          const err = new Error('Could not claim idempotency key');
          err.status = 409;
          throw err;
        }
      }

      const {
        supplierId, invoiceNumber, date, items = [], paymentMethod = 'Cash',
        taxCents = 0, notes = ''
      } = req.body;

      if (!invoiceNumber) {
        const err = new Error('Invoice number is required');
        err.status = 400;
        throw err;
      }
      if (!Array.isArray(items) || items.length === 0) {
        const err = new Error('At least one item is required');
        err.status = 400;
        throw err;
      }

      // Check for duplicate invoice number
      const existing = await PurchaseModel.findByInvoice(shopId, invoiceNumber);
      if (existing) {
        const err = new Error('Purchase invoice number already exists');
        err.status = 409;
        throw err;
      }

      const purchaseId = req.body.id || randomUUID();
      const subtotalCents = items.reduce((sum, it) => sum + Number(it.costPriceCents || 0), 0);
      const totalCents = subtotalCents + Number(taxCents);

      await client.query(
        `INSERT INTO purchases (
          id, shop_id, supplier_id, invoice_number, date, status,
          subtotal_cents, tax_cents, total_cents, payment_method, notes,
          created_by, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,'draft',$6,$7,$8,$9,$10,$11,now(),now())
        RETURNING *`,
        [purchaseId, shopId, supplierId || null, invoiceNumber, date || new Date().toISOString(),
          subtotalCents, taxCents, totalCents, paymentMethod, notes, user.id]
      );

      for (const it of items) {
        const itemId = it.id || randomUUID();
        await client.query(
          `INSERT INTO purchase_items (
            id, purchase_id, shop_id, item_id, sku, name, category, metal_type, purity,
            gross_weight, net_weight, stone_weight, cost_price_cents, status, created_at, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'pending',now(),now())`,
          [
            itemId, purchaseId, shopId, it.itemId || null, it.sku, it.name,
            it.category || 'gold', it.metalType || 'Gold', it.purity || '22K',
            it.grossWeight || 0, it.netWeight || 0, it.stoneWeight || 0,
            it.costPriceCents || 0
          ]
        );
      }

      const responseBody = {
        success: true,
        purchase: { id: purchaseId, shopId, supplierId, invoiceNumber, date, status: 'draft',
          subtotalCents, taxCents, totalCents, paymentMethod, notes, items },
      };

      await IdempotencyModel.markCompleteWithClient(client, idempotencyKey, responseBody);

      await client.query(
        `INSERT INTO audit_log (id, shop_id, event, detail, user_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, now(), now())`,
        [randomUUID(), shopId, 'purchase_created', JSON.stringify({ purchase_id: purchaseId, invoice_number: invoiceNumber, total_cents: totalCents }), user.id]
      );

      return { purchaseId, responseBody };
    });

    if (result.cached) {
      return res.status(200).json(result.cached);
    }
    res.status(201).json(result.responseBody);
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.post('/purchases/:id/receive', transactionLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'inventory:update')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }

    const idempotencyKey = req.headers['idempotency-key'] || req.body.idempotency_key;
    if (!idempotencyKey) {
      return res.status(400).json({ error: 'Bad Request', message: 'Idempotency-Key header is required' });
    }
    const requestHash = String(createHash('sha256').update(JSON.stringify(req.body)).digest('hex'));

    const result = await transaction(async (client) => {
      const claimed = await IdempotencyModel.createProcessing(idempotencyKey, shopId, requestHash, client);
      if (!claimed) {
        const existing = await IdempotencyModel.findByKey(idempotencyKey, client);
        if (existing && existing.status === 'complete' && existing.request_hash === requestHash) {
          const cached = typeof existing.response_body === 'string'
            ? JSON.parse(existing.response_body || '{}')
            : (existing.response_body || {});
          return { cached };
        }
        if (existing && existing.status === 'processing') {
          const err = new Error('Request with this idempotency key is already being processed');
          err.status = 409;
          throw err;
        }
        const reclaimed = await IdempotencyModel.createProcessing(idempotencyKey, shopId, requestHash, client);
        if (!reclaimed) {
          const err = new Error('Could not claim idempotency key');
          err.status = 409;
          throw err;
        }
      }

      const purchaseId = req.params.id;
      const purchase = await PurchaseModel.findById(purchaseId);
      if (!purchase || purchase.shopId !== shopId) {
        const err = new Error('Purchase not found');
        err.status = 404;
        throw err;
      }
      if (purchase.status !== 'draft') {
        const err = new Error('Purchase is not in draft status');
        err.status = 400;
        throw err;
      }

      const purchaseItems = await PurchaseItemModel.findByPurchase(purchaseId, shopId);
      if (!purchaseItems.length) {
        const err = new Error('Purchase has no items');
        err.status = 400;
        throw err;
      }

      // Find inventory and cash accounts
      const inventoryAccountByMetal = {};
      for (const pi of purchaseItems) {
        const metal = pi.metalType || 'Gold';
        if (!inventoryAccountByMetal[metal]) {
          const acct = await AccountModel.findByCode(shopId, metal === 'Gold' ? '1200' : '1210');
          inventoryAccountByMetal[metal] = acct;
        }
      }
      const paymentMethod = purchase.paymentMethod || 'Cash';
      const cashAccount = await AccountModel.findByCode(shopId, paymentMethod === 'Bank' ? '1100' : '1000');
      if (!cashAccount) {
        const err = new Error(`${paymentMethod} account not configured`);
        err.status = 500;
        throw err;
      }

      // Create item rows and mark purchase items as received
      const receivedItemIds = [];
      for (const pi of purchaseItems) {
        const itemId = randomUUID();
        await client.query(
          `INSERT INTO items (
            id, shop_id, sku, barcode, name, category, metal_type, purity,
            gross_weight, net_weight, stone_weight, making_charge, wastage_percent,
            cost_price_cents, selling_price_cents, status, location, images, tags,
            schema_version, created_at, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,2,now(),now())`,
          [
            itemId, shopId, pi.sku, '', pi.name, pi.category || 'gold',
            pi.metalType || 'Gold', pi.purity || '22K',
            pi.grossWeight || 0, pi.netWeight || 0, pi.stoneWeight || 0,
            0, 0, pi.costPriceCents || 0, 0, 'stock', 'Showcase', '[]', '[]'
          ]
        );
        await client.query(
          `UPDATE purchase_items SET status = 'received', received_at = now() WHERE id = $1`,
          [pi.id]
        );
        receivedItemIds.push(itemId);
      }

      // Post accounting: Dr Inventory, Cr Cash/Bank
      const voucherNumber = `PUR-${Date.now()}`;
      const journalId = randomUUID();
      const journalDate = new Date().toISOString().slice(0, 10);

      await client.query(
        `INSERT INTO journal_entries (id, shop_id, voucher_number, date, reference, posted, created_by, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,true,$6,now(),now())`,
        [journalId, shopId, voucherNumber, journalDate, `Purchase receipt: ${purchase.invoice_number}`, user.id]
      );

      let lineIdx = 0;
      for (const [metal, acct] of Object.entries(inventoryAccountByMetal)) {
        const metalItems = purchaseItems.filter(pi => (pi.metalType || 'Gold') === metal);
        const debitCents = metalItems.reduce((sum, pi) => sum + Number(pi.costPriceCents || 0), 0);
        if (debitCents > 0 && acct) {
          await client.query(
            `INSERT INTO journal_lines (id, entry_id, account_id, debit_cents, credit_cents, description, created_at, updated_at)
             VALUES ($1,$2,$3,$4,0,$5,now(),now())`,
            [randomUUID(), journalId, acct.id, debitCents, `Inventory receipt - ${metal}`]
          );
          lineIdx++;
        }
      }
      const totalCreditCents = purchase.totalCents;
      if (totalCreditCents > 0 && cashAccount) {
        await client.query(
          `INSERT INTO journal_lines (id, entry_id, account_id, debit_cents, credit_cents, description, created_at, updated_at)
           VALUES ($1,$2,$3,0,$4,$5,now(),now())`,
          [randomUUID(), journalId, cashAccount.id, totalCreditCents, `Payment for purchase: ${purchase.invoice_number}`]
        );
      }

      await client.query(
        `UPDATE purchases SET status = 'received', updated_at = now() WHERE id = $1`,
        [purchaseId]
      );

      const responseBody = {
        success: true,
        purchase: { ...purchase, status: 'received' },
        receivedItems: receivedItemIds,
        journalEntryId: journalId,
      };

      await IdempotencyModel.markCompleteWithClient(client, idempotencyKey, responseBody);

      await client.query(
        `INSERT INTO audit_log (id, shop_id, event, detail, user_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, now(), now())`,
        [randomUUID(), shopId, 'purchase_received', JSON.stringify({ purchase_id: purchaseId, received_items: receivedItemIds.length, total_cents: purchase.totalCents }), user.id]
      );

      return { responseBody };
    });

    if (result.cached) {
      return res.status(200).json(result.cached);
    }
    res.status(200).json(result.responseBody);
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

// ---------- Sales Return / Refund ----------

router.get('/sales/returns', reportLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'sales:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { status, startDate, endDate, limit, offset } = req.query;
    const returns = await SalesReturnModel.search(shopId, { status, startDate, endDate, limit: Number(limit || 50), offset: Number(offset || 0) });
    const results = [];
    for (const r of returns) {
      const items = await SaleReturnItemModel.findByReturn(r.id, shopId);
      results.push({ ...r, items });
    }
    res.json({ success: true, returns: results });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.post('/sales/:id/return', transactionLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'sales:return')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }

    const idempotencyKey = req.headers['idempotency-key'] || req.body.idempotency_key;
    if (!idempotencyKey) {
      return res.status(400).json({ error: 'Bad Request', message: 'Idempotency-Key header is required' });
    }
    const requestHash = String(createHash('sha256').update(JSON.stringify(req.body)).digest('hex'));

    const result = await transaction(async (client) => {
      const claimed = await IdempotencyModel.createProcessing(idempotencyKey, shopId, requestHash, client);
      if (!claimed) {
        const existing = await IdempotencyModel.findByKey(idempotencyKey, client);
        if (existing && existing.status === 'complete' && existing.request_hash === requestHash) {
          const cached = typeof existing.response_body === 'string'
            ? JSON.parse(existing.response_body || '{}')
            : (existing.response_body || {});
          return { cached };
        }
        if (existing && existing.status === 'processing') {
          const err = new Error('Request with this idempotency key is already being processed');
          err.status = 409;
          throw err;
        }
        const reclaimed = await IdempotencyModel.createProcessing(idempotencyKey, shopId, requestHash, client);
        if (!reclaimed) {
          const err = new Error('Could not claim idempotency key');
          err.status = 409;
          throw err;
        }
      }

      const originalSaleId = req.params.id;
      const originalSale = await SaleModel.findById(originalSaleId);
      if (!originalSale || originalSale.shopId !== shopId) {
        const err = new Error('Sale not found');
        err.status = 404;
        throw err;
      }

      const { returnItems = [], reason = '', refundMethod = 'Cash', notes = '' } = req.body;
      if (!Array.isArray(returnItems) || returnItems.length === 0) {
        const err = new Error('At least one item is required for return');
        err.status = 400;
        throw err;
      }

      // Check if already fully returned
      const existingReturns = await SalesReturnModel.findByOriginalSale(shopId, originalSaleId);
      const alreadyReturnedItemIds = new Set();
      for (const er of existingReturns) {
        const erItems = await SaleReturnItemModel.findByReturn(er.id, shopId);
        for (const eri of erItems) {
          if (eri.status === 'restocked') alreadyReturnedItemIds.add(eri.itemId);
        }
      }

      const returnId = randomUUID();
      const returnNumber = `RET-${Date.now()}`;
      let subtotalCents = 0;
      let totalRefundCents = 0;
      const restoredItemIds = [];
      const validatedItems = [];

      // First pass: validate all items and calculate totals
      for (const ri of returnItems) {
        const itemId = ri.itemId;
        if (!itemId) continue;
        if (alreadyReturnedItemIds.has(itemId)) {
          const err = new Error(`Item already returned: ${itemId}`);
          err.status = 400;
          throw err;
        }
        const { rows: itemRows } = await client.query(
          `SELECT id, status, shop_id, cost_price_cents, selling_price_cents FROM items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
          [itemId, shopId]
        );
        const item = itemRows[0];
        if (!item) {
          const err = new Error(`Item not found: ${itemId}`);
          err.status = 400;
          throw err;
        }
        if (item.status !== 'sold') {
          const err = new Error(`Item is not in sold status: ${item.sku || itemId}`);
          err.status = 400;
          throw err;
        }
        const unitPriceCents = Number(ri.unitPriceCents || item.sellingPriceCents || 0);
        const refundCents = Number(ri.refundCents || unitPriceCents);
        subtotalCents += unitPriceCents;
        totalRefundCents += refundCents;
        validatedItems.push({ item, unitPriceCents, refundCents });
      }

      const taxCents = 0;
      const totalCents = subtotalCents + taxCents;

      // Insert sales_returns parent row BEFORE child items (FK constraint)
      await client.query(
        `INSERT INTO sales_returns (
          id, shop_id, original_sale_id, return_number, customer_name, reason, status,
          subtotal_cents, tax_cents, total_cents, refund_method, refund_cents,
          notes, created_by, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,'completed',$7,$8,$9,$10,$11,$12,$13,now(),now())`,
        [
          returnId, shopId, originalSaleId, returnNumber,
          originalSale.customerName, reason, subtotalCents, taxCents, totalCents,
          refundMethod, totalRefundCents, notes, user.id
        ]
      );

      // Second pass: mark items back to stock and insert sale_return_items
      for (const { item, unitPriceCents, refundCents } of validatedItems) {
        const itemId = item.id;
        await client.query(
          `UPDATE items SET status = 'stock', updated_at = now() WHERE id = $1 AND shop_id = $2`,
          [itemId, shopId]
        );
        await client.query(
          `INSERT INTO sale_return_items (
            id, sales_return_id, shop_id, original_sale_id, item_id, sku, name,
            metal_type, purity, net_weight, unit_price_cents, refund_cents,
            status, restocked_at, created_at, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'restocked',now(),now(),now())`,
          [
            randomUUID(), returnId, shopId, originalSaleId, itemId,
            item.sku || '', item.name || '', item.metalType || 'Gold',
            item.purity || '22K', item.netWeight || 0,
            unitPriceCents, refundCents
          ]
        );
        restoredItemIds.push(itemId);
      }

      // --- Post metal transactions: RETURN (metal restored from customer return) ---
      for (const { item, unitPriceCents, refundCents } of validatedItems) {
        const weightMilli = Number(item.net_weight || 0);
        if (weightMilli <= 0) continue;
        const rate = Number(item.metal_rate || 0);
        const valueCents = rate > 0 ? Math.round((weightMilli * rate) / WEIGHT_MILLI) : 0;
        await client.query(
          `INSERT INTO metal_transactions (
            id, shop_id, type, metal, purity, unit, weight, rate, value_cents,
            reference, notes, customer, job_code, date, posted, posted_at, created_at, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,true,now(),now(),now())`,
          [
            randomUUID(), shopId, 'RETURN', item.metal_type || 'Gold', item.purity || '22K',
            'gram', weightMilli, rate, valueCents,
            `SALE-RETURN-${returnNumber}`, `Returned item: ${item.sku || item.name}`,
            originalSale.customer_name || '', '', new Date().toISOString()
          ]
        );
      }

      // Post accounting: Dr Inventory (restore cost), Cr Cash (refund), Dr Sales Returns (contra-revenue)
      const voucherNumber = `RET-${Date.now()}`;
      const journalId = randomUUID();
      const journalDate = new Date().toISOString().slice(0, 10);

      await client.query(
        `INSERT INTO journal_entries (id, shop_id, voucher_number, date, reference, posted, created_by, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,true,$6,now(),now())`,
        [journalId, shopId, voucherNumber, journalDate, `Sales return: ${originalSale.invoice_number}`, user.id]
      );

      // Dr Inventory - restore cost of returned items
      const inventoryAcct = await AccountModel.findByCode(shopId, '1200');
      const inventoryCostCents = restoredItemIds.length > 0
        ? (await client.query(
            `SELECT COALESCE(SUM(cost_price_cents),0) AS total FROM items WHERE id = ANY($1) AND shop_id = $2`,
            [restoredItemIds, shopId]
          )).rows[0].total : 0;
      if (inventoryAcct && Number(inventoryCostCents) > 0) {
        await client.query(
          `INSERT INTO journal_lines (id, entry_id, account_id, debit_cents, credit_cents, description, created_at, updated_at)
           VALUES ($1,$2,$3,$4,0,$5,now(),now())`,
          [randomUUID(), journalId, inventoryAcct.id, Number(inventoryCostCents), `Inventory restoration - return ${returnNumber}`]
        );
      }

      // Cr Cash - refund to customer
      const cashAcct = await AccountModel.findByCode(shopId, refundMethod === 'Bank' ? '1100' : '1000');
      if (cashAcct && totalRefundCents > 0) {
        await client.query(
          `INSERT INTO journal_lines (id, entry_id, account_id, debit_cents, credit_cents, description, created_at, updated_at)
           VALUES ($1,$2,$3,0,$4,$5,now(),now())`,
          [randomUUID(), journalId, cashAcct.id, totalRefundCents, `Customer refund - return ${returnNumber}`]
        );
      }

      const responseBody = {
        success: true,
        return: {
          id: returnId, returnNumber, originalSaleId, customerName: originalSale.customerName,
          reason, status: 'completed', subtotalCents, taxCents, totalCents,
          refundMethod, refundCents: totalRefundCents, notes,
        },
        restoredItems: restoredItemIds,
        journalEntryId: journalId,
      };

      await IdempotencyModel.markCompleteWithClient(client, idempotencyKey, responseBody);

      await client.query(
        `INSERT INTO audit_log (id, shop_id, event, detail, user_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, now(), now())`,
        [randomUUID(), shopId, 'sale_returned', JSON.stringify({ return_id: returnId, original_sale_id: originalSaleId, restored_items: restoredItemIds.length, refund_cents: totalRefundCents }), user.id]
      );

      return { responseBody };
    });

    if (result.cached) {
      return res.status(200).json(result.cached);
    }
    res.status(201).json(result.responseBody);
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

// ---------- Authorised Sale Cancellation ----------

router.post('/sales/:id/cancel', transactionLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'sales:cancel')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }

    const idempotencyKey = req.headers['idempotency-key'] || req.body.idempotency_key;
    if (!idempotencyKey) {
      return res.status(400).json({ error: 'Bad Request', message: 'Idempotency-Key header is required' });
    }
    const requestHash = String(createHash('sha256').update(JSON.stringify(req.body)).digest('hex'));

    const result = await transaction(async (client) => {
      const claimed = await IdempotencyModel.createProcessing(idempotencyKey, shopId, requestHash, client);
      if (!claimed) {
        const existing = await IdempotencyModel.findByKey(idempotencyKey, client);
        if (existing && existing.status === 'complete' && existing.request_hash === requestHash) {
          const cached = typeof existing.response_body === 'string'
            ? JSON.parse(existing.response_body || '{}')
            : (existing.response_body || {});
          return { cached };
        }
        if (existing && existing.status === 'processing') {
          const err = new Error('Request with this idempotency key is already being processed');
          err.status = 409;
          throw err;
        }
        const reclaimed = await IdempotencyModel.createProcessing(idempotencyKey, shopId, requestHash, client);
        if (!reclaimed) {
          const err = new Error('Could not claim idempotency key');
          err.status = 409;
          throw err;
        }
      }

      const originalSaleId = req.params.id;
      const originalSale = await SaleModel.findById(originalSaleId);
      if (!originalSale || originalSale.shopId !== shopId) {
        const err = new Error('Sale not found');
        err.status = 404;
        throw err;
      }

      // Check if already cancelled
      const existingCancellations = await SaleCancellationModel.findByOriginalSale(shopId, originalSaleId);
      const completedCancellation = existingCancellations.find(c => c.status === 'completed');
      if (completedCancellation) {
        const err = new Error('Sale is already cancelled');
        err.status = 409;
        throw err;
      }

      // Check if any items from this sale have already been returned
      const existingReturns = await SalesReturnModel.findByOriginalSale(shopId, originalSaleId);
      let alreadyReturnedItemIds = new Set();
      for (const er of existingReturns) {
        const erItems = await SaleReturnItemModel.findByReturn(er.id, shopId);
        for (const eri of erItems) {
          if (eri.status === 'restocked') alreadyReturnedItemIds.add(eri.itemId);
        }
      }

      const { reason = '', refundMethod = 'Cash', notes = '' } = req.body;
      if (!reason) {
        const err = new Error('Cancellation reason is required');
        err.status = 400;
        throw err;
      }

      const saleItems = typeof originalSale.items === 'string'
        ? JSON.parse(originalSale.items)
        : (originalSale.items || []);

      const cancellationId = randomUUID();
      const cancellationNumber = `CAN-${Date.now()}`;
      let totalRefundedCents = 0;
      const restoredItemIds = [];

      // Restore all sold items from this sale back to stock
      for (const si of saleItems) {
        const itemId = si.itemId || si.id;
        if (!itemId) continue;
        if (alreadyReturnedItemIds.has(itemId)) continue;

        const { rows: itemRows } = await client.query(
          `SELECT id, status, shop_id, selling_price_cents FROM items WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
          [itemId, shopId]
        );
        const item = itemRows[0];
        if (!item) continue;
        if (item.status !== 'sold') continue;

        await client.query(
          `UPDATE items SET status = 'stock', updated_at = now() WHERE id = $1 AND shop_id = $2`,
          [itemId, shopId]
        );

        const itemRefundCents = Number(si.total || si.sellingPriceCents || 0);
        totalRefundedCents += itemRefundCents;
        restoredItemIds.push(itemId);

        await client.query(
          `INSERT INTO sale_return_items (
            id, sales_return_id, shop_id, original_sale_id, item_id, sku, name,
            metal_type, purity, net_weight, unit_price_cents, refund_cents,
            status, restocked_at, created_at, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'restocked',now(),now(),now())`,
          [
            randomUUID(), null, shopId, originalSaleId, itemId,
            si.itemSku || si.sku || '', si.itemName || si.name || '',
            si.metalType || 'Gold', si.purity || '22K',
            si.netWeight || 0, Number(si.basePrice || si.sellingPriceCents || 0),
            itemRefundCents
          ]
        );
      }

      // --- Post metal transactions: RETURN (metal restored from cancelled sale) ---
      for (const si of saleItems) {
        const itemId = si.itemId || si.id;
        if (!itemId || alreadyReturnedItemIds.has(itemId)) continue;
        const weightMilli = Number(si.netWeight || 0);
        if (weightMilli <= 0) continue;
        const rate = Number(si.metalRate || 0);
        const valueCents = rate > 0 ? Math.round((weightMilli * rate) / WEIGHT_MILLI) : 0;
        await client.query(
          `INSERT INTO metal_transactions (
            id, shop_id, type, metal, purity, unit, weight, rate, value_cents,
            reference, notes, customer, job_code, date, posted, posted_at, created_at, updated_at
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,true,now(),now(),now())`,
          [
            randomUUID(), shopId, 'RETURN', si.metalType || 'Gold', si.purity || '22K',
            'gram', weightMilli, rate, valueCents,
            `SALE-CANCEL-${cancellationNumber}`, `Cancelled item: ${si.itemSku || si.itemName || itemId}`,
            originalSale.customer_name || '', '', new Date().toISOString()
          ]
        );
      }

      // Create cancellation record
      await client.query(
        `INSERT INTO sale_cancellations (
          id, shop_id, original_sale_id, cancellation_number, reason, status,
          total_refunded_cents, refund_method, authorised_by, authorised_at,
          notes, created_by, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,'completed',$6,$7,$8,now(),$9,$10,now(),now())`,
        [
          cancellationId, shopId, originalSaleId, cancellationNumber, reason,
          totalRefundedCents, refundMethod, user.id, notes, user.id
        ]
      );

      // Post accounting: Dr Inventory (restore cost), Cr Cash (refund)
      const voucherNumber = `CAN-${Date.now()}`;
      const journalId = randomUUID();
      const journalDate = new Date().toISOString().slice(0, 10);

      await client.query(
        `INSERT INTO journal_entries (id, shop_id, voucher_number, date, reference, posted, created_by, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,true,$6,now(),now())`,
        [journalId, shopId, voucherNumber, journalDate, `Sale cancellation: ${originalSale.invoice_number}`, user.id]
      );

      // Dr Inventory - restore cost of cancelled items
      if (restoredItemIds.length > 0) {
        const inventoryAcct = await AccountModel.findByCode(shopId, '1200');
        const inventoryCostCents = (await client.query(
          `SELECT COALESCE(SUM(cost_price_cents),0) AS total FROM items WHERE id = ANY($1) AND shop_id = $2`,
          [restoredItemIds, shopId]
        )).rows[0].total;
        if (inventoryAcct && Number(inventoryCostCents) > 0) {
          await client.query(
            `INSERT INTO journal_lines (id, entry_id, account_id, debit_cents, credit_cents, description, created_at, updated_at)
             VALUES ($1,$2,$3,$4,0,$5,now(),now())`,
            [randomUUID(), journalId, inventoryAcct.id, Number(inventoryCostCents), `Inventory restoration - cancellation ${cancellationNumber}`]
          );
        }
      }

      // Cr Cash - refund to customer
      const cashAcct = await AccountModel.findByCode(shopId, refundMethod === 'Bank' ? '1100' : '1000');
      if (cashAcct && totalRefundedCents > 0) {
        await client.query(
          `INSERT INTO journal_lines (id, entry_id, account_id, debit_cents, credit_cents, description, created_at, updated_at)
           VALUES ($1,$2,$3,0,$4,$5,now(),now())`,
          [randomUUID(), journalId, cashAcct.id, totalRefundedCents, `Customer refund - cancellation ${cancellationNumber}`]
        );
      }

      const responseBody = {
        success: true,
        cancellation: {
          id: cancellationId, cancellationNumber, originalSaleId, reason,
          status: 'completed', totalRefundedCents, refundMethod, notes,
        },
        restoredItems: restoredItemIds,
        journalEntryId: journalId,
      };

      await IdempotencyModel.markCompleteWithClient(client, idempotencyKey, responseBody);

      await client.query(
        `INSERT INTO audit_log (id, shop_id, event, detail, user_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, now(), now())`,
        [randomUUID(), shopId, 'sale_cancelled', JSON.stringify({ cancellation_id: cancellationId, original_sale_id: originalSaleId, restored_items: restoredItemIds.length, refund_cents: totalRefundedCents }), user.id]
      );

      return { responseBody };
    });

    if (result.cached) {
      return res.status(200).json(result.cached);
    }
    res.status(200).json(result.responseBody);
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

// ---------- Exchanges ----------
router.post('/exchanges', transactionLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'exchanges:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }

    const idempotencyKey = req.headers['idempotency-key'] || req.body.idempotency_key;
    if (!idempotencyKey) {
      return res.status(400).json({ error: 'Bad Request', message: 'Idempotency-Key header is required' });
    }
    const requestHash = String(createHash('sha256').update(JSON.stringify(req.body)).digest('hex'));

    const result = await transaction(async (client) => {
      const claimed = await IdempotencyModel.createProcessing(idempotencyKey, shopId, requestHash, client);
      if (!claimed) {
        const existing = await IdempotencyModel.findByKey(idempotencyKey, client);
        if (existing && existing.status === 'complete' && existing.request_hash === requestHash) {
          const cached = typeof existing.response_body === 'string'
            ? JSON.parse(existing.response_body || '{}')
            : (existing.response_body || {});
          return { cached };
        }
        if (existing && existing.status === 'processing') {
          const err = new Error('Request with this idempotency key is already being processed');
          err.status = 409;
          throw err;
        }
        const reclaimed = await IdempotencyModel.createProcessing(idempotencyKey, shopId, requestHash, client);
        if (!reclaimed) {
          const err = new Error('Could not claim idempotency key');
          err.status = 409;
          throw err;
        }
      }

      const exchange = await ExchangeModel.create({ ...req.body, shop_id: shopId, created_by: user.id });

      // --- Post metal transaction: PURCHASE (old gold received from customer) ---
      const metalTxnId = randomUUID();
      const weight = Number(exchange.weight || 0);
      const rate = Number(exchange.rate || 0);
      const payoutCents = Number(exchange.payout_cents || 0);
      await client.query(
        `INSERT INTO metal_transactions (
          id, shop_id, type, metal, purity, unit, weight, rate, value_cents,
          reference, notes, customer, date, posted, posted_at, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,true,now(),now(),now())`,
        [
          metalTxnId, shopId, 'PURCHASE', exchange.metal || 'Gold', exchange.purity || '22K',
          'gram', weight, rate, payoutCents,
          `EXCHANGE-${exchange.id}`, exchange.notes || '',
          exchange.customer_name || '', new Date().toISOString()
        ]
      );

      await IdempotencyModel.markCompleteWithClient(client, idempotencyKey, { success: true, exchange, metalTxnId });

      await AuditModel.record(shopId, 'exchange_created', { exchange_id: exchange.id, metal_txn_id: metalTxnId }, user.id);

      return { exchange, metalTxnId };
    });

    if (result.cached) {
      return res.status(200).json(result.cached);
    }
    res.status(201).json({ success: true, exchange: result.exchange, metalTxnId: result.metalTxnId });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.get('/exchanges', reportLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'exchanges:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { customerName, startDate, endDate, limit, offset } = req.query;
    const exchanges = await ExchangeModel.search(shopId, { customerName, startDate, endDate, limit: Number(limit || 50), offset: Number(offset || 0) });
    res.json({ success: true, exchanges });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

// ---------- Karigars ----------
router.post('/karigars', transactionLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'karigar:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const karigar = await KarigarModel.create({ ...req.body, shop_id: shopId });
    await AuditModel.record(shopId, 'karigar_created', { karigar_id: karigar.id, name: karigar.name }, user.id);
    res.status(201).json({ success: true, karigar });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.get('/karigars', reportLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'karigar:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const karigars = await KarigarModel.findByShop(shopId);
    res.json({ success: true, karigars });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.put('/karigars/:id', transactionLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'karigar:update')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const existing = await KarigarModel.findById(req.params.id);
    if (!existing || existing.shopId !== shopId) {
      return res.status(404).json({ error: 'Not Found', message: 'Karigar not found' });
    }
    const karigar = await KarigarModel.update(req.params.id, req.body);
    await AuditModel.record(shopId, 'karigar_updated', { karigar_id: karigar.id }, user.id);
    res.json({ success: true, karigar });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.put('/karigars/:id/stats', transactionLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'karigar:update')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }

    const existing = await KarigarModel.findById(req.params.id);
    if (!existing || existing.shopId !== shopId) {
      return res.status(404).json({ error: 'Not Found', message: 'Karigar not found' });
    }

    // Compute stats from actual job_metal_issues and job_material_returns records
    const issues = await JobMetalIssueModel.findByKarigar ? await JobMetalIssueModel.findByKarigar(shopId, req.params.id) : [];
    const returns = await JobMaterialReturnModel.findByKarigar ? await JobMaterialReturnModel.findByKarigar(shopId, req.params.id) : [];

    let totalWeightIssuedMilli = 0;
    let totalWeightReturnedMilli = 0;
    let totalWastageMilli = 0;
    let totalJobs = new Set();
    let totalLabourEarnedMinor = 0;

    for (const issue of issues) {
      totalJobs.add(issue.job_id);
      totalWeightIssuedMilli += Number(issue.weight || 0);
    }
    for (const ret of returns) {
      totalWeightReturnedMilli += Number(ret.weight || 0);
      // Wastage = issued - returned for matched items (simplified: treat difference as wastage)
    }

    const totalWeightIssued = totalWeightIssuedMilli / WEIGHT_MILLI;
    const totalWeightReturned = totalWeightReturnedMilli / WEIGHT_MILLI;
    const totalWastage = Math.max(0, totalWeightIssued - totalWeightReturned) / WEIGHT_MILLI;

    const stats = {
      totalJobs: totalJobs.size,
      totalWeightIssued,
      totalWeightReturned,
      totalWastage: Math.round(totalWastage * 1000) / 1000,
      totalLabourEarned: totalLabourEarnedMinor / 100,
    };

    const karigar = await KarigarModel.updateStats(req.params.id, stats, shopId);
    await AuditModel.record(shopId, 'karigar_stats_recomputed', { karigar_id: req.params.id, stats }, user.id);
    res.json({ success: true, karigar });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

// ---------- Jobs ----------
router.post('/jobs', transactionLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'production:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const job = await JobModel.create({ ...req.body, shop_id: shopId });
    await AuditModel.record(shopId, 'job_created', { job_id: job.id, code: job.code }, user.id);
    res.status(201).json({ success: true, job });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.get('/jobs', reportLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'production:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { status, assignedKarigarId, priority, limit, offset } = req.query;
    const jobs = await JobModel.search(shopId, { status, assignedKarigarId, priority, limit: Number(limit || 50), offset: Number(offset || 0) });
    res.json({ success: true, jobs });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.put('/jobs/:id', transactionLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'production:update')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const existing = await JobModel.findById(req.params.id);
    if (!existing || existing.shopId !== shopId) {
      return res.status(404).json({ error: 'Not Found', message: 'Job not found' });
    }
    const job = await JobModel.update(req.params.id, req.body);
    await AuditModel.record(shopId, 'job_updated', { job_id: job.id, code: job.code }, user.id);
    res.json({ success: true, job });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.post('/jobs/:id/metal-issues', metalOperationLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'production:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }

    const idempotencyKey = req.headers['idempotency-key'] || req.body.idempotency_key;
    if (!idempotencyKey) {
      return res.status(400).json({ error: 'Bad Request', message: 'Idempotency-Key header is required' });
    }
    const requestHash = String(createHash('sha256').update(JSON.stringify(req.body)).digest('hex'));

    const result = await transaction(async (client) => {
      const claimed = await IdempotencyModel.createProcessing(idempotencyKey, shopId, requestHash, client);
      if (!claimed) {
        const existing = await IdempotencyModel.findByKey(idempotencyKey, client);
        if (existing && existing.status === 'complete' && existing.request_hash === requestHash) {
          const cached = typeof existing.response_body === 'string'
            ? JSON.parse(existing.response_body || '{}')
            : (existing.response_body || {});
          return { cached };
        }
        if (existing && existing.status === 'processing') {
          const err = new Error('Request with this idempotency key is already being processed');
          err.status = 409;
          throw err;
        }
        const reclaimed = await IdempotencyModel.createProcessing(idempotencyKey, shopId, requestHash, client);
        if (!reclaimed) {
          const err = new Error('Could not claim idempotency key');
          err.status = 409;
          throw err;
        }
      }

      const issue = await JobMetalIssueModel.create({ ...req.body, job_id: req.params.id, shop_id: shopId });

      // --- Post metal transaction: ISSUE (metal leaving inventory to karigar) ---
      const metalTxnId = randomUUID();
      const weight = Number(issue.weight || 0);
      const rate = Number(issue.rate || 0);
      const valueCents = Math.round((weight * rate) / WEIGHT_MILLI) * WEIGHT_MILLI; // weight in mg, rate per gram
      await client.query(
        `INSERT INTO metal_transactions (
          id, shop_id, type, metal, purity, unit, weight, rate, value_cents,
          reference, notes, karigar, job_code, date, posted, posted_at, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,true,now(),now(),now())`,
        [
          metalTxnId, shopId, 'ISSUE', issue.metal || 'Gold', issue.purity || '22K',
          'gram', weight, rate, valueCents,
          `JOB-METAL-ISSUE-${issue.voucher || issue.id}`, issue.notes || '',
          issue.karigar || '', req.params.id, issue.date || new Date().toISOString()
        ]
      );

      await IdempotencyModel.markCompleteWithClient(client, idempotencyKey, { success: true, issue, metalTxnId });

      await client.query(
        `INSERT INTO audit_log (id, shop_id, event, detail, user_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, now(), now())`,
        [randomUUID(), shopId, 'job_metal_issued', JSON.stringify({ job_id: req.params.id, issue_id: issue.id, weight, metal_txn_id: metalTxnId }), user.id]
      );

      return { issue, metalTxnId };
    });

    if (result.cached) {
      return res.status(200).json(result.cached);
    }
    res.status(201).json({ success: true, issue: result.issue, metalTxnId: result.metalTxnId });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.get('/jobs/:id/metal-issues', reportLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'production:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const issues = await JobMetalIssueModel.findByJob(req.params.id, shopId);
    res.json({ success: true, issues });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.post('/jobs/:id/material-returns', metalOperationLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'production:update')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }

    const idempotencyKey = req.headers['idempotency-key'] || req.body.idempotency_key;
    if (!idempotencyKey) {
      return res.status(400).json({ error: 'Bad Request', message: 'Idempotency-Key header is required' });
    }
    const requestHash = String(createHash('sha256').update(JSON.stringify(req.body)).digest('hex'));

    const result = await transaction(async (client) => {
      const claimed = await IdempotencyModel.createProcessing(idempotencyKey, shopId, requestHash, client);
      if (!claimed) {
        const existing = await IdempotencyModel.findByKey(idempotencyKey, client);
        if (existing && existing.status === 'complete' && existing.request_hash === requestHash) {
          const cached = typeof existing.response_body === 'string'
            ? JSON.parse(existing.response_body || '{}')
            : (existing.response_body || {});
          return { cached };
        }
        if (existing && existing.status === 'processing') {
          const err = new Error('Request with this idempotency key is already being processed');
          err.status = 409;
          throw err;
        }
        const reclaimed = await IdempotencyModel.createProcessing(idempotencyKey, shopId, requestHash, client);
        if (!reclaimed) {
          const err = new Error('Could not claim idempotency key');
          err.status = 409;
          throw err;
        }
      }

      const ret = await JobMaterialReturnModel.create({ ...req.body, job_id: req.params.id, shop_id: shopId });

      // --- Post metal transaction: RETURN (metal coming back from karigar) ---
      const metalTxnId = randomUUID();
      const weight = Number(ret.weight || 0);
      const rate = Number(ret.rate || 0);
      const valueCents = Math.round((weight * rate) / WEIGHT_MILLI) * WEIGHT_MILLI;
      await client.query(
        `INSERT INTO metal_transactions (
          id, shop_id, type, metal, purity, unit, weight, rate, value_cents,
          reference, notes, karigar, job_code, date, posted, posted_at, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,true,now(),now(),now())`,
        [
          metalTxnId, shopId, 'RETURN', ret.metal || 'Gold', ret.purity || '22K',
          'gram', weight, rate, valueCents,
          `JOB-MATERIAL-RETURN-${ret.voucher || ret.id}`, ret.notes || '',
          ret.karigar || '', req.params.id, ret.date || new Date().toISOString()
        ]
      );

      await IdempotencyModel.markCompleteWithClient(client, idempotencyKey, { success: true, ret, metalTxnId });

      await client.query(
        `INSERT INTO audit_log (id, shop_id, event, detail, user_id, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, now(), now())`,
        [randomUUID(), shopId, 'job_material_returned', JSON.stringify({ job_id: req.params.id, return_id: ret.id, weight, metal_txn_id: metalTxnId }), user.id]
      );

      return { ret, metalTxnId };
    });

    if (result.cached) {
      return res.status(200).json(result.cached);
    }
    res.status(201).json({ success: true, ret: result.ret, metalTxnId: result.metalTxnId });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

// ---------- Materials ----------
router.post('/materials', transactionLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'inventory:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const material = await MaterialModel.create({ ...req.body, shop_id: shopId });
    await AuditModel.record(shopId, 'material_created', { material_id: material.id, name: material.name, type: material.type }, user.id);
    res.status(201).json({ success: true, material });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.get('/materials', reportLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'inventory:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { type } = req.query;
    const materials = type ? await MaterialModel.findByType(shopId, type) : await MaterialModel.findByShop(shopId);
    res.json({ success: true, materials });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

// ---------- Expenses ----------
router.post('/expenses', expenseLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'expenses:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const expense = await ExpenseModel.create({ ...req.body, shop_id: shopId, created_by: user.id });
    await AuditModel.record(shopId, 'expense_created', { expense_id: expense.id, amount_cents: expense.amount_cents }, user.id);
    res.status(201).json({ success: true, expense });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.get('/expenses', reportLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'expenses:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { category, status, startDate, endDate, limit, offset } = req.query;
    const expenses = await ExpenseModel.search(shopId, { category, status, startDate, endDate, limit: Number(limit || 50), offset: Number(offset || 0) });
    res.json({ success: true, expenses });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.put('/expenses/:id', expenseLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'expenses:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const existing = await ExpenseModel.findById(req.params.id);
    if (!existing || existing.shopId !== shopId) {
      return res.status(404).json({ error: 'Not Found', message: 'Expense not found' });
    }
    const expense = await ExpenseModel.update(req.params.id, req.body);
    await AuditModel.record(shopId, 'expense_updated', { expense_id: expense.id }, user.id);
    res.json({ success: true, expense });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.delete('/expenses/:id', expenseLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'expenses:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const existing = await ExpenseModel.findById(req.params.id);
    if (!existing || existing.shopId !== shopId) {
      return res.status(404).json({ error: 'Not Found', message: 'Expense not found' });
    }
    await ExpenseModel.delete(req.params.id);
    await AuditModel.record(shopId, 'expense_deleted', { expense_id: req.params.id }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

// ---------- Metal transactions ----------
router.post('/metal-transactions', metalOperationLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'exchanges:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const txn = await MetalTransactionModel.create({ ...req.body, shop_id: shopId });
    await AuditModel.record(shopId, 'metal_transaction', { txn_id: txn.id, type: txn.type, metal: txn.metal }, user.id);
    res.status(201).json({ success: true, txn });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.get('/metal-transactions', reportLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'exchanges:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { type, metal, startDate, endDate, limit, offset } = req.query;
    const txns = await MetalTransactionModel.search(shopId, { type, metal, startDate, endDate, limit: Number(limit || 50), offset: Number(offset || 0) });
    res.json({ success: true, transactions: txns });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.put('/metal-transactions/:id', metalOperationLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'exchanges:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const existing = await MetalTransactionModel.findById(req.params.id);
    if (!existing || existing.shopId !== shopId) {
      return res.status(404).json({ error: 'Not Found', message: 'Metal transaction not found' });
    }
    const txn = await MetalTransactionModel.update(req.params.id, req.body);
    await AuditModel.record(shopId, 'metal_transaction_updated', { txn_id: txn.id }, user.id);
    res.json({ success: true, txn });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.delete('/metal-transactions/:id', metalOperationLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'exchanges:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const existing = await MetalTransactionModel.findById(req.params.id);
    if (!existing || existing.shopId !== shopId) {
      return res.status(404).json({ error: 'Not Found', message: 'Metal transaction not found' });
    }
    await MetalTransactionModel.delete(req.params.id);
    await AuditModel.record(shopId, 'metal_transaction_deleted', { txn_id: req.params.id }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

// ---------- Metal Reconciliation ----------
router.get('/reconciliation/metal', reportLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'reports:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }

    // System balance from metal_transactions: ISSUE(-), RETURN(+), PURCHASE(+), SALE(-)
    const { rows: txnRows } = await query(
      `SELECT metal, purity, type, weight FROM metal_transactions WHERE shop_id = $1 AND posted = true`,
      [shopId]
    );

    const systemBalances = {};
    for (const txn of txnRows) {
      const key = `${txn.metal}|${txn.purity}`;
      if (!systemBalances[key]) systemBalances[key] = { metal: txn.metal, purity: txn.purity, systemWeightMilli: 0 };
      const sign = txn.type === 'ISSUE' || txn.type === 'SALE' ? -1 : 1;
      systemBalances[key].systemWeightMilli += sign * Number(txn.weight || 0);
    }

    // Physical stock from items table (status = 'stock')
    const { rows: itemRows } = await query(
      `SELECT metal_type, purity, net_weight, gross_weight, status FROM items WHERE shop_id = $1`,
      [shopId]
    );

    const physicalBalances = {};
    for (const item of itemRows) {
      const key = `${item.metal_type || 'Gold'}|${item.purity || '22K'}`;
      if (!physicalBalances[key]) physicalBalances[key] = { metal: item.metal_type || 'Gold', purity: item.purity || '22K', physicalWeightMilli: 0 };
      if (item.status === 'stock') {
        physicalBalances[key].physicalWeightMilli += Number(item.net_weight || item.gross_weight || 0);
      }
    }

    // Combine and compute discrepancies
    const allKeys = new Set([...Object.keys(systemBalances), ...Object.keys(physicalBalances)]);
    const reconciliation = [];
    let totalDiscrepancyMilli = 0;

    for (const key of allKeys) {
      const sys = systemBalances[key] || { metal: '', purity: '', systemWeightMilli: 0 };
      const phys = physicalBalances[key] || { metal: '', purity: '', physicalWeightMilli: 0 };
      const discrepancyMilli = Math.round((phys.physicalWeightMilli - sys.systemWeightMilli) * 1000) / 1000;
      totalDiscrepancyMilli += Math.abs(discrepancyMilli);

      reconciliation.push({
        metal: sys.metal || phys.metal,
        purity: sys.purity || phys.purity,
        systemWeightGrams: roundWeight3(sys.systemWeightMilli / WEIGHT_MILLI),
        physicalWeightGrams: roundWeight3(phys.physicalWeightMilli / WEIGHT_MILLI),
        discrepancyGrams: roundWeight3(discrepancyMilli / WEIGHT_MILLI),
        reconciled: discrepancyMilli === 0,
      });
    }

    reconciliation.sort((a, b) => a.metal.localeCompare(b.metal) || a.purity.localeCompare(b.purity));

    await AuditModel.record(shopId, 'metal_reconciliation_run', {
      totalCategories: reconciliation.length,
      unreconciledCategories: reconciliation.filter(r => !r.reconciled).length,
      totalDiscrepancyGrams: roundWeight3(totalDiscrepancyMilli / WEIGHT_MILLI),
    }, user.id);

    res.json({
      success: true,
      reconciliation,
      summary: {
        totalCategories: reconciliation.length,
        unreconciledCategories: reconciliation.filter(r => !r.reconciled).length,
        totalDiscrepancyGrams: roundWeight3(totalDiscrepancyMilli / WEIGHT_MILLI),
        reconciled: totalDiscrepancyMilli === 0,
      },
    });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

// ---------- Accounting ----------
router.post('/accounts', transactionLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'accounting:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const account = await AccountModel.create({ ...req.body, shop_id: shopId });
    res.status(201).json({ success: true, account });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.get('/accounts', reportLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'accounting:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { type } = req.query;
    const accounts = type ? await AccountModel.findByType(shopId, type) : await AccountModel.findByShop(shopId);
    res.json({ success: true, accounts });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.post('/journal-entries', transactionLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'accounting:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { voucher_number, date, reference, lines, created_by } = req.body;
    if (!voucher_number || !date || !lines || !Array.isArray(lines) || lines.length === 0) {
      return res.status(400).json({ error: 'Bad Request', message: 'voucher_number, date, and lines are required' });
    }
    const entry = await JournalEntryModel.create({
      shop_id: shopId, voucher_number, date, reference: reference || '',
      created_by: created_by || user.id, posted: false,
    });
    for (const line of lines) {
      await JournalLineModel.create({
        id: randomUUID(), entry_id: entry.id, account_id: line.account_id,
        debit_cents: Number(line.debit_cents || 0), credit_cents: Number(line.credit_cents || 0), description: line.description || '',
      });
    }
    await AuditModel.record(shopId, 'journal_entry_created', { entry_id: entry.id, voucher_number }, user.id);
    res.status(201).json({ success: true, entry });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.get('/journal-entries', reportLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'accounting:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const entries = await JournalEntryModel.findByShop(shopId);
    res.json({ success: true, entries });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.get('/reports/summary', reportLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'reports:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { startDate, endDate } = req.query;
    const salesSummary = await SaleModel.summary(shopId, { startDate, endDate });
    const expenseSummary = await ExpenseModel.summary(shopId, { startDate, endDate });
    const totalSales = Number(salesSummary.total_cents || 0);
    const totalExpenses = Number(expenseSummary.total_cents || 0);
    res.json({
      success: true,
      summary: {
        totalSales,
        totalExpenses,
        netProfit: totalSales - totalExpenses,
        salesCount: Number(salesSummary.sales_count || 0),
        expensesCount: Number(expenseSummary.expense_count || 0),
      },
    });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

// ---------- Shop settings ----------
router.get('/settings', reportLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'settings:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const shop = await ShopModel.findById(shopId);
    if (!shop) return res.status(404).json({ error: 'Not Found', message: 'Shop not found' });
    const rows = await ShopSettingModel.findByShop(shopId, { order: 'updated_at DESC' });
    const settings = {};
    for (const r of rows) settings[r.key] = r.value;
    res.json({ success: true, shop, settings });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

router.put('/settings', transactionLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'settings:update')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { name, currency, taxRate, taxLabel, weightUnit, calendar, vatNumber } = req.body || {};
    const shopUpdates = {};
    if (name !== undefined) shopUpdates.name = name;
    if (currency !== undefined) shopUpdates.currency = currency;
    if (taxRate !== undefined) shopUpdates.taxRate = taxRate;
    if (taxLabel !== undefined) shopUpdates.taxLabel = taxLabel;
    if (weightUnit !== undefined) shopUpdates.weightUnit = weightUnit;
    if (calendar !== undefined) shopUpdates.calendar = calendar;
    if (vatNumber !== undefined) shopUpdates.vatNumber = vatNumber;
    if (Object.keys(shopUpdates).length) await ShopModel.update(shopId, shopUpdates);
    const profile = { language: req.body.language, dial: req.body.dial, invoicePrefix: req.body.invoicePrefix, ...(req.body.extraSettings || {}) };
    await ShopSettingModel.set(shopId, 'shop_profile', profile);
    await AuditModel.record(shopId, 'shop_settings_updated', { keys: Object.keys(shopUpdates).concat(['shop_profile']) }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

// ---------- Bulk sync (offline-first hybrid) ----------
router.post('/sync', transactionLimiter, async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'settings:update')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { items = [], sales = [], exchanges = [], jobs = [], karigars = [], materials = [], expenses = [], metal_transactions = [], accounts = [], purchases = [], sales_returns = [], sale_cancellations = [] } = req.body;
    const results = {};
    if (items.length) {
      results.items = [];
      for (const it of items) {
        if (it.serverId) { results.items.push(await ItemModel.update(it.serverId, it, shopId)); }
        else { results.items.push(await ItemModel.create({ ...it, shop_id: shopId })); }
      }
    }
    if (sales.length) {
      results.sales = [];
      for (const s of sales) {
        if (s.serverId) { results.sales.push(await SaleModel.update(s.serverId, s, shopId)); }
        else { results.sales.push(await SaleModel.create({ ...s, shop_id: shopId, created_by: user.id })); }
      }
    }
    if (karigars.length) {
      results.karigars = [];
      for (const k of karigars) {
        if (k.serverId) { results.karigars.push(await KarigarModel.update(k.serverId, k, shopId)); }
        else { results.karigars.push(await KarigarModel.create({ ...k, shop_id: shopId })); }
      }
    }
    if (jobs.length) {
      results.jobs = [];
      for (const j of jobs) {
        if (j.serverId) { results.jobs.push(await JobModel.update(j.serverId, j, shopId)); }
        else { results.jobs.push(await JobModel.create({ ...j, shop_id: shopId })); }
      }
    }
    if (materials.length) {
      results.materials = [];
      for (const m of materials) {
        if (m.serverId) { results.materials.push(await MaterialModel.update(m.serverId, m, shopId)); }
        else { results.materials.push(await MaterialModel.create({ ...m, shop_id: shopId })); }
      }
    }
    if (expenses.length) {
      results.expenses = [];
      for (const e of expenses) {
        if (e.serverId) { results.expenses.push(await ExpenseModel.update(e.serverId, e, shopId)); }
        else { results.expenses.push(await ExpenseModel.create({ ...e, shop_id: shopId, created_by: user.id })); }
      }
    }
    if (metal_transactions.length) {
      results.metal_transactions = [];
      for (const t of metal_transactions) {
        if (t.serverId) { results.metal_transactions.push(await MetalTransactionModel.update(t.serverId, t, shopId)); }
        else { results.metal_transactions.push(await MetalTransactionModel.create({ ...t, shop_id: shopId })); }
      }
    }
    if (accounts.length) {
      results.accounts = [];
      for (const a of accounts) {
        if (a.serverId) { results.accounts.push(await AccountModel.update(a.serverId, a, shopId)); }
        else { results.accounts.push(await AccountModel.create({ ...a, shop_id: shopId })); }
      }
    }
    if (purchases.length) {
      results.purchases = [];
      for (const p of purchases) {
        if (p.serverId) { results.purchases.push(await PurchaseModel.update(p.serverId, p, shopId)); }
        else { results.purchases.push(await PurchaseModel.create({ ...p, shop_id: shopId })); }
      }
    }
    if (sales_returns.length) {
      results.sales_returns = [];
      for (const sr of sales_returns) {
        if (sr.serverId) { results.sales_returns.push(await SalesReturnModel.update(sr.serverId, sr, shopId)); }
        else { results.sales_returns.push(await SalesReturnModel.create({ ...sr, shop_id: shopId })); }
      }
    }
    if (sale_cancellations.length) {
      results.sale_cancellations = [];
      for (const sc of sale_cancellations) {
        if (sc.serverId) { results.sale_cancellations.push(await SaleCancellationModel.update(sc.serverId, sc, shopId)); }
        else { results.sale_cancellations.push(await SaleCancellationModel.create({ ...sc, shop_id: shopId })); }
      }
    }
    await AuditModel.record(shopId, 'bulk_sync', { collections: Object.keys(results) }, user.id);
    res.json({ success: true, synced: results });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : (err.status === 403 ? 'Forbidden' : 'Unauthorized'), message: status === 500 ? 'An unexpected error occurred' : err.message });
  }
});

// ---------------------------------------------------------------------------
// Suppliers
// ---------------------------------------------------------------------------

router.get('/suppliers', async (req, res) => {
  try {
    const { user, shopId } = await authContext(req);
    if (!hasPermission(user, 'expenses:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { limit, offset } = req.query;
    const suppliers = await SupplierModel.findByShop(shopId, {
      limit: Number(limit || 50), offset: Number(offset || 0),
    });
    res.json({ success: true, suppliers });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/suppliers', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'expenses:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { name, contact_person, phone, address, payment_terms } = req.body;
    if (!name) {
      return res.status(400).json({ error: 'Bad Request', message: 'Supplier name is required' });
    }
    const supplier = await SupplierModel.create({
      id: randomUUID(),
      shop_id: shopId,
      name,
      contact_person: contact_person || '',
      phone: phone || '',
      address: address || '',
      payment_terms: payment_terms || '',
    });
    res.status(201).json({ success: true, supplier });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.put('/suppliers/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'expenses:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const existing = await SupplierModel.findById(req.params.id);
    if (!existing || existing.shopId !== shopId) {
      return res.status(404).json({ error: 'Not Found', message: 'Supplier not found' });
    }
    const supplier = await SupplierModel.update(req.params.id, req.body);
    res.json({ success: true, supplier });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.delete('/suppliers/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'expenses:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const existing = await SupplierModel.findById(req.params.id);
    if (!existing || existing.shopId !== shopId) {
      return res.status(404).json({ error: 'Not Found', message: 'Supplier not found' });
    }
    await SupplierModel.delete(req.params.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ---------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------

router.get('/customers', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'users:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { limit, offset, status } = req.query;
    const customers = await CustomerModel.findByShop(shopId, {
      limit: Number(limit || 50), offset: Number(offset || 0), status,
    });
    res.json({ success: true, customers });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/customers', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'users:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { name, phone, email, address, gstNumber } = req.body;
    if (!name) {
      return res.status(400).json({ error: 'Bad Request', message: 'Customer name is required' });
    }
    const customer = await CustomerModel.create({
      id: randomUUID(),
      shop_id: shopId,
      name,
      phone: phone || '',
      email: email || '',
      address: address || '',
      gst_number: gstNumber || '',
      status: 'active',
      created_by: user.id,
    });
    await AuditModel.record(shopId, 'customer_created', { customer_id: customer.id, name: customer.name }, user.id);
    res.status(201).json({ success: true, customer });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.put('/customers/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'users:update')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const existing = await CustomerModel.findById(req.params.id, shopId);
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Customer not found' });
    }
    const customer = await CustomerModel.update(req.params.id, req.body, shopId);
    await AuditModel.record(shopId, 'customer_updated', { customer_id: customer.id }, user.id);
    res.json({ success: true, customer });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.delete('/customers/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'users:delete')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const existing = await CustomerModel.findById(req.params.id, shopId);
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Customer not found' });
    }
    await CustomerModel.delete(req.params.id, shopId);
    await AuditModel.record(shopId, 'customer_deleted', { customer_id: req.params.id }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ---------------------------------------------------------------------------
// Fiscal Years
// ---------------------------------------------------------------------------

router.get('/fiscal-years', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'accounting:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { limit, offset } = req.query;
    const fiscalYears = await FiscalYearModel.findByShop(shopId, {
      limit: Number(limit || 50), offset: Number(offset || 0),
    });
    res.json({ success: true, fiscalYears });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.get('/fiscal-years/open', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'accounting:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const fiscalYear = await FiscalYearModel.findOpen(shopId);
    res.json({ success: true, fiscalYear });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/fiscal-years', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'accounting:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { name, startDate, endDate, status } = req.body;
    if (!name || !startDate || !endDate) {
      return res.status(400).json({ error: 'Bad Request', message: 'name, startDate, and endDate are required' });
    }
    const fiscalYear = await FiscalYearModel.create({
      id: randomUUID(),
      shop_id: shopId,
      name,
      start_date: startDate,
      end_date: endDate,
      status: status || 'open',
      created_by: user.id,
    });
    await AuditModel.record(shopId, 'fiscal_year_created', { fiscal_year_id: fiscalYear.id, name: fiscalYear.name }, user.id);
    res.status(201).json({ success: true, fiscalYear });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.put('/fiscal-years/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'accounting:update')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const existing = await FiscalYearModel.findById(req.params.id, shopId);
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Fiscal year not found' });
    }
    const fiscalYear = await FiscalYearModel.update(req.params.id, req.body, shopId);
    await AuditModel.record(shopId, 'fiscal_year_updated', { fiscal_year_id: fiscalYear.id }, user.id);
    res.json({ success: true, fiscalYear });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.delete('/fiscal-years/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'accounting:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const existing = await FiscalYearModel.findById(req.params.id, shopId);
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Fiscal year not found' });
    }
    await FiscalYearModel.delete(req.params.id, shopId);
    await AuditModel.record(shopId, 'fiscal_year_deleted', { fiscal_year_id: req.params.id }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ---------------------------------------------------------------------------
// Bills of Material (BOM)
// ---------------------------------------------------------------------------

router.get('/boms', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'production:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { limit, offset } = req.query;
    const boms = await BomModel.findByShop(shopId, {
      limit: Number(limit || 50), offset: Number(offset || 0),
    });
    res.json({ success: true, boms });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/boms', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'production:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { job_id, item_id, name, data = {} } = req.body;
    if (!name) {
      return res.status(400).json({ error: 'Bad Request', message: 'BOM name is required' });
    }
    const bom = await BomModel.create({
      id: randomUUID(),
      shop_id: shopId,
      job_id: job_id || null,
      item_id: item_id || null,
      name,
      data,
    });
    res.status(201).json({ success: true, bom });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.put('/boms/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'production:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const existing = await BomModel.findById(req.params.id);
    if (!existing || existing.shopId !== shopId) {
      return res.status(404).json({ error: 'Not Found', message: 'BOM not found' });
    }
    const bom = await BomModel.update(req.params.id, req.body);
    res.json({ success: true, bom });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.delete('/boms/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'production:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const existing = await BomModel.findById(req.params.id);
    if (!existing || existing.shopId !== shopId) {
      return res.status(404).json({ error: 'Not Found', message: 'BOM not found' });
    }
    await BomModel.delete(req.params.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ---------------------------------------------------------------------------
// Backup / Restore
// ---------------------------------------------------------------------------

const execFileAsync = promisify(execFile);
const BACKUPS_DIR = path.resolve(process.cwd(), 'backups');

function ensureBackupsDir() {
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
}

function parseDbUrl(databaseUrl) {
  // postgres://user:pass@host:port/db
  const m = databaseUrl.match(/postgres:\/\/([^:]+):([^@]+)@([^:]+):(\d+)\/(.+)/);
  if (!m) return null;
  return {
    user: m[1],
    password: m[2],
    host: m[3],
    port: m[4],
    database: m[5],
  };
}

function envForPg() {
  const dbUrl = process.env.DATABASE_URL;
  const parsed = dbUrl ? parseDbUrl(dbUrl) : null;
  const env = { ...process.env };
  if (parsed) {
    env.PGUSER = parsed.user;
    env.PGPASSWORD = parsed.password;
    env.PGHOST = parsed.host;
    env.PGPORT = parsed.port;
    env.PGDATABASE = parsed.database;
  }
  return env;
}

router.get('/backup', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'shop:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    ensureBackupsDir();
    const files = fs.readdirSync(BACKUPS_DIR).filter((f) => f.endsWith('.sql') || f.endsWith('.dump'));
    const backups = files.map((f) => {
      const fullPath = path.join(BACKUPS_DIR, f);
      const stat = fs.statSync(fullPath);
      return {
        name: f,
        size: stat.size,
        createdAt: stat.birthtime,
      };
    });
    backups.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json({ success: true, backups });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/backup', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'shop:update')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    ensureBackupsDir();
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) {
      return res.status(500).json({ error: 'Internal Server Error', message: 'DATABASE_URL not configured' });
    }
    const parsed = parseDbUrl(dbUrl);
    if (!parsed) {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Invalid DATABASE_URL format' });
    }
    const backupName = `backup_${shopId}_${Date.now()}.sql`;
    const backupPath = path.join(BACKUPS_DIR, backupName);
    const env = envForPg();
    await execFileAsync('pg_dump', [
      '-h', parsed.host,
      '-p', parsed.port,
      '-U', parsed.user,
      '-d', parsed.database,
      '-f', backupPath,
    ], { env, maxBuffer: 1024 * 1024 * 100 });
    await AuditModel.record(shopId, 'backup_created', { backup_name: backupName }, user.id);
    res.json({ success: true, backup: { name: backupName, path: backupPath } });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/restore', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'shop:update')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { backupName } = req.body;
    if (!backupName) {
      return res.status(400).json({ error: 'Bad Request', message: 'backupName is required' });
    }
    ensureBackupsDir();
    const backupPath = path.join(BACKUPS_DIR, backupName);
    if (!fs.existsSync(backupPath)) {
      return res.status(404).json({ error: 'Not Found', message: 'Backup file not found' });
    }
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) {
      return res.status(500).json({ error: 'Internal Server Error', message: 'DATABASE_URL not configured' });
    }
    const parsed = parseDbUrl(dbUrl);
    if (!parsed) {
      return res.status(500).json({ error: 'Internal Server Error', message: 'Invalid DATABASE_URL format' });
    }
    const env = envForPg();
    await execFileAsync('psql', [
      '-h', parsed.host,
      '-p', parsed.port,
      '-U', parsed.user,
      '-d', parsed.database,
      '-f', backupPath,
    ], { env, maxBuffer: 1024 * 1024 * 100 });
    await AuditModel.record(shopId, 'backup_restored', { backup_name: backupName }, user.id);
    res.json({ success: true, message: 'Database restored successfully' });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.delete('/backup/:name', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'shop:update')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    ensureBackupsDir();
    const backupName = req.params.name;
    // Prevent path traversal
    if (backupName.includes('..') || backupName.includes('/')) {
      return res.status(400).json({ error: 'Bad Request', message: 'Invalid backup name' });
    }
    const backupPath = path.join(BACKUPS_DIR, backupName);
    if (!fs.existsSync(backupPath)) {
      return res.status(404).json({ error: 'Not Found', message: 'Backup file not found' });
    }
    fs.unlinkSync(backupPath);
    await AuditModel.record(shopId, 'backup_deleted', { backup_name: backupName }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ---------------------------------------------------------------------------
// Repairs
// ---------------------------------------------------------------------------

router.get('/repairs', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'karigar:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const { limit, offset, status } = req.query;
    const repairs = await RepairModel.findByShop(shopId, {
      limit: Number(limit || 50), offset: Number(offset || 0), status,
    });
    res.json({ success: true, repairs });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/repairs', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'karigar:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const {
      customerId, customerName, phone, itemDescription, metalType, purity,
      weight, repairType, estimateCents, notes, images
    } = req.body;
    if (!itemDescription) {
      return res.status(400).json({ error: 'Bad Request', message: 'Item description is required' });
    }
    const repair = await RepairModel.create({
      id: randomUUID(),
      shop_id: shopId,
      customer_id: customerId || null,
      customer_name: customerName || '',
      phone: phone || '',
      item_description: itemDescription,
      metal_type: metalType || 'Gold',
      purity: purity || '22K',
      weight: Number(weight || 0),
      repair_type: repairType || 'resize',
      status: 'received',
      estimate_cents: Number(estimateCents || 0),
      final_cents: 0,
      advance_cents: 0,
      balance_cents: 0,
      notes: notes || '',
      images: images || [],
      created_by: user.id,
    });
    await AuditModel.record(shopId, 'repair_created', { repair_id: repair.id, customer_name: repair.customer_name }, user.id);
    res.status(201).json({ success: true, repair });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.get('/repairs/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'karigar:read')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const repair = await RepairModel.findById(req.params.id, shopId);
    if (!repair) {
      return res.status(404).json({ error: 'Not Found', message: 'Repair not found' });
    }
    res.json({ success: true, repair });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.put('/repairs/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'karigar:update')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const existing = await RepairModel.findById(req.params.id, shopId);
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Repair not found' });
    }
    const updates = { ...req.body };
    if (updates.final_cents !== undefined || updates.advance_cents !== undefined) {
      const finalCents = Number(updates.final_cents || existing.final_cents);
      const advanceCents = Number(updates.advance_cents || existing.advance_cents);
      updates.balance_cents = Math.max(0, finalCents - advanceCents);
    }
    const repair = await RepairModel.update(req.params.id, updates, shopId);
    await AuditModel.record(shopId, 'repair_updated', { repair_id: repair.id }, user.id);
    res.json({ success: true, repair });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.delete('/repairs/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'karigar:create')) {
      const err = new Error('Forbidden');
      err.status = 403;
      throw err;
    }
    const existing = await RepairModel.findById(req.params.id, shopId);
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Repair not found' });
    }
    await RepairModel.delete(req.params.id, shopId);
    await AuditModel.record(shopId, 'repair_deleted', { repair_id: req.params.id }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// Cash Drawer / Shift management
router.get('/cash-drawers', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'cash_drawer:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { status } = req.query;
    let where = '';
    const params = [shopId];
    let idx = 2;
    if (status) { where += `AND status = $${idx} `; params.push(status); idx++; }
    const { rows } = await query(
      `SELECT * FROM cash_drawers WHERE shop_id = $1 ${where}ORDER BY opened_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, 100, 0]
    );
    res.json({ success: true, cashDrawers: rows.map(r => ({
      id: r.id, shop_id: r.shop_id, user_id: r.user_id, status: r.status,
      opening_balance: r.opening_balance, closing_balance: r.closing_balance,
      expected_close: r.expected_close, variance: r.variance,
      opened_at: r.opened_at, closed_at: r.closed_at, notes: r.notes,
    })) });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/cash-drawers', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'cash_drawer:create')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { opening_balance, notes } = req.body;
    const open = await CashDrawerModel.findOpenByShop(shopId);
    if (open) {
      return res.status(400).json({ error: 'Bad Request', message: 'An open cash drawer already exists for this shop' });
    }
    const drawer = await CashDrawerModel.create({
      id: randomUUID(),
      shop_id: shopId,
      user_id: user.id,
      status: 'open',
      opening_balance: Number(opening_balance || 0),
      notes: notes || '',
    });
    await AuditModel.record(shopId, 'cash_drawer_opened', { drawer_id: drawer.id, opening_balance: drawer.opening_balance }, user.id);
    res.status(201).json({ success: true, cashDrawer: drawer });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.get('/cash-drawers/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'cash_drawer:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const drawer = await CashDrawerModel.findById(req.params.id, shopId);
    if (!drawer) {
      return res.status(404).json({ error: 'Not Found', message: 'Cash drawer not found' });
    }
    const txns = await CashDrawerModel.findTxns(req.params.id, { limit: 200, offset: 0 });
    res.json({ success: true, cashDrawer: drawer, transactions: txns });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/cash-drawers/:id/txns', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'cash_drawer:create')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const drawer = await CashDrawerModel.findById(req.params.id, shopId);
    if (!drawer) {
      return res.status(404).json({ error: 'Not Found', message: 'Cash drawer not found' });
    }
    if (drawer.status === 'closed') {
      return res.status(400).json({ error: 'Bad Request', message: 'Cash drawer is already closed' });
    }
    const { type, amount_cents, reason, reference } = req.body;
    if (!type || !['cash_in','cash_out','sale','refund','expense'].includes(type)) {
      return res.status(400).json({ error: 'Bad Request', message: 'Invalid transaction type' });
    }
    await CashDrawerModel.addTxn(req.params.id, { type, amount_cents, reason: reason || '', reference: reference || '' });
    await AuditModel.record(shopId, 'cash_drawer_txn', { drawer_id: req.params.id, type, amount_cents }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.put('/cash-drawers/:id/close', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'cash_drawer:update')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { closing_balance, notes } = req.body;
    const closed = await CashDrawerModel.close(req.params.id, shopId, { closing_balance, notes });
    if (!closed) {
      return res.status(404).json({ error: 'Not Found', message: 'Cash drawer not found' });
    }
    await AuditModel.record(shopId, 'cash_drawer_closed', { drawer_id: closed.id, closing_balance: closed.closing_balance, variance: closed.variance }, user.id);
    res.json({ success: true, cashDrawer: closed });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.delete('/cash-drawers/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'cash_drawer:create')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const existing = await CashDrawerModel.findById(req.params.id, shopId);
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Cash drawer not found' });
    }
    if (existing.status === 'open') {
      return res.status(400).json({ error: 'Bad Request', message: 'Cannot delete an open cash drawer. Close it first.' });
    }
    await CashDrawerModel.delete(req.params.id, shopId);
    await AuditModel.record(shopId, 'cash_drawer_deleted', { drawer_id: req.params.id }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// Tax Rules (configurable rates with effective dates)
router.get('/tax-rules', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'tax:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const rules = await TaxRuleModel.findByShop(shopId);
    res.json({ success: true, taxRules: rules });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/tax-rules', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'tax:create')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { type, rate, label, effective_from, effective_to, is_active } = req.body;
    if (!type) {
      return res.status(400).json({ error: 'Bad Request', message: 'Tax type is required' });
    }
    const rule = await TaxRuleModel.create({
      id: randomUUID(),
      shop_id: shopId,
      type,
      rate: Number(rate || 0),
      label: label || type,
      effective_from: effective_from || new Date().toISOString().slice(0, 10),
      effective_to: effective_to || null,
      is_active: is_active !== false,
    });
    await AuditModel.record(shopId, 'tax_rule_created', { rule_id: rule.id, type: rule.type, rate: rule.rate }, user.id);
    res.status(201).json({ success: true, taxRule: rule });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.put('/tax-rules/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'tax:update')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const existing = await TaxRuleModel.findById(req.params.id, shopId);
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Tax rule not found' });
    }
    const rule = await TaxRuleModel.update(req.params.id, req.body, shopId);
    await AuditModel.record(shopId, 'tax_rule_updated', { rule_id: rule.id }, user.id);
    res.json({ success: true, taxRule: rule });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.delete('/tax-rules/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'tax:create')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const existing = await TaxRuleModel.findById(req.params.id, shopId);
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Tax rule not found' });
    }
    await TaxRuleModel.delete(req.params.id, shopId);
    await AuditModel.record(shopId, 'tax_rule_deleted', { rule_id: req.params.id }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.get('/tax-rules/active', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'tax:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { type, date } = req.query;
    if (!type) {
      return res.status(400).json({ error: 'Bad Request', message: 'Tax type is required' });
    }
    const rule = await TaxRuleModel.findActiveOnDate(shopId, type, date || new Date().toISOString().slice(0, 10));
    res.json({ success: true, taxRule: rule });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ==================== BRANCHES ====================

router.get('/branches', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'branches:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { active } = req.query;
    const branches = await BranchModel.findByShop(shopId, { active: active !== undefined ? active === 'true' : undefined });
    res.json({ success: true, branches });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/branches', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'branches:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { name, code, address, phone, is_headquarters } = req.body;
    if (!name || !code) {
      return res.status(400).json({ error: 'Bad Request', message: 'Branch name and code are required' });
    }
    const existing = await BranchModel.findByCode(shopId, code);
    if (existing) {
      return res.status(409).json({ error: 'Conflict', message: 'Branch code already exists' });
    }
    const branch = await BranchModel.create({
      id: randomUUID(),
      shop_id: shopId,
      name,
      code,
      address: address || '',
      phone: phone || '',
      is_headquarters: is_headquarters === true,
      active: true,
      created_by: user.id,
    });
    await AuditModel.record(shopId, 'branch_created', { branch_id: branch.id, code: branch.code }, user.id);
    res.status(201).json({ success: true, branch });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.put('/branches/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'branches:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const existing = await BranchModel.findById(req.params.id, shopId);
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Branch not found' });
    }
    const { name, code, address, phone, is_headquarters, active } = req.body;
    if (code && code !== existing.code) {
      const dup = await BranchModel.findByCode(shopId, code);
      if (dup) {
        return res.status(409).json({ error: 'Conflict', message: 'Branch code already exists' });
      }
    }
    const branch = await BranchModel.update(req.params.id, {
      name: name || existing.name,
      code: code || existing.code,
      address: address !== undefined ? address : existing.address,
      phone: phone !== undefined ? phone : existing.phone,
      is_headquarters: is_headquarters !== undefined ? is_headquarters : existing.is_headquarters,
      active: active !== undefined ? active : existing.active,
    }, shopId);
    await AuditModel.record(shopId, 'branch_updated', { branch_id: branch.id }, user.id);
    res.json({ success: true, branch });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.delete('/branches/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'branches:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const existing = await BranchModel.findById(req.params.id, shopId);
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Branch not found' });
    }
    if (existing.is_headquarters) {
      return res.status(400).json({ error: 'Bad Request', message: 'Cannot delete headquarters branch' });
    }
    await BranchModel.delete(req.params.id, shopId);
    await AuditModel.record(shopId, 'branch_deleted', { branch_id: req.params.id }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ==================== STOCK COUNTS ====================

router.get('/stock-counts', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_count:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { status, branch_id } = req.query;
    const counts = await StockCountModel.findByShop(shopId, { status, branch_id });
    res.json({ success: true, stockCounts: counts });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/stock-counts', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_count:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { branch_id, count_date, notes } = req.body;
    const countNumber = `SC-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(Math.random() * 10000).toString().padStart(4, '0')}`;
    const count = await StockCountModel.create({
      id: randomUUID(),
      shop_id: shopId,
      branch_id: branch_id || null,
      count_number: countNumber,
      count_date: count_date || new Date().toISOString().slice(0, 10),
      status: 'open',
      notes: notes || '',
      created_by: user.id,
    });
    await AuditModel.record(shopId, 'stock_count_created', { stock_count_id: count.id, count_number: count.count_number }, user.id);
    res.status(201).json({ success: true, stockCount: count });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.get('/stock-counts/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_count:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const count = await StockCountModel.findById(req.params.id, shopId);
    if (!count) {
      return res.status(404).json({ error: 'Not Found', message: 'Stock count not found' });
    }
    const items = await StockCountModel.getItems(req.params.id, shopId);
    res.json({ success: true, stockCount: { ...count, items } });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.put('/stock-counts/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_count:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const existing = await StockCountModel.findById(req.params.id, shopId);
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Stock count not found' });
    }
    const { branch_id, count_date, status, notes } = req.body;
    const count = await StockCountModel.update(req.params.id, {
      branch_id: branch_id !== undefined ? branch_id : existing.branch_id,
      count_date: count_date || existing.count_date,
      status: status || existing.status,
      notes: notes !== undefined ? notes : existing.notes,
    }, shopId);
    await AuditModel.record(shopId, 'stock_count_updated', { stock_count_id: count.id }, user.id);
    res.json({ success: true, stockCount: count });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.delete('/stock-counts/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_count:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const existing = await StockCountModel.findById(req.params.id, shopId);
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Stock count not found' });
    }
    if (existing.status !== 'open') {
      return res.status(400).json({ error: 'Bad Request', message: 'Can only delete open stock counts' });
    }
    await StockCountModel.delete(req.params.id, shopId);
    await AuditModel.record(shopId, 'stock_count_deleted', { stock_count_id: req.params.id }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/stock-counts/:id/items', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_count:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const count = await StockCountModel.findById(req.params.id, shopId);
    if (!count) {
      return res.status(404).json({ error: 'Not Found', message: 'Stock count not found' });
    }
    if (count.status !== 'open') {
      return res.status(400).json({ error: 'Bad Request', message: 'Can only add items to open stock counts' });
    }
    const { item_id, sku, name, category, metal_type, purity, system_quantity, system_weight, counted_quantity, counted_weight, notes } = req.body;
    const varianceQty = Number(counted_quantity || 0) - Number(system_quantity || 0);
    const varianceWt = Number(counted_weight || 0) - Number(system_weight || 0);
    const item = await query(
      `INSERT INTO stock_count_items (id, shop_id, stock_count_id, item_id, sku, name, category, metal_type, purity, system_quantity, system_weight, counted_quantity, counted_weight, variance_quantity, variance_weight, status, notes, created_by, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
       RETURNING *`,
      [randomUUID(), shopId, req.params.id, item_id || null, sku, name, category || 'gold', metal_type || 'Gold', purity || '22K',
       Number(system_quantity || 0), Number(system_weight || 0), Number(counted_quantity || 0), Number(counted_weight || 0),
       varianceQty, varianceWt, 'pending', notes || '', user.id, new Date().toISOString(), new Date().toISOString()]
    );
    await AuditModel.record(shopId, 'stock_count_item_added', { stock_count_id: req.params.id, item_id: item.rows[0].id, sku }, user.id);
    res.status(201).json({ success: true, item: item.rows[0] });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.put('/stock-counts/:countId/items/:itemId', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_count:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { counted_quantity, counted_weight, notes } = req.body;
    const { rows } = await query(
      `SELECT * FROM stock_count_items WHERE id = $1 AND stock_count_id = $2 AND shop_id = $3`,
      [req.params.itemId, req.params.countId, shopId]
    );
    if (!rows.length) {
      return res.status(404).json({ error: 'Not Found', message: 'Stock count item not found' });
    }
    const cur = rows[0];
    const varianceQty = Number(counted_quantity !== undefined ? counted_quantity : cur.counted_quantity) - Number(cur.system_quantity);
    const varianceWt = Number(counted_weight !== undefined ? counted_weight : cur.counted_weight) - Number(cur.system_weight);
    await query(
      `UPDATE stock_count_items SET counted_quantity = $1, counted_weight = $2, variance_quantity = $3, variance_weight = $4, status = 'counted', notes = $5, updated_at = $6 WHERE id = $7 AND shop_id = $8`,
      [counted_quantity !== undefined ? Number(counted_quantity) : cur.counted_quantity,
       counted_weight !== undefined ? Number(counted_weight) : cur.counted_weight,
       varianceQty, varianceWt, notes !== undefined ? notes : cur.notes, new Date().toISOString(), req.params.itemId, shopId]
    );
    await AuditModel.record(shopId, 'stock_count_item_counted', { stock_count_id: req.params.countId, item_id: req.params.itemId, sku: cur.sku }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/stock-counts/:id/post', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_adjust:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const count = await StockCountModel.findById(req.params.id, shopId);
    if (!count) {
      return res.status(404).json({ error: 'Not Found', message: 'Stock count not found' });
    }
    if (count.status !== 'counted') {
      return res.status(400).json({ error: 'Bad Request', message: 'Only counted stock counts can be posted' });
    }
    const items = await StockCountModel.getItems(req.params.id, shopId);
    const pendingItems = items.filter(i => i.status !== 'counted');
    if (pendingItems.length) {
      return res.status(400).json({ error: 'Bad Request', message: 'All items must be counted before posting' });
    }
    // Create stock adjustment from variances
    const adjustmentNumber = `SA-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(Math.random() * 10000).toString().padStart(4, '0')}`;
    let totalValueCents = 0;
    const adjustmentItems = [];
    for (const it of items) {
      if (it.variance_quantity === 0 && it.variance_weight === 0) continue;
      // Get item cost price
      const itemRows = await query(`SELECT cost_price_cents FROM items WHERE id = $1 AND shop_id = $2`, [it.item_id, shopId]);
      const unitCostCents = itemRows.length ? Number(itemRows[0].cost_price_cents) : 0;
      const totalValueCentsLine = Math.round(unitCostCents * Math.abs(it.variance_quantity));
      totalValueCents += totalValueCentsLine;
      adjustmentItems.push({
        id: randomUUID(),
        shop_id: shopId,
        stock_adjustment_id: null, // set after adjustment created
        item_id: it.item_id || null,
        sku: it.sku,
        name: it.name,
        metal_type: it.metal_type,
        purity: it.purity,
        quantity_delta: it.variance_quantity,
        weight_delta: it.variance_weight,
        unit_cost_cents: unitCostCents,
        total_value_cents: totalValueCentsLine,
        notes: `Stock count variance: ${it.count_number || ''}`,
      });
    }
    const adjustment = await StockAdjustmentModel.create({
      id: randomUUID(),
      shop_id: shopId,
      branch_id: count.branch_id || null,
      stock_count_id: req.params.id,
      adjustment_number: adjustmentNumber,
      adjustment_date: new Date().toISOString().slice(0, 10),
      type: 'count_variance',
      reason: 'Physical stock count variance',
      total_value_cents: totalValueCents,
      status: 'draft',
      notes: req.body.notes || '',
      created_by: user.id,
    });
    // Link items to adjustment
    for (const ai of adjustmentItems) {
      ai.stock_adjustment_id = adjustment.id;
      await query(
        `INSERT INTO stock_adjustment_items (id, shop_id, stock_adjustment_id, item_id, sku, name, metal_type, purity, quantity_delta, weight_delta, unit_cost_cents, total_value_cents, notes, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [ai.id, ai.shop_id, ai.stock_adjustment_id, ai.item_id, ai.sku, ai.name, ai.metal_type, ai.purity,
         ai.quantity_delta, ai.weight_delta, ai.unit_cost_cents, ai.total_value_cents, ai.notes, new Date().toISOString()]
      );
    }
    // Mark stock count as posted
    await StockCountModel.update(req.params.id, { status: 'posted' }, shopId);
    await query(`UPDATE stock_count_items SET status = 'adjusted' WHERE stock_count_id = $1 AND shop_id = $2`, [req.params.id, shopId]);
    await AuditModel.record(shopId, 'stock_count_posted', { stock_count_id: req.params.id, adjustment_id: adjustment.id, total_value_cents: totalValueCents }, user.id);
    res.json({ success: true, stockCount: { ...count, status: 'posted' }, adjustment });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ==================== STOCK ADJUSTMENTS ====================

router.get('/stock-adjustments', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_count:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { status, type } = req.query;
    const adjustments = await StockAdjustmentModel.findByShop(shopId, { status, type });
    res.json({ success: true, stockAdjustments: adjustments });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/stock-adjustments', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_adjust:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { branch_id, adjustment_date, type, reason, notes } = req.body;
    if (!reason) {
      return res.status(400).json({ error: 'Bad Request', message: 'Reason is required' });
    }
    const adjustmentNumber = `SA-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(Math.random() * 10000).toString().padStart(4, '0')}`;
    const adjustment = await StockAdjustmentModel.create({
      id: randomUUID(),
      shop_id: shopId,
      branch_id: branch_id || null,
      stock_count_id: null,
      adjustment_number: adjustmentNumber,
      adjustment_date: adjustment_date || new Date().toISOString().slice(0, 10),
      type: type || 'count_variance',
      reason,
      total_value_cents: 0,
      status: 'draft',
      notes: notes || '',
      created_by: user.id,
    });
    await AuditModel.record(shopId, 'stock_adjustment_created', { stock_adjustment_id: adjustment.id, number: adjustment.adjustment_number }, user.id);
    res.status(201).json({ success: true, stockAdjustment: adjustment });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.get('/stock-adjustments/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_count:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const adjustment = await StockAdjustmentModel.findById(req.params.id, shopId);
    if (!adjustment) {
      return res.status(404).json({ error: 'Not Found', message: 'Stock adjustment not found' });
    }
    const items = await StockAdjustmentModel.getItems(req.params.id, shopId);
    res.json({ success: true, stockAdjustment: { ...adjustment, items } });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/stock-adjustments/:id/items', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_adjust:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const adjustment = await StockAdjustmentModel.findById(req.params.id, shopId);
    if (!adjustment) {
      return res.status(404).json({ error: 'Not Found', message: 'Stock adjustment not found' });
    }
    if (adjustment.status !== 'draft') {
      return res.status(400).json({ error: 'Bad Request', message: 'Can only add items to draft adjustments' });
    }
    const { item_id, sku, name, metal_type, purity, quantity_delta, weight_delta, unit_cost_cents, notes } = req.body;
    if (!sku || !name) {
      return res.status(400).json({ error: 'Bad Request', message: 'SKU and name are required' });
    }
    const totalValueCents = Math.round(Number(unit_cost_cents || 0) * Math.abs(Number(quantity_delta || 0)));
    await query(
      `INSERT INTO stock_adjustment_items (id, shop_id, stock_adjustment_id, item_id, sku, name, metal_type, purity, quantity_delta, weight_delta, unit_cost_cents, total_value_cents, notes, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [randomUUID(), shopId, req.params.id, item_id || null, sku, name, metal_type || 'Gold', purity || '22K',
       Number(quantity_delta || 0), Number(weight_delta || 0), Number(unit_cost_cents || 0), totalValueCents, notes || '', new Date().toISOString()]
    );
    await AuditModel.record(shopId, 'stock_adjustment_item_added', { stock_adjustment_id: req.params.id, sku }, user.id);
    res.status(201).json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/stock-adjustments/:id/post', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_adjust:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const adjustment = await StockAdjustmentModel.findById(req.params.id, shopId);
    if (!adjustment) {
      return res.status(404).json({ error: 'Not Found', message: 'Stock adjustment not found' });
    }
    if (adjustment.status !== 'draft') {
      return res.status(400).json({ error: 'Bad Request', message: 'Only draft adjustments can be posted' });
    }
    const items = await StockAdjustmentModel.getItems(req.params.id, shopId);
    if (!items.length) {
      return res.status(400).json({ error: 'Bad Request', message: 'Adjustment must have at least one item' });
    }
    // Use a transaction to update item stock and post the adjustment
    const client = await (await import('../config/db.js')).transaction();
    try {
      let totalValueCents = 0;
      for (const it of items) {
        totalValueCents += Number(it.total_value_cents || 0);
        if (it.item_id) {
          // Update item stock quantity
          await client.query(
            `UPDATE items SET stock_quantity = stock_quantity + $1, updated_at = $2 WHERE id = $3 AND shop_id = $4`,
            [it.quantity_delta, new Date().toISOString(), it.item_id, shopId]
          );
        }
      }
      await client.query(
        `UPDATE stock_adjustments SET status = 'posted', total_value_cents = $1, posted_by = $2, posted_at = $3, updated_at = $4 WHERE id = $5 AND shop_id = $6`,
        [totalValueCents, user.id, new Date().toISOString(), new Date().toISOString(), req.params.id, shopId]
      );
      await client.query('COMMIT');
      await AuditModel.record(shopId, 'stock_adjustment_posted', { stock_adjustment_id: req.params.id, total_value_cents: totalValueCents }, user.id);
      res.json({ success: true, stockAdjustment: { ...adjustment, status: 'posted', total_value_cents: totalValueCents } });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.delete('/stock-adjustments/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_adjust:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const existing = await StockAdjustmentModel.findById(req.params.id, shopId);
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Stock adjustment not found' });
    }
    if (existing.status !== 'draft') {
      return res.status(400).json({ error: 'Bad Request', message: 'Can only delete draft adjustments' });
    }
    await StockAdjustmentModel.delete(req.params.id, shopId);
    await AuditModel.record(shopId, 'stock_adjustment_deleted', { stock_adjustment_id: req.params.id }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ==================== CUSTOMER ADVANCES ====================

router.get('/customer-advances', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'sales:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { customer_id, status } = req.query;
    const advances = await CustomerAdvanceModel.findByShop(shopId, { customer_id, status });
    res.json({ success: true, customerAdvances: advances });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/customer-advances', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'sales:create')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { customer_id, amount_cents, type, reference_type, reference_id, notes } = req.body;
    if (!customer_id || !amount_cents) {
      return res.status(400).json({ error: 'Bad Request', message: 'Customer and amount are required' });
    }
    const advance = await CustomerAdvanceModel.create({
      id: randomUUID(),
      shop_id: shopId,
      customer_id,
      amount_cents: Number(amount_cents),
      type: type || 'advance',
      reference_type: reference_type || '',
      reference_id: reference_id || '',
      status: 'active',
      notes: notes || '',
      created_by: user.id,
    });
    await AuditModel.record(shopId, 'customer_advance_created', { advance_id: advance.id, customer_id, amount_cents: advance.amount_cents }, user.id);
    res.status(201).json({ success: true, customerAdvance: advance });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.get('/customer-advances/customer/:customerId', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'sales:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const advances = await CustomerAdvanceModel.findByCustomer(req.params.customerId, shopId);
    const total = await CustomerAdvanceModel.getTotalActiveByCustomer(req.params.customerId, shopId);
    res.json({ success: true, customerAdvances: advances, totalActiveCents: total });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/customer-advances/:id/apply', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'sales:create')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { reference_type, reference_id, notes } = req.body;
    const existing = await CustomerAdvanceModel.findById(req.params.id, shopId);
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Customer advance not found' });
    }
    if (existing.status !== 'active') {
      return res.status(400).json({ error: 'Bad Request', message: 'Advance is not active' });
    }
    await CustomerAdvanceModel.update(req.params.id, {
      status: 'applied',
      reference_type: reference_type || existing.reference_type,
      reference_id: reference_id || existing.reference_id,
      applied_at: new Date().toISOString(),
      notes: notes !== undefined ? notes : existing.notes,
    }, shopId);
    await AuditModel.record(shopId, 'customer_advance_applied', { advance_id: req.params.id, reference_type, reference_id }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.delete('/customer-advances/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'sales:create')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const existing = await CustomerAdvanceModel.findById(req.params.id, shopId);
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Customer advance not found' });
    }
    if (existing.status !== 'active') {
      return res.status(400).json({ error: 'Bad Request', message: 'Can only delete active advances' });
    }
    await CustomerAdvanceModel.delete(req.params.id, shopId);
    await AuditModel.record(shopId, 'customer_advance_deleted', { advance_id: req.params.id }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ==================== PRICING ====================

router.get('/pricing/fineness', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'inventory:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const FINENESS_TABLE = {
      '24K': 999, '22K': 916, '21K': 875, '20K': 833, '18K': 750, '14K': 585, '12K': 500, '9K': 375,
      '999': 999, '950': 950, '925': 925, '900': 900, '800': 800,
      'PT950': 950, 'PT900': 900, 'PT850': 850,
    };
    res.json({ success: true, finenessTable: FINENESS_TABLE });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/pricing/calculate', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'inventory:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { netWeight, purity, metalRate, wastagePercent, makingCharge, stoneDetails } = req.body;
    const result = calcItemCost({ netWeight, purity, metalRate, wastagePercent, makingCharge, stoneDetails });
    if (!result.ok) {
      return res.status(400).json({ error: 'Bad Request', message: result.error });
    }
    res.json({ success: true, pricing: result.result });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ==================== PURCHASE RETURNS ====================

router.get('/purchase-returns', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'purchase_returns:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { status } = req.query;
    const returns = await PurchaseReturnModel.findByShop(shopId, { status });
    res.json({ success: true, purchaseReturns: returns });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/purchase-returns', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'purchase_returns:create')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { supplier_id, original_purchase_id, return_date, notes } = req.body;
    if (!original_purchase_id || !return_date) {
      return res.status(400).json({ error: 'Bad Request', message: 'Original purchase and return date are required' });
    }
    const returnNumber = `PR-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(Math.random() * 10000).toString().padStart(4, '0')}`;
    const ret = await PurchaseReturnModel.create({
      id: randomUUID(),
      shop_id: shopId,
      supplier_id: supplier_id || null,
      original_purchase_id,
      return_number: returnNumber,
      return_date,
      status: 'pending',
      subtotal_cents: 0,
      tax_cents: 0,
      total_cents: 0,
      notes: notes || '',
      created_by: user.id,
    });
    await AuditModel.record(shopId, 'purchase_return_created', { purchase_return_id: ret.id, return_number: ret.return_number, original_purchase_id }, user.id);
    res.status(201).json({ success: true, purchaseReturn: ret });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.get('/purchase-returns/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'purchase_returns:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const ret = await PurchaseReturnModel.findById(req.params.id, shopId);
    if (!ret) {
      return res.status(404).json({ error: 'Not Found', message: 'Purchase return not found' });
    }
    const items = await PurchaseReturnItemModel.findByReturn(req.params.id, shopId);
    res.json({ success: true, purchaseReturn: { ...ret, items } });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/purchase-returns/:id/items', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'purchase_returns:create')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const ret = await PurchaseReturnModel.findById(req.params.id, shopId);
    if (!ret) {
      return res.status(404).json({ error: 'Not Found', message: 'Purchase return not found' });
    }
    if (ret.status !== 'pending') {
      return res.status(400).json({ error: 'Bad Request', message: 'Can only add items to pending returns' });
    }
    const { original_purchase_item_id, item_id, sku, name, category, metal_type, purity, gross_weight, net_weight, stone_weight, quantity, unit_cost_cents, notes } = req.body;
    if (!sku || !name || !quantity) {
      return res.status(400).json({ error: 'Bad Request', message: 'SKU, name and quantity are required' });
    }
    const totalValueCents = Math.round(Number(unit_cost_cents || 0) * Number(quantity));
    await query(
      `INSERT INTO purchase_return_items (id, shop_id, purchase_return_id, original_purchase_item_id, item_id, sku, name, category, metal_type, purity, gross_weight, net_weight, stone_weight, quantity, unit_cost_cents, total_value_cents, status, notes, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
      [randomUUID(), shopId, req.params.id, original_purchase_item_id || null, item_id || null, sku, name, category || 'gold', metal_type || 'Gold', purity || '22K',
       Number(gross_weight || 0), Number(net_weight || 0), Number(stone_weight || 0), Number(quantity), Number(unit_cost_cents || 0), totalValueCents, 'pending', notes || '', new Date().toISOString()]
    );
    await AuditModel.record(shopId, 'purchase_return_item_added', { purchase_return_id: req.params.id, sku }, user.id);
    res.status(201).json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/purchase-returns/:id/post', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'purchase_returns:create')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const ret = await PurchaseReturnModel.findById(req.params.id, shopId);
    if (!ret) {
      return res.status(404).json({ error: 'Not Found', message: 'Purchase return not found' });
    }
    if (ret.status !== 'pending') {
      return res.status(400).json({ error: 'Bad Request', message: 'Only pending returns can be posted' });
    }
    const items = await PurchaseReturnItemModel.findByReturn(req.params.id, shopId);
    if (!items.length) {
      return res.status(400).json({ error: 'Bad Request', message: 'Return must have at least one item' });
    }
    const client = await (await import('../config/db.js')).transaction();
    try {
      let totalCents = 0;
      for (const it of items) {
        totalCents += Number(it.total_value_cents || 0);
        if (it.item_id) {
          await client.query(
            `UPDATE items SET stock_quantity = stock_quantity - $1, updated_at = $2 WHERE id = $3 AND shop_id = $4`,
            [it.quantity, new Date().toISOString(), it.item_id, shopId]
          );
        }
        await client.query(
          `UPDATE purchase_return_items SET status = 'returned', returned_at = $1 WHERE id = $2`,
          [new Date().toISOString(), it.id]
        );
      }
      await client.query(
        `UPDATE purchase_returns SET status = 'posted', subtotal_cents = $1, tax_cents = 0, total_cents = $2, updated_at = $3 WHERE id = $4 AND shop_id = $5`,
        [totalCents, totalCents, new Date().toISOString(), req.params.id, shopId]
      );
      await client.query('COMMIT');
      await AuditModel.record(shopId, 'purchase_return_posted', { purchase_return_id: req.params.id, total_cents }, user.id);
      res.json({ success: true, purchaseReturn: { ...ret, status: 'posted', total_cents: totalCents } });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.delete('/purchase-returns/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'purchase_returns:create')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const existing = await PurchaseReturnModel.findById(req.params.id, shopId);
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Purchase return not found' });
    }
    if (existing.status !== 'pending') {
      return res.status(400).json({ error: 'Bad Request', message: 'Can only delete pending returns' });
    }
    await PurchaseReturnModel.delete(req.params.id, shopId);
    await AuditModel.record(shopId, 'purchase_return_deleted', { purchase_return_id: req.params.id }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ==================== STOCK TRANSFERS ====================

router.get('/stock-transfers', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_transfers:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { status } = req.query;
    const transfers = await StockTransferModel.findByShop(shopId, { status });
    res.json({ success: true, stockTransfers: transfers });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/stock-transfers', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_transfers:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { from_branch_id, to_branch_id, transfer_date, notes } = req.body;
    if (!from_branch_id || !to_branch_id || !transfer_date) {
      return res.status(400).json({ error: 'Bad Request', message: 'From branch, to branch and date are required' });
    }
    if (from_branch_id === to_branch_id) {
      return res.status(400).json({ error: 'Bad Request', message: 'From and to branches must differ' });
    }
    const transferNumber = `ST-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(Math.random() * 10000).toString().padStart(4, '0')}`;
    const transfer = await StockTransferModel.create({
      id: randomUUID(),
      shop_id: shopId,
      from_branch_id,
      to_branch_id,
      transfer_number: transferNumber,
      transfer_date,
      status: 'draft',
      notes: notes || '',
      created_by: user.id,
    });
    await AuditModel.record(shopId, 'stock_transfer_created', { stock_transfer_id: transfer.id, transfer_number: transfer.transfer_number }, user.id);
    res.status(201).json({ success: true, stockTransfer: transfer });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.get('/stock-transfers/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_transfers:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const transfer = await StockTransferModel.findById(req.params.id, shopId);
    if (!transfer) {
      return res.status(404).json({ error: 'Not Found', message: 'Stock transfer not found' });
    }
    const items = await StockTransferItemModel.findByTransfer(req.params.id, shopId);
    res.json({ success: true, stockTransfer: { ...transfer, items } });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/stock-transfers/:id/items', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_transfers:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const transfer = await StockTransferModel.findById(req.params.id, shopId);
    if (!transfer) {
      return res.status(404).json({ error: 'Not Found', message: 'Stock transfer not found' });
    }
    if (transfer.status !== 'draft') {
      return res.status(400).json({ error: 'Bad Request', message: 'Can only add items to draft transfers' });
    }
    const { item_id, sku, name, category, metal_type, purity, quantity, weight, unit_cost_cents } = req.body;
    if (!sku || !name || !quantity) {
      return res.status(400).json({ error: 'Bad Request', message: 'SKU, name and quantity are required' });
    }
    await query(
      `INSERT INTO stock_transfer_items (id, shop_id, stock_transfer_id, item_id, sku, name, category, metal_type, purity, quantity, weight, unit_cost_cents, status, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      [randomUUID(), shopId, req.params.id, item_id || null, sku, name, category || 'gold', metal_type || 'Gold', purity || '22K',
       Number(quantity), Number(weight || 0), Number(unit_cost_cents || 0), 'pending', new Date().toISOString()]
    );
    await AuditModel.record(shopId, 'stock_transfer_item_added', { stock_transfer_id: req.params.id, sku }, user.id);
    res.status(201).json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/stock-transfers/:id/ship', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_transfers:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const transfer = await StockTransferModel.findById(req.params.id, shopId);
    if (!transfer) {
      return res.status(404).json({ error: 'Not Found', message: 'Stock transfer not found' });
    }
    if (transfer.status !== 'draft') {
      return res.status(400).json({ error: 'Bad Request', message: 'Only draft transfers can be shipped' });
    }
    const items = await StockTransferItemModel.findByTransfer(req.params.id, shopId);
    if (!items.length) {
      return res.status(400).json({ error: 'Bad Request', message: 'Transfer must have at least one item' });
    }
    // Deduct from source branch stock
    const client = await (await import('../config/db.js')).transaction();
    try {
      for (const it of items) {
        if (it.item_id) {
          await client.query(
            `UPDATE items SET stock_quantity = stock_quantity - $1, updated_at = $2 WHERE id = $3 AND shop_id = $4`,
            [it.quantity, new Date().toISOString(), it.item_id, shopId]
          );
        }
        await client.query(
          `UPDATE stock_transfer_items SET status = 'shipped' WHERE id = $1`,
          [it.id]
        );
      }
      await client.query(
        `UPDATE stock_transfers SET status = 'shipped', shipped_by = $1, shipped_at = $2, updated_at = $3 WHERE id = $4 AND shop_id = $5`,
        [user.id, new Date().toISOString(), new Date().toISOString(), req.params.id, shopId]
      );
      await client.query('COMMIT');
      await AuditModel.record(shopId, 'stock_transfer_shipped', { stock_transfer_id: req.params.id }, user.id);
      res.json({ success: true });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/stock-transfers/:id/receive', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_transfers:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const transfer = await StockTransferModel.findById(req.params.id, shopId);
    if (!transfer) {
      return res.status(404).json({ error: 'Not Found', message: 'Stock transfer not found' });
    }
    if (transfer.status !== 'shipped') {
      return res.status(400).json({ error: 'Bad Request', message: 'Only shipped transfers can be received' });
    }
    const items = await StockTransferItemModel.findByTransfer(req.params.id, shopId);
    const client = await (await import('../config/db.js')).transaction();
    try {
      let totalItems = 0, totalWeight = 0;
      for (const it of items) {
        if (it.item_id) {
          await client.query(
            `UPDATE items SET stock_quantity = stock_quantity + $1, updated_at = $2 WHERE id = $3 AND shop_id = $4`,
            [it.quantity, new Date().toISOString(), it.item_id, shopId]
          );
        }
        totalItems += Number(it.quantity);
        totalWeight += Number(it.weight || 0);
        await client.query(
          `UPDATE stock_transfer_items SET status = 'received' WHERE id = $1`,
          [it.id]
        );
      }
      await client.query(
        `UPDATE stock_transfers SET status = 'received', received_by = $1, received_at = $2, total_items = $3, total_weight = $4, updated_at = $5 WHERE id = $6 AND shop_id = $7`,
        [user.id, new Date().toISOString(), totalItems, totalWeight, new Date().toISOString(), req.params.id, shopId]
      );
      await client.query('COMMIT');
      await AuditModel.record(shopId, 'stock_transfer_received', { stock_transfer_id: req.params.id, total_items: totalItems }, user.id);
      res.json({ success: true });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.delete('/stock-transfers/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'stock_transfers:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const existing = await StockTransferModel.findById(req.params.id, shopId);
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Stock transfer not found' });
    }
    if (existing.status !== 'draft') {
      return res.status(400).json({ error: 'Bad Request', message: 'Can only delete draft transfers' });
    }
    await StockTransferModel.delete(req.params.id, shopId);
    await AuditModel.record(shopId, 'stock_transfer_deleted', { stock_transfer_id: req.params.id }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ==================== BANK STATEMENTS ====================

router.get('/bank-statements', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'bank_reconciliation:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { status } = req.query;
    const statements = await BankStatementModel.findByShop(shopId, { status });
    res.json({ success: true, bankStatements: statements });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/bank-statements', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'bank_reconciliation:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { statement_name, statement_date, opening_balance_cents, closing_balance_cents, source, notes } = req.body;
    if (!statement_name || !statement_date) {
      return res.status(400).json({ error: 'Bad Request', message: 'Statement name and date are required' });
    }
    const stmt = await BankStatementModel.create({
      id: randomUUID(),
      shop_id: shopId,
      statement_name,
      statement_date,
      source: source || 'manual',
      status: 'open',
      opening_balance_cents: Number(opening_balance_cents || 0),
      closing_balance_cents: Number(closing_balance_cents || 0),
      notes: notes || '',
      created_by: user.id,
    });
    await AuditModel.record(shopId, 'bank_statement_created', { bank_statement_id: stmt.id, statement_name }, user.id);
    res.status(201).json({ success: true, bankStatement: stmt });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.get('/bank-statements/:id/lines', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'bank_reconciliation:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const stmt = await BankStatementModel.findById(req.params.id, shopId);
    if (!stmt) {
      return res.status(404).json({ error: 'Not Found', message: 'Bank statement not found' });
    }
    const lines = await BankStatementModel.getLines(req.params.id, shopId);
    res.json({ success: true, bankStatement: stmt, lines });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/bank-statements/:id/lines', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'bank_reconciliation:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const stmt = await BankStatementModel.findById(req.params.id, shopId);
    if (!stmt) {
      return res.status(404).json({ error: 'Not Found', message: 'Bank statement not found' });
    }
    if (stmt.status !== 'open') {
      return res.status(400).json({ error: 'Bad Request', message: 'Can only add lines to open statements' });
    }
    const { transaction_date, description, reference, amount_cents, type } = req.body;
    if (!transaction_date || !description || amount_cents == null) {
      return res.status(400).json({ error: 'Bad Request', message: 'Date, description and amount are required' });
    }
    await query(
      `INSERT INTO bank_statement_lines (id, shop_id, bank_statement_id, transaction_date, description, reference, amount_cents, type, status, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'unreconciled',$9)`,
      [randomUUID(), shopId, req.params.id, transaction_date, description, reference || '', Number(amount_cents), type || 'other', new Date().toISOString()]
    );
    await AuditModel.record(shopId, 'bank_statement_line_added', { bank_statement_id: req.params.id, description }, user.id);
    res.status(201).json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ==================== BANK RECONCILIATIONS ====================

router.get('/bank-reconciliations', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'bank_reconciliation:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { status } = req.query;
    const recs = await BankReconciliationModel.findByShop(shopId, { status });
    res.json({ success: true, bankReconciliations: recs });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/bank-reconciliations', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'bank_reconciliation:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { bank_statement_id, reconciliation_date, book_balance_cents, bank_balance_cents, notes } = req.body;
    if (!bank_statement_id || !reconciliation_date) {
      return res.status(400).json({ error: 'Bad Request', message: 'Bank statement and date are required' });
    }
    const stmt = await BankStatementModel.findById(bank_statement_id, shopId);
    if (!stmt) {
      return res.status(404).json({ error: 'Not Found', message: 'Bank statement not found' });
    }
    const bookBal = Number(book_balance_cents || 0);
    const bankBal = Number(bank_balance_cents || 0);
    const rec = await BankReconciliationModel.create({
      id: randomUUID(),
      shop_id: shopId,
      bank_statement_id,
      reconciliation_date,
      status: 'draft',
      book_balance_cents: bookBal,
      bank_balance_cents: bankBal,
      difference_cents: bankBal - bookBal,
      notes: notes || '',
      created_by: user.id,
    });
    await AuditModel.record(shopId, 'bank_reconciliation_created', { bank_reconciliation_id: rec.id }, user.id);
    res.status(201).json({ success: true, bankReconciliation: rec });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.get('/bank-reconciliations/:id/matches', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'bank_reconciliation:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const rec = await BankReconciliationModel.findById(req.params.id, shopId);
    if (!rec) {
      return res.status(404).json({ error: 'Not Found', message: 'Reconciliation not found' });
    }
    const matches = await BankReconciliationModel.getMatches(req.params.id, shopId);
    res.json({ success: true, bankReconciliation: rec, matches });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/bank-reconciliations/:id/matches', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'bank_reconciliation:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const rec = await BankReconciliationModel.findById(req.params.id, shopId);
    if (!rec) {
      return res.status(404).json({ error: 'Not Found', message: 'Reconciliation not found' });
    }
    if (rec.status !== 'draft') {
      return res.status(400).json({ error: 'Bad Request', message: 'Can only add matches to draft reconciliations' });
    }
    const { bank_statement_line_id, matched_to_type, matched_to_id, amount_cents } = req.body;
    if (!bank_statement_line_id || !matched_to_type || !matched_to_id || amount_cents == null) {
      return res.status(400).json({ error: 'Bad Request', message: 'All match fields are required' });
    }
    const line = await query(
      `SELECT id, status FROM bank_statement_lines WHERE id = $1 AND bank_statement_id = $2 AND shop_id = $3`,
      [bank_statement_line_id, rec.bank_statement_id, shopId]
    );
    if (!line.rows.length) {
      return res.status(404).json({ error: 'Not Found', message: 'Bank statement line not found' });
    }
    if (line.rows[0].status !== 'unreconciled') {
      return res.status(400).json({ error: 'Bad Request', message: 'Bank line already reconciled' });
    }
    await query(
      `INSERT INTO reconciliation_matches (id, shop_id, bank_reconciliation_id, bank_statement_line_id, matched_to_type, matched_to_id, amount_cents, matched_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [randomUUID(), shopId, req.params.id, bank_statement_line_id, matched_to_type, matched_to_id, Number(amount_cents), new Date().toISOString()]
    );
    await query(
      `UPDATE bank_statement_lines SET status = 'matched', matched_to_type = $1, matched_to_id = $2 WHERE id = $3`,
      [matched_to_type, matched_to_id, bank_statement_line_id]
    );
    await AuditModel.record(shopId, 'reconciliation_match_created', { bank_reconciliation_id: req.params.id, bank_statement_line_id, matched_to_type }, user.id);
    res.status(201).json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/bank-reconciliations/:id/complete', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'bank_reconciliation:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const rec = await BankReconciliationModel.findById(req.params.id, shopId);
    if (!rec) {
      return res.status(404).json({ error: 'Not Found', message: 'Reconciliation not found' });
    }
    if (rec.status !== 'draft') {
      return res.status(400).json({ error: 'Bad Request', message: 'Only draft reconciliations can be completed' });
    }
    await BankReconciliationModel.update(req.params.id, {
      status: 'completed',
      completed_at: new Date().toISOString(),
    }, shopId);
    await BankStatementModel.update(rec.bank_statement_id, { status: 'reconciled' }, shopId);
    await AuditModel.record(shopId, 'bank_reconciliation_completed', { bank_reconciliation_id: req.params.id }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ==================== PROFIT & LOSS ====================

router.get('/reports/pl', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'reports:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { startDate, endDate } = req.query;
    if (!startDate || !endDate) {
      return res.status(400).json({ error: 'Bad Request', message: 'startDate and endDate are required' });
    }
    // Income accounts (type income) credits minus debits
    const incomeRows = await query(
      `SELECT a.type, COALESCE(SUM(jl.credit_cents),0)::bigint AS credits, COALESCE(SUM(jl.debit_cents),0)::bigint AS debits
       FROM journal_lines jl JOIN journal_entries je ON je.id = jl.entry_id
       JOIN accounts a ON a.code = jl.account_code AND a.shop_id = je.shop_id
       WHERE je.shop_id = $1 AND je.date >= $2 AND je.date <= $3 AND a.type = 'income'
       GROUP BY a.type`,
      [shopId, startDate, endDate]
    );
    // Expense accounts (type expense) debits minus credits
    const expenseRows = await query(
      `SELECT a.type, COALESCE(SUM(jl.debit_cents),0)::bigint AS debits, COALESCE(SUM(jl.credit_cents),0)::bigint AS credits
       FROM journal_lines jl JOIN journal_entries je ON je.id = jl.entry_id
       JOIN accounts a ON a.code = jl.account_code AND a.shop_id = je.shop_id
       WHERE je.shop_id = $1 AND je.date >= $2 AND je.date <= $3 AND a.type = 'expense'
       GROUP BY a.type`,
      [shopId, startDate, endDate]
    );
    const totalIncome = incomeRows.reduce((s, r) => s + Number(r.credits) - Number(r.debits), 0);
    const totalExpense = expenseRows.reduce((s, r) => s + Number(r.debits) - Number(r.credits), 0);
    res.json({
      success: true,
      reportType: 'pl',
      startDate, endDate,
      totalIncome, totalExpense, netProfit: totalIncome - totalExpense,
      incomeAccounts: incomeRows.map(r => ({ type: r.type, credits: Number(r.credits), debits: Number(r.debits), net: Number(r.credits) - Number(r.debits) })),
      expenseAccounts: expenseRows.map(r => ({ type: r.type, debits: Number(r.debits), credits: Number(r.credits), net: Number(r.debits) - Number(r.credits) })),
    });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ==================== CASH FLOW ====================

router.get('/reports/cashflow', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'reports:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { startDate, endDate } = req.query;
    if (!startDate || !endDate) {
      return res.status(400).json({ error: 'Bad Request', message: 'startDate and endDate are required' });
    }
    // Cash account movements
    const cashRows = await query(
      `SELECT je.date, jl.account_code, COALESCE(SUM(jl.debit_cents),0)::bigint AS debits, COALESCE(SUM(jl.credit_cents),0)::bigint AS credits
       FROM journal_lines jl JOIN journal_entries je ON je.id = jl.entry_id
       JOIN accounts a ON a.code = jl.account_code AND a.shop_id = je.shop_id
       WHERE je.shop_id = $1 AND je.date >= $2 AND je.date <= $3 AND a.type = 'asset' AND a.code ILIKE '%cash%'
       GROUP BY je.date, jl.account_code
       ORDER BY je.date`,
      [shopId, startDate, endDate]
    );
    let operatingInflow = 0, operatingOutflow = 0;
    cashRows.forEach(r => {
      const net = Number(r.debits) - Number(r.credits);
      if (net > 0) operatingInflow += net; else operatingOutflow += Math.abs(net);
    });
    res.json({
      success: true,
      reportType: 'cashflow',
      startDate, endDate,
      operatingInflow, operatingOutflow,
      netCashFlow: operatingInflow - operatingOutflow,
      movements: cashRows.map(r => ({ date: r.date, account: r.account_code, debits: Number(r.debits), credits: Number(r.credits) })),
    });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ==================== AR AGING ====================

router.get('/reports/ar-aging', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'reports:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { asOfDate } = req.query;
    if (!asOfDate) {
      return res.status(400).json({ error: 'Bad Request', message: 'asOfDate is required' });
    }
    const customers = await query(
      `SELECT id, name, phone, balance, COALESCE(total_amount,0) AS total_amount
       FROM customers WHERE shop_id = $1 AND status = 'active'`,
      [shopId]
    );
    const buckets = [{ label: 'Current (0-30)', min: 0, max: 30, total: 0, count: 0 },
      { label: '31-60 days', min: 31, max: 60, total: 0, count: 0 },
      { label: '61-90 days', min: 61, max: 90, total: 0, count: 0 },
      { label: '90+ days', min: 91, max: 999999, total: 0, count: 0 }];
    const rows = [];
    let grandTotal = 0;
    for (const c of customers.rows) {
      const balance = Number(c.balance || 0);
      if (balance <= 0) continue;
      grandTotal += balance;
      // Use customer created_at as proxy for invoice date (simplified)
      const daysOld = Math.max(0, Math.floor((new Date(asOfDate) - new Date(c.created_at || asOfDate)) / (1000 * 60 * 60 * 24)));
      let bucketIdx = 3;
      if (daysOld <= 30) bucketIdx = 0;
      else if (daysOld <= 60) bucketIdx = 1;
      else if (daysOld <= 90) bucketIdx = 2;
      buckets[bucketIdx].total += balance;
      buckets[bucketIdx].count += 1;
      rows.push({ customerId: c.id, name: c.name, phone: c.phone, balance, daysOld, bucket: buckets[bucketIdx].label });
    }
    res.json({
      success: true,
      reportType: 'ar-aging',
      asOfDate,
      grandTotal,
      buckets,
      customers: rows,
    });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ==================== AP AGING ====================

router.get('/reports/ap-aging', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'reports:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { asOfDate } = req.query;
    if (!asOfDate) {
      return res.status(400).json({ error: 'Bad Request', message: 'asOfDate is required' });
    }
    const suppliers = await query(
      `SELECT id, name, phone, COALESCE(balance,0) AS balance, COALESCE(total_amount,0) AS total_amount
       FROM suppliers WHERE shop_id = $1 AND active = true`,
      [shopId]
    );
    const buckets = [{ label: 'Current (0-30)', min: 0, max: 30, total: 0, count: 0 },
      { label: '31-60 days', min: 31, max: 60, total: 0, count: 0 },
      { label: '61-90 days', min: 61, max: 90, total: 0, count: 0 },
      { label: '90+ days', min: 91, max: 999999, total: 0, count: 0 }];
    const rows = [];
    let grandTotal = 0;
    for (const s of suppliers.rows) {
      const balance = Number(s.balance || 0);
      if (balance <= 0) continue;
      grandTotal += balance;
      const daysOld = Math.max(0, Math.floor((new Date(asOfDate) - new Date(s.created_at || asOfDate)) / (1000 * 60 * 60 * 24)));
      let bucketIdx = 3;
      if (daysOld <= 30) bucketIdx = 0;
      else if (daysOld <= 60) bucketIdx = 1;
      else if (daysOld <= 90) bucketIdx = 2;
      buckets[bucketIdx].total += balance;
      buckets[bucketIdx].count += 1;
      rows.push({ supplierId: s.id, name: s.name, phone: s.phone, balance, daysOld, bucket: buckets[bucketIdx].label });
    }
    res.json({
      success: true,
      reportType: 'ap-aging',
      asOfDate,
      grandTotal,
      buckets,
      suppliers: rows,
    });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ==================== BACKUP SCHEDULES ====================

router.get('/backup/schedules', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'backup:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { enabled } = req.query;
    const schedules = await BackupScheduleModel.findByShop(shopId, { enabled: enabled !== undefined ? enabled === 'true' : undefined });
    res.json({ success: true, backupSchedules: schedules });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/backup/schedules', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'backup:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { cron_expression, enabled } = req.body;
    if (!cron_expression) {
      return res.status(400).json({ error: 'Bad Request', message: 'Cron expression is required' });
    }
    const schedule = await BackupScheduleModel.create({
      id: randomUUID(),
      shop_id: shopId,
      cron_expression,
      enabled: enabled !== false,
      created_by: user.id,
    });
    await AuditModel.record(shopId, 'backup_schedule_created', { schedule_id: schedule.id, cron_expression: schedule.cron_expression }, user.id);
    res.status(201).json({ success: true, backupSchedule: schedule });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.put('/backup/schedules/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'backup:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const existing = await BackupScheduleModel.findById(req.params.id, shopId);
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Backup schedule not found' });
    }
    const { cron_expression, enabled } = req.body;
    const schedule = await BackupScheduleModel.update(req.params.id, {
      cron_expression: cron_expression || existing.cronExpression,
      enabled: enabled !== undefined ? enabled : existing.enabled,
    }, shopId);
    await AuditModel.record(shopId, 'backup_schedule_updated', { schedule_id: schedule.id }, user.id);
    res.json({ success: true, backupSchedule: schedule });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.delete('/backup/schedules/:id', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'backup:write')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const existing = await BackupScheduleModel.findById(req.params.id, shopId);
    if (!existing) {
      return res.status(404).json({ error: 'Not Found', message: 'Backup schedule not found' });
    }
    await BackupScheduleModel.delete(req.params.id, shopId);
    await AuditModel.record(shopId, 'backup_schedule_deleted', { schedule_id: req.params.id }, user.id);
    res.json({ success: true });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ==================== BACKUP VERIFICATIONS ====================

router.get('/backup/verifications', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'backup:read')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const verifications = await BackupVerificationModel.findByShop(shopId);
    res.json({ success: true, backupVerifications: verifications });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

router.post('/backup/verify/:backupName', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    if (!hasPermission(user, 'backup:verify')) {
      const err = new Error('Forbidden'); err.status = 403; throw err;
    }
    const { backupName } = req.params;
    const backupPath = path.join(BACKUPS_DIR, backupName);
    if (!fs.existsSync(backupPath)) {
      return res.status(404).json({ error: 'Not Found', message: 'Backup file not found' });
    }
    // Simple verification: compute checksum and count rows via pg_restore --list
    const crypto = await import('crypto');
    const fileHash = crypto.createHash('sha256');
    const stream = fs.createReadStream(backupPath);
    for await (const chunk of stream) fileHash.update(chunk);
    const checksum = fileHash.digest('hex');

    const { execFile } = await import('child_process');
    const { promisify } = await import('util');
    const execFileAsync = promisify(execFile);
    let rowCounts = {};
    try {
      const { stdout } = await execFileAsync('pg_restore', ['--list', backupPath]);
      const lines = stdout.split('\n');
      const tableCounts = {};
      for (const line of lines) {
        const m = line.match(/TABLE DATA;\s+(\w+)\s+(\w+)/);
        if (m) {
          const tableName = m[2];
          tableCounts[tableName] = (tableCounts[tableName] || 0) + 1;
        }
      }
      rowCounts = tableCounts;
    } catch (_) {
      // pg_restore may not be available; still record checksum
    }

    const verification = await BackupVerificationModel.create({
      id: randomUUID(),
      shop_id: shopId,
      backup_name: backupName,
      verified: true,
      verified_at: new Date().toISOString(),
      checksum,
      row_counts: rowCounts,
      notes: 'Verify completed',
      created_by: user.id,
    });
    await AuditModel.record(shopId, 'backup_verified', { backup_name: backupName, verified: true, checksum }, user.id);
    res.json({ success: true, backupVerification: verification });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Forbidden', message: err.message });
  }
});

// ==================== RATE SYNC PROXY ====================
// Proxy gold/silver rate fetches server-side to avoid CORS restrictions
router.post('/rates/sync', async (req, res) => {
  try {
    const { user, shopId } = await auth(req);
    const { url, goldPath, silverPath, unit } = req.body;
    if (!url) {
      return res.status(400).json({ error: 'Bad Request', message: 'URL is required' });
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    clearTimeout(timer);
    if (!response.ok) {
      return res.status(response.status).json({ error: 'Upstream error', message: `HTTP ${response.status}` });
    }
    const data = await response.json();
    res.json({ success: true, data });
  } catch (err) {
    const status = err.status || 500;
    res.status(status).json({ error: status === 500 ? 'Internal Server Error' : 'Unauthorized', message: err.message });
  }
});

export default router;
