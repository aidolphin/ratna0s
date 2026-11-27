import express from 'express';
import { randomUUID } from 'crypto';
import { authenticate, requirePermission, isValidRole, canManageRole, getPermissionsForRole } from './auth.js';
import { ShopModel, UserModel } from '../models/index.js';
import { query } from '../config/db.js';

const router = express.Router();

// ---------------------------------------------------------------------------
// Super Admin: require super_admin role
// ---------------------------------------------------------------------------

function requireSuperAdmin() {
  return (req, res, next) => {
    if (!req.user || req.user.role !== 'super_admin') {
      return res.status(403).json({
        error: 'Forbidden',
        message: 'Super admin access required',
        code: 'SUPER_ADMIN_REQUIRED',
      });
    }
    next();
  };
}

// ---------------------------------------------------------------------------
// Platform: Shops (businesses)
// ---------------------------------------------------------------------------

// List all shops (platform:shops:read)
router.get('/shops', authenticate(), requirePermission('platform:shops:read'), requireSuperAdmin(), async (req, res) => {
  try {
    const { limit = 100, offset = 0 } = req.query;
    const shops = await ShopModel.findAll({
      limit: Number(limit),
      offset: Number(offset),
      order: 'created_at DESC',
    });
    // Enrich with user counts (no financial data)
    const enriched = [];
    for (const shop of shops) {
      const { rows: userRows } = await query(
        `SELECT COUNT(*)::int AS cnt FROM users WHERE shop_id = $1 AND active = true`,
        [shop.id]
      );
      const { rows: itemRows } = await query(
        `SELECT COUNT(*)::int AS cnt FROM items WHERE shop_id = $1`,
        [shop.id]
      );
      const { rows: saleRows } = await query(
        `SELECT COUNT(*)::int AS cnt FROM sales WHERE shop_id = $1`,
        [shop.id]
      );
      enriched.push({
        ...shop,
        activeUsers: userRows[0].cnt,
        totalItems: itemRows[0].cnt,
        totalSales: saleRows[0].cnt,
      });
    }
    res.json({ success: true, shops: enriched });
  } catch (err) {
    console.error('Platform list shops error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to list shops' });
  }
});

// Get a single shop (platform:shops:read) - no financial/operational data
router.get('/shops/:id', authenticate(), requirePermission('platform:shops:read'), requireSuperAdmin(), async (req, res) => {
  try {
    const { id } = req.params;
    const shop = await ShopModel.findById(id);
    if (!shop) {
      return res.status(404).json({ error: 'Not Found', message: 'Shop not found' });
    }
    const { rows: userRows } = await query(
      `SELECT COUNT(*)::int AS cnt FROM users WHERE shop_id = $1 AND active = true`,
      [shop.id]
    );
    res.json({
      success: true,
      shop: { ...shop, activeUsers: userRows[0].cnt },
    });
  } catch (err) {
    console.error('Platform get shop error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to get shop' });
  }
});

// Create a new shop (platform:shops:create)
router.post('/shops', authenticate(), requirePermission('platform:shops:create'), requireSuperAdmin(), async (req, res) => {
  try {
    const { name, slug, currency = 'NPR', country = 'NP', tax_rate = 13, tax_label = 'VAT', weight_unit = 'tola', calendar = 'bs', vat_number = '', settings = {}, plan = 'trial', subscription_status = 'active' } = req.body;

    if (!name || !slug) {
      return res.status(400).json({ error: 'Bad Request', message: 'Name and slug are required' });
    }

    const existing = await ShopModel.findBySlug(slug);
    if (existing) {
      return res.status(409).json({ error: 'Conflict', message: 'Shop slug already exists' });
    }

    const shop = await ShopModel.create({
      id: randomUUID(),
      name,
      slug,
      currency,
      country,
      tax_rate: Number(tax_rate),
      tax_label,
      weight_unit,
      calendar,
      vat_number,
      settings: { ...settings, plan, subscription_status },
    });

    // Seed default system accounts for the new shop
    const { AccountModel } = await import('../models/index.js');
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

    // Seed default walk-in customer
    await query(
      `INSERT INTO customers (id, shop_id, name, phone, email, address, status, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO NOTHING`,
      [`cust_walkin_${shop.id}`, shop.id, 'Walk-in Customer', '', '', '', 'active', null]
    );

    res.status(201).json({ success: true, shop });
  } catch (err) {
    console.error('Platform create shop error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to create shop' });
  }
});

