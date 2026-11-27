import express from 'express';
import { randomUUID } from 'crypto';
import argon2 from 'argon2';
import { query } from '../config/db.js';
import { authenticate, requirePermission, isValidRole, canManageRole, getPermissionsForRole } from './auth.js';
import { ShopModel, UserModel } from '../models/index.js';

const ARGON2ID_PARAMS = {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 4,
  hashLength: 32,
  saltLength: 16,
};

const router = express.Router();

// Valid roles for user management within a shop
const MANAGEABLE_ROLES = ['owner', 'admin', 'manager', 'staff'];

// ---------------------------------------------------------------------------
// Shop-level routes
// ---------------------------------------------------------------------------

// List all shops (super_admin / shop:read)
router.get('/', authenticate(), requirePermission('shop:read'), async (req, res) => {
  try {
    const shops = await ShopModel.findAll();
    res.json({ success: true, shops });
  } catch (err) {
    console.error('List shops error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to list shops' });
  }
});

// Create a new shop (super_admin / shop:update)
router.post('/', authenticate(), requirePermission('shop:update'), async (req, res) => {
  try {
    const { name, slug, currency = 'NPR', country = 'NP', tax_rate = 13, tax_label = 'VAT', weight_unit = 'tola', calendar = 'bs', vat_number = '', settings = {} } = req.body;

    if (!name || !slug) {
      return res.status(400).json({ error: 'Bad Request', message: 'Name and slug are required' });
    }

    const existing = await ShopModel.findBySlug(slug);
    if (existing) {
      return res.status(409).json({ error: 'Conflict', message: 'Business slug already exists' });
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
      settings,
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

    // Seed default walk-in customer for the new shop
    await query(
      `INSERT INTO customers (id, shop_id, name, phone, email, address, status, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (id) DO NOTHING`,
      [`cust_walkin_${shop.id}`, shop.id, 'Walk-in Customer', '', '', '', 'active', null]
    );

    res.status(201).json({ success: true, shop });
  } catch (err) {
    console.error('Create shop error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to create shop' });
  }
});

// Get a single shop (shop member with shop:read)
router.get('/:id', authenticate(), requirePermission('shop:read'), async (req, res) => {
  try {
    const { shopId } = req;
    const { id } = req.params;

    if (id !== shopId && !req.user.permissions.includes('shop:read')) {
      return res.status(403).json({ error: 'Forbidden', message: 'Access denied to this shop' });
    }

    const shop = await ShopModel.findById(id);
    if (!shop) {
      return res.status(404).json({ error: 'Not Found', message: 'Shop not found' });
    }

    res.json({ success: true, shop });
  } catch (err) {
    console.error('Get shop error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to get shop' });
  }
});

// Update shop settings (shop:update)
router.put('/:id', authenticate(), requirePermission('shop:update'), async (req, res) => {
  try {
    const { shopId } = req;
    const { id } = req.params;
    const { name, currency, country, tax_rate, tax_label, weight_unit, calendar, vat_number, settings } = req.body;

    const shop = await ShopModel.findById(id);
    if (!shop) {
      return res.status(404).json({ error: 'Not Found', message: 'Shop not found' });
    }

    if (id !== shopId && !req.user.permissions.includes('shop:update')) {
      return res.status(403).json({ error: 'Forbidden', message: 'Access denied to this shop' });
    }

    const updateData = {};
    if (name !== undefined) updateData.name = name;
    if (currency !== undefined) updateData.currency = currency;
    if (country !== undefined) updateData.country = country;
    if (tax_rate !== undefined) updateData.tax_rate = Number(tax_rate);
    if (tax_label !== undefined) updateData.tax_label = tax_label;
    if (weight_unit !== undefined) updateData.weight_unit = weight_unit;
    if (calendar !== undefined) updateData.calendar = calendar;
    if (vat_number !== undefined) updateData.vat_number = vat_number;
    if (settings !== undefined) updateData.settings = settings;

    await ShopModel.update(id, updateData, id);
    const updated = await ShopModel.findById(id);

    res.json({ success: true, shop: updated });
  } catch (err) {
    console.error('Update shop error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to update shop' });
  }
});

// ---------------------------------------------------------------------------
// User management within a shop
// ---------------------------------------------------------------------------

// List users in a shop (users:read)
router.get('/:shopId/users', authenticate(), requirePermission('users:read'), async (req, res) => {
  try {
    const { shopId } = req.params;

    if (shopId !== req.shopId && !req.user.permissions.includes('users:read')) {
      return res.status(403).json({ error: 'Forbidden', message: 'Access denied to this shop' });
    }

    const users = await UserModel.findByShop(shopId);
    res.json({ success: true, users });
  } catch (err) {
    console.error('List shop users error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to list users' });
  }
});

