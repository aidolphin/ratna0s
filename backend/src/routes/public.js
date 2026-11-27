import express from 'express';
import { randomUUID } from 'crypto';
import argon2 from 'argon2';
import { createRateLimiter, createIpRateLimiter, createCombinedRateLimiter } from '../middleware/rateLimiter.js';
import { createUserSession } from '../middleware/secureTokens.js';
import { setAuthCookies } from '../middleware/cookies.js';
import { ShopModel, UserModel, AccountModel } from '../models/index.js';

const router = express.Router();

const ARGON2ID_PARAMS = {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 4,
  hashLength: 32,
  saltLength: 16,
};

const VALID_CURRENCIES = ['NPR', 'USD', 'EUR', 'INR'];
const VALID_COUNTRIES = ['NP', 'US', 'IN', 'GB'];
const VALID_WEIGHT_UNITS = ['gram', 'tola', 'kg', 'pennyweight', 'ounce'];
const VALID_CALENDARS = ['bs', 'ad'];

// Slug validation: lowercase alphanumeric + hyphens, 3-60 chars
const SLUG_REGEX = /^[a-z0-9]([a-z0-9-]{1,58}[a-z0-9])?$/;

// ---------------------------------------------------------------------------
// Public business onboarding (no auth required)
// ---------------------------------------------------------------------------

const onboardLimiter = createCombinedRateLimiter(
  createRateLimiter({
    category: 'public',
    endpoint: 'onboard',
    keyPrefix: 'pub_onboard',
    getAccountId: (req) => req.body?.email || req.body?.shopSlug,
  }),
  createIpRateLimiter({ category: 'public', windowMs: 60 * 60 * 1000, max: 5 })
);