// Update a shop (platform:shops:update)
router.put('/shops/:id', authenticate(), requirePermission('platform:shops:update'), requireSuperAdmin(), async (req, res) => {
  try {
    const { id } = req.params;
    const { name, currency, country, tax_rate, tax_label, weight_unit, calendar, vat_number, settings, plan, subscription_status } = req.body;

    const shop = await ShopModel.findById(id);
    if (!shop) {
      return res.status(404).json({ error: 'Not Found', message: 'Shop not found' });
    }

    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (currency !== undefined) updateData.currency = currency;
    if (country !== undefined) updateData.country = country;
    if (tax_rate !== undefined) updateData.tax_rate = Number(tax_rate);
    if (tax_label !== undefined) updateData.tax_label = tax_label;
    if (weight_unit !== undefined) updateData.weightUnit = weight_unit;
    if (calendar !== undefined) updateData.calendar = calendar;
    if (vat_number !== undefined) updateData.vat_number = vat_number;
    if (settings !== undefined) updateData.settings = settings;

    if (plan !== undefined || subscription_status !== undefined) {
      const currentSettings = { ...(shop.settings || {}) };
      if (plan !== undefined) currentSettings.plan = plan;
      if (subscription_status !== undefined) currentSettings.subscription_status = subscription_status;
      updateData.settings = currentSettings;
    }

    if (Object.keys(updateData).length) {
      await ShopModel.update(id, updateData, id);
    }

    const updated = await ShopModel.findById(id);
    res.json({ success: true, shop: updated });
  } catch (err) {
    console.error('Platform update shop error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to update shop' });
  }
});

// Delete a shop (platform:shops:delete)
router.delete('/shops/:id', authenticate(), requirePermission('platform:shops:delete'), requireSuperAdmin(), async (req, res) => {
  try {
    const { id } = req.params;
    const shop = await ShopModel.findById(id);
    if (!shop) {
      return res.status(404).json({ error: 'Not Found', message: 'Shop not found' });
    }
    await ShopModel.delete(id);
    res.json({ success: true, message: 'Shop deleted' });
  } catch (err) {
    console.error('Platform delete shop error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to delete shop' });
  }
});

// ---------------------------------------------------------------------------
// Platform: Users (across all shops)
// ---------------------------------------------------------------------------

// List all users across all shops (platform:users:read)
router.get('/users', authenticate(), requirePermission('platform:users:read'), requireSuperAdmin(), async (req, res) => {
  try {
    const { limit = 100, offset = 0, shopId, role, active } = req.query;
    let whereSql = '';
    const params = [];
    let paramIdx = 1;

    if (shopId) { whereSql += `AND shop_id = $${paramIdx++} `; params.push(shopId); }
    if (role) { whereSql += `AND role = $${paramIdx++} `; params.push(role); }
    if (active !== undefined) { whereSql += `AND active = $${paramIdx++} `; params.push(active === 'true'); }

    const { rows } = await query(
      `SELECT id, username, name, email, role, active, shop_id, created_at
       FROM users
       WHERE true ${whereSql}
       ORDER BY created_at DESC
       LIMIT $${paramIdx++} OFFSET $${paramIdx++}`,
      [...params, Number(limit), Number(offset)]
    );

    // Enrich with shop name (no financial data)
    const enriched = [];
    for (const u of rows) {
      const shop = u.shop_id ? await ShopModel.findById(u.shop_id) : null;
      enriched.push({
        ...u,
        shop_name: shop ? shop.name : null,
        shop_slug: shop ? shop.slug : null,
      });
    }

    res.json({ success: true, users: enriched });
  } catch (err) {
    console.error('Platform list users error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to list users' });
  }
});