// Invite/create a user in a shop (users:create)
router.post('/:shopId/users', authenticate(), requirePermission('users:create'), async (req, res) => {
  try {
    const { shopId } = req.params;
    const { username, password, role, name, email } = req.body;

    if (!username || !password || !role || !name) {
      return res.status(400).json({ error: 'Bad Request', message: 'Username, password, role, and name are required' });
    }

    if (!isValidRole(role)) {
      return res.status(400).json({ error: 'Bad Request', message: `Invalid role. Valid roles: ${Object.keys(MANAGEABLE_ROLES).join(', ')}` });
    }

    // Actor cannot create a user with a role at or above their own level
    if (!canManageRole(req.user.role, role)) {
      return res.status(403).json({ error: 'Forbidden', message: 'Cannot create user with this role' });
    }

    const shop = await ShopModel.findById(shopId);
    if (!shop) {
      return res.status(404).json({ error: 'Not Found', message: 'Shop not found' });
    }

    if (shopId !== req.shopId && !req.user.permissions.includes('users:create')) {
      return res.status(403).json({ error: 'Forbidden', message: 'Access denied to this shop' });
    }

    const existing = await UserModel.findByUsername(shopId, username);
    if (existing) {
      return res.status(409).json({ error: 'Conflict', message: 'Username already exists in this shop' });
    }

    if (email) {
      const existingEmail = await UserModel.findByEmail(shopId, email);
      if (existingEmail) {
        return res.status(409).json({ error: 'Conflict', message: 'Email already exists in this shop' });
      }
    }

    if (password.length < 10) {
      return res.status(400).json({ error: 'Bad Request', message: 'Password must be at least 10 characters' });
    }

    const passwordHash = await argon2.hash(password, ARGON2ID_PARAMS);
    const user = await UserModel.create({
      id: randomUUID(),
      shop_id: shopId,
      username,
      passwordHash,
      role,
      name,
      email: email || '',
      active: true,
      mustChangePassword: true,
    });

    res.status(201).json({
      success: true,
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
        email: user.email,
        shop_id: user.shop_id,
        active: user.active,
        permissions: getPermissionsForRole(user.role),
      },
    });
  } catch (err) {
    console.error('Create shop user error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to create user' });
  }
});

// Update a user's role or active status (users:update)
router.put('/:shopId/users/:userId', authenticate(), requirePermission('users:update'), async (req, res) => {
  try {
    const { shopId, userId } = req.params;
    const { role, active } = req.body;

    if (shopId !== req.shopId && !req.user.permissions.includes('users:update')) {
      return res.status(403).json({ error: 'Forbidden', message: 'Access denied to this shop' });
    }

    if (userId === req.user.id) {
      return res.status(400).json({ error: 'Bad Request', message: 'Cannot modify your own account via this endpoint' });
    }

    const targetUser = await UserModel.findById(userId, shopId);
    if (!targetUser) {
      return res.status(404).json({ error: 'Not Found', message: 'User not found in this shop' });
    }

    if (role && !canManageRole(req.user.role, role)) {
      return res.status(403).json({ error: 'Forbidden', message: 'Cannot assign this role' });
    }

    if (active === false && targetUser.role === 'owner') {
      const ownerCount = await queryOwnerCount(shopId);
      if (ownerCount <= 1) {
        return res.status(400).json({ error: 'Bad Request', message: 'Cannot deactivate the last owner' });
      }
    }

    const updates = {};
    if (role !== undefined) updates.role = role;
    if (active !== undefined) updates.active = active;

    const updated = await UserModel.updateRoleAndStatus(userId, shopId, updates);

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
    console.error('Update shop user error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to update user' });
  }
});

// Deactivate a user (users:delete - soft delete via active=false)
router.delete('/:shopId/users/:userId', authenticate(), requirePermission('users:delete'), async (req, res) => {
  try {
    const { shopId, userId } = req.params;

    if (shopId !== req.shopId && !req.user.permissions.includes('users:delete')) {
      return res.status(403).json({ error: 'Forbidden', message: 'Access denied to this shop' });
    }

    if (userId === req.user.id) {
      return res.status(400).json({ error: 'Bad Request', message: 'Cannot deactivate your own account' });
    }

    const targetUser = await UserModel.findById(userId, shopId);
    if (!targetUser) {
      return res.status(404).json({ error: 'Not Found', message: 'User not found in this shop' });
    }

    if (!canManageRole(req.user.role, targetUser.role)) {
      return res.status(403).json({ error: 'Forbidden', message: 'Cannot deactivate this user' });
    }

    if (targetUser.role === 'owner') {
      const ownerCount = await queryOwnerCount(shopId);
      if (ownerCount <= 1) {
        return res.status(400).json({ error: 'Bad Request', message: 'Cannot deactivate the last owner' });
      }
    }

    await UserModel.updateRoleAndStatus(userId, shopId, { active: false });

    res.json({ success: true, message: 'User deactivated' });
  } catch (err) {
    console.error('Deactivate shop user error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to deactivate user' });
  }
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function queryOwnerCount(shopId) {
  const { rows } = await query(`SELECT COUNT(*)::int AS cnt FROM users WHERE shop_id = $1 AND role = 'owner' AND active = true`, [shopId]);
  return rows[0].cnt;
}

export default router;