router.post('/onboard', onboardLimiter, async (req, res) => {
  try {
    const {
      // Business details
      businessName,
      shopSlug,
      currency = 'NPR',
      country = 'NP',
      taxRate = 13,
      taxLabel = 'VAT',
      weightUnit = 'gram',
      calendar = 'bs',
      vatNumber = '',
      // Owner details
      ownerUsername,
      ownerPassword,
      ownerName,
      ownerEmail = '',
      ownerPhone = '',
    } = req.body;

    // ---- Validation ----
    const errors = [];

    if (!businessName || String(businessName).trim().length < 2) {
      errors.push('Business name is required (minimum 2 characters)');
    }
    if (!shopSlug || !SLUG_REGEX.test(String(shopSlug).trim())) {
      errors.push('Shop slug must be 3-60 lowercase alphanumeric characters with hyphens');
    }
    if (!VALID_CURRENCIES.includes(currency)) {
      errors.push(`Invalid currency. Allowed: ${VALID_CURRENCIES.join(', ')}`);
    }
    if (!VALID_COUNTRIES.includes(country)) {
      errors.push(`Invalid country. Allowed: ${VALID_COUNTRIES.join(', ')}`);
    }
    const taxRateNum = Number(taxRate);
    if (!Number.isFinite(taxRateNum) || taxRateNum < 0 || taxRateNum > 100) {
      errors.push('Tax rate must be between 0 and 100');
    }
    if (!VALID_WEIGHT_UNITS.includes(weightUnit)) {
      errors.push(`Invalid weight unit. Allowed: ${VALID_WEIGHT_UNITS.join(', ')}`);
    }
    if (!VALID_CALENDARS.includes(calendar)) {
      errors.push(`Invalid calendar. Allowed: ${VALID_CALENDARS.join(', ')}`);
    }

    if (!ownerUsername || String(ownerUsername).trim().length < 3) {
      errors.push('Owner username is required (minimum 3 characters)');
    }
    if (!ownerPassword || ownerPassword.length < 10) {
      errors.push('Owner password must be at least 10 characters');
    }
    if (!ownerName || String(ownerName).trim().length < 2) {
      errors.push('Owner name is required (minimum 2 characters)');
    }

    if (errors.length > 0) {
      return res.status(400).json({ error: 'Bad Request', message: 'Validation failed', errors });
    }

    const slug = String(shopSlug).trim().toLowerCase();

    // ---- Duplicate prevention ----
    const existingShop = await ShopModel.findBySlug(slug);
    if (existingShop) {
      return res.status(409).json({ error: 'Conflict', message: 'Business slug already exists' });
    }

    // Check username across all shops to prevent squatting
    const { query } = await import('../config/db.js');
    const { rows: globalUsers } = await query(
      `SELECT id FROM users WHERE username = $1 LIMIT 1`,
      [String(ownerUsername).trim()]
    );
    if (globalUsers.length > 0) {
      return res.status(409).json({ error: 'Conflict', message: 'Username already taken' });
    }

    // ---- Create shop ----
    const shop = await ShopModel.create({
      id: randomUUID(),
      name: String(businessName).trim(),
      slug,
      currency,
      country,
      tax_rate: taxRateNum,
      tax_label: taxLabel,
      weight_unit: weightUnit,
      calendar,
      vat_number: String(vatNumber).trim(),
      settings: {},
    });

    // ---- Seed default system accounts ----
    const defaultAccounts = [
      { code: '1000', name: 'Cash', type: 'asset', is_system: true },
      { code: '1100', name: 'Bank', type: 'asset', is_system: true },
      { code: '1200', name: 'Gold Inventory', type: 'asset', is_system: true },
      { code: '1210', name: 'Silver Inventory', type: 'asset', is_system: true },
      { code: '4000', name: 'Sales Revenue', type: 'income', is_system: true },
      { code: '5000', name: 'Purchases', type: 'expense', is_system: true },
      { code: '5100', name: 'Labour / Making Charges', type: 'expense', is_system: true },
      { code: '2000', name: 'VAT / Tax Payable', type: 'liability', is_system: true },
    ];

    for (const acct of defaultAccounts) {
      await AccountModel.create({
        id: randomUUID(),
        shop_id: shop.id,
        ...acct,
        active: true,
      });
    }

    // ---- Seed default walk-in customer ----
    await query(
      `INSERT INTO customers (id, shop_id, name, phone, email, address, status, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO NOTHING`,
      [`cust_walkin_${shop.id}`, shop.id, 'Walk-in Customer', '', '', '', 'active', null]
    );

    // ---- Create owner user (admin role in the new shop) ----
    const passwordHash = await argon2.hash(ownerPassword, ARGON2ID_PARAMS);
    const owner = await UserModel.create({
      id: randomUUID(),
      shop_id: shop.id,
      username: String(ownerUsername).trim(),
      passwordHash,
      role: 'admin',
      name: String(ownerName).trim(),
      email: String(ownerEmail || '').trim(),
      active: true,
      mustChangePassword: false,
    });

    // ---- Auto-login the owner ----
    const metadata = { ip: req.ip, userAgent: req.get('User-Agent') };
    const session = await createUserSession({ ...owner, shop_id: shop.id }, metadata);
    const csrfToken = randomUUID();
    setAuthCookies(res, {
      accessToken: session.accessToken,
      refreshToken: session.refreshTokenJwt,
      sessionId: session.sessionId,
      csrfToken,
    });

    res.status(201).json({
      success: true,
      message: 'Business registered successfully',
      shop: {
        id: shop.id,
        name: shop.name,
        slug: shop.slug,
        currency: shop.currency,
        country: shop.country,
        tax_rate: shop.tax_rate,
        tax_label: shop.tax_label,
        weight_unit: shop.weight_unit,
        calendar: shop.calendar,
      },
      owner: {
        id: owner.id,
        username: owner.username,
        name: owner.name,
        role: owner.role,
        email: owner.email,
        shop_id: owner.shop_id,
      },
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      expiresIn: session.expiresIn,
      csrfToken,
    });
  } catch (err) {
    console.error('Onboard error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to register business' });
  }
});

// ---------------------------------------------------------------------------
// Public read-only endpoints
// ---------------------------------------------------------------------------

const healthLimiter = createCombinedRateLimiter(
  createRateLimiter({ category: 'public', endpoint: 'health', keyPrefix: 'pub_health' }),
  createIpRateLimiter({ category: 'public' })
);

const knowledgeLimiter = createCombinedRateLimiter(
  createRateLimiter({ category: 'public', endpoint: 'knowledge', keyPrefix: 'pub_knowledge' }),
  createIpRateLimiter({ category: 'public' })
);