// Update a user's role or active status (platform:users:update)
router.put('/users/:id', authenticate(), requirePermission('platform:users:update'), requireSuperAdmin(), async (req, res) => {
  try {
    const { id } = req.params;
    const { role, active } = req.body;

    const targetUser = await UserModel.findById(id);
    if (!targetUser) {
      return res.status(404).json({ error: 'Not Found', message: 'User not found' });
    }

    // Cannot deactivate the last super_admin
    if (active === false && targetUser.role === 'super_admin') {
      const { rows } = await query(`SELECT COUNT(*)::int AS cnt FROM users WHERE role = 'super_admin' AND active = true`);
      if (Number(rows[0].cnt) <= 1) {
        return res.status(400).json({ error: 'Bad Request', message: 'Cannot deactivate the last super admin' });
      }
    }

    const updates = {};
    if (role !== undefined) {
      if (!isValidRole(role)) {
        return res.status(400).json({ error: 'Bad Request', message: `Invalid role. Valid roles: ${Object.keys({super_admin:1, owner:1, admin:1, manager:1, staff:1}).join(', ')}` });
      }
      updates.role = role;
    }
    if (active !== undefined) updates.active = active;

    const updated = await UserModel.updateRoleAndStatus(id, targetUser.shop_id, updates);

    res.json({
      success: true,
      user: {
        id: updated.id,
        username: updated.username,
        name: updated.name,
        role: updated.role,
        email: updated.email,
        shop_id: updated.shop_id,
        active: updated.active,
        permissions: getPermissionsForRole(updated.role),
      },
    });
  } catch (err) {
    console.error('Platform update user error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to update user' });
  }
});

// Deactivate a user (platform:users:delete - soft delete)
router.delete('/users/:id', authenticate(), requirePermission('platform:users:delete'), requireSuperAdmin(), async (req, res) => {
  try {
    const { id } = req.params;
    const targetUser = await UserModel.findById(id);
    if (!targetUser) {
      return res.status(404).json({ error: 'Not Found', message: 'User not found' });
    }

    if (targetUser.role === 'super_admin') {
      const { rows } = await query(`SELECT COUNT(*)::int AS cnt FROM users WHERE role = 'super_admin' AND active = true`);
      if (Number(rows[0].cnt) <= 1) {
        return res.status(400).json({ error: 'Bad Request', message: 'Cannot deactivate the last super admin' });
      }
    }

    await UserModel.updateRoleAndStatus(id, targetUser.shop_id, { active: false });
    res.json({ success: true, message: 'User deactivated' });
  } catch (err) {
    console.error('Platform deactivate user error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to deactivate user' });
  }
});

// ---------------------------------------------------------------------------
// Platform: Subscriptions
// ---------------------------------------------------------------------------

// Get subscription status for all shops (platform:subscriptions:read)
router.get('/subscriptions', authenticate(), requirePermission('platform:subscriptions:read'), requireSuperAdmin(), async (req, res) => {
  try {
    const shops = await ShopModel.findAll({ limit: 1000, offset: 0, order: 'created_at DESC' });
    const subscriptions = shops.map(shop => {
      const settings = shop.settings || {};
      return {
        shopId: shop.id,
        shopName: shop.name,
        slug: shop.slug,
        plan: settings.plan || 'trial',
        status: settings.subscription_status || 'active',
        currency: shop.currency,
        country: shop.country,
        taxRate: shop.tax_rate,
        createdAt: shop.created_at,
        updatedAt: shop.updated_at,
      };
    });
    res.json({ success: true, subscriptions });
  } catch (err) {
    console.error('Platform subscriptions error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to get subscriptions' });
  }
});

// ---------------------------------------------------------------------------
// Platform: Statistics (no financial data)
// ---------------------------------------------------------------------------

router.get('/stats', authenticate(), requirePermission('platform:shops:read'), requireSuperAdmin(), async (req, res) => {
  try {
    const { rows: shopRows } = await query(`SELECT COUNT(*)::int AS cnt FROM shops`);
    const { rows: userRows } = await query(`SELECT COUNT(*)::int AS cnt FROM users WHERE active = true`);
    const { rows: inactiveUserRows } = await query(`SELECT COUNT(*)::int AS cnt FROM users WHERE active = false`);
    const { rows: itemRows } = await query(`SELECT COUNT(*)::int AS cnt FROM items`);
    const { rows: saleRows } = await query(`SELECT COUNT(*)::int AS cnt FROM sales`);
    const { rows: superAdminRows } = await query(`SELECT COUNT(*)::int AS cnt FROM users WHERE role = 'super_admin' AND active = true`);

    res.json({
      success: true,
      stats: {
        totalShops: shopRows[0].cnt,
        activeUsers: userRows[0].cnt,
        inactiveUsers: inactiveUserRows[0].cnt,
        totalItems: itemRows[0].cnt,
        totalSales: saleRows[0].cnt,
        totalSuperAdmins: superAdminRows[0].cnt,
      },
    });
  } catch (err) {
    console.error('Platform stats error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to get stats' });
  }
});

export default router;