const catalogLimiter = createCombinedRateLimiter(
  createRateLimiter({ category: 'public', endpoint: 'catalog', keyPrefix: 'pub_catalog' }),
  createIpRateLimiter({ category: 'public' })
);

const rateSyncLimiter = createCombinedRateLimiter(
  createRateLimiter({ category: 'public', endpoint: 'rateSync', keyPrefix: 'pub_ratesync' }),
  createIpRateLimiter({ category: 'public' })
);

router.get('/health', healthLimiter, (req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

const jewelryCategories = [
  { id: 'ring', label: 'Rings', category: 'gold' },
  { id: 'necklace', label: 'Necklaces', category: 'gold' },
  { id: 'earring', label: 'Earrings', category: 'gold' },
  { id: 'bracelet', label: 'Bracelets', category: 'gold' },
  { id: 'pendant', label: 'Pendants', category: 'gold' },
  { id: 'bangle', label: 'Bangles', category: 'gold' },
  { id: 'anklet', label: 'Anklets', category: 'silver' },
  { id: 'nosepin', label: 'Nose Pins', category: 'gold' },
  { id: 'maangtikka', label: 'Maang Tikka', category: 'gold' },
  { id: 'earcuff', label: 'Ear Cuffs', category: 'gold' },
  { id: 'brooch', label: 'Brooches', category: 'platinum' },
  { id: 'cufflink', label: 'Cufflinks', category: 'platinum' },
  { id: 'tiepin', label: 'Tie Pins', category: 'platinum' },
  { id: 'watch', label: 'Watches', category: 'platinum' },
  { id: 'coin', label: 'Gold Coins', category: 'gold' },
  { id: 'bar', label: 'Gold Bars', category: 'gold' },
  { id: 'loose-diamond', label: 'Loose Diamonds', category: 'diamond' },
  { id: 'loose-gemstone', label: 'Loose Gemstones', category: 'gemstone' },
  { id: 'pearl', label: 'Pearls', category: 'gemstone' },
];

const metals = ['Gold', 'Silver', 'Platinum', 'Rose Gold', 'White Gold', 'Two-Tone', 'Tri-Color'];
const purities = ['24K', '22K', '21K', '20K', '18K', '14K', '12K', '9K', '999', '925', '950', 'PT950', 'PT900', 'PT850'];
const units = ['gram', 'tola', 'kg', 'pennyweight', 'ounce'];

router.get('/knowledge/search', knowledgeLimiter, (req, res) => {
  const { q, category, limit = 20 } = req.query;
  res.json({
    success: true,
    results: [
      { id: '1', title: 'Gold Purity Standards', category: 'metals', content: 'Information about gold purity...' },
      { id: '2', title: 'Gemstone Identification', category: 'gemstones', content: 'How to identify gemstones...' },
    ].filter(r => !q || r.title.toLowerCase().includes(q.toLowerCase())).slice(0, Number(limit)),
  });
});

router.get('/knowledge/categories', knowledgeLimiter, (req, res) => {
  res.json({
    success: true,
    categories: ['metals', 'gemstones', 'processes', 'standards', 'measurements', 'currencies'],
  });
});

router.get('/catalog/categories', catalogLimiter, (req, res) => {
  res.json({ success: true, categories: jewelryCategories });
});

router.get('/catalog/metals', catalogLimiter, (req, res) => {
  res.json({ success: true, metals });
});

router.get('/catalog/purities', catalogLimiter, (req, res) => {
  res.json({ success: true, purities });
});

router.get('/catalog/units', catalogLimiter, (req, res) => {
  res.json({ success: true, units });
});

router.post('/rates/sync', rateSyncLimiter, (req, res) => {
  const { url, goldPath, silverPath, unit } = req.body;

  if (!url) {
    return res.status(400).json({ error: 'Bad Request', message: 'Rate source URL is required' });
  }

  res.json({
    success: true,
    message: 'Rate sync initiated',
    config: { url, goldPath: goldPath || 'gold', silverPath: silverPath || 'silver', unit: unit || 'tola' },
  });
});

export default router;
