import express from 'express';
import { randomBytes, createHash } from 'crypto';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { createRateLimiter, createIpRateLimiter, createCombinedRateLimiter } from '../middleware/rateLimiter.js';
import {
  createUserSession,
  refreshAccessToken,
  invalidateSession,
  invalidateAllUserSessions,
  validateAccessToken,
  createStepUpToken,
  validateStepUpToken,
  ACCESS_TOKEN_TTL,
  REFRESH_TOKEN_TTL,
} from '../middleware/secureTokens.js';
import {
  setAuthCookies,
  clearAuthCookies,
  getRefreshToken,
  getAccessToken,
} from '../middleware/cookies.js';
import { UserModel, ShopModel } from '../models/index.js';
import { generateTOTPSecret, generateRecoveryCodes, verifyTOTP } from '../models/user.js';

// ---------- HaveIBeenPwned (k-anonymity) ----------
async function isPasswordBreached(password) {
  try {
    const sha1 = createHash('sha1').update(password).digest('hex').toUpperCase();
    const prefix = sha1.slice(0, 5);
    const suffix = sha1.slice(5);
    const res = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return false;
    const text = await res.text();
    for (const line of text.split('\n')) {
      const [hashSuffix, count] = line.split(':');
      if (hashSuffix === suffix) return true;
    }
    return false;
  } catch (_) {
    // If the breach API is unavailable, fail closed? No — allow registration
    // but log. In production you may want to fail open/closed based on policy.
    return false;
  }
}

const router = express.Router();

// Argon2id parameters for secure password hashing.
const ARGON2ID_PARAMS = {
  type: argon2.argon2id,
  memoryCost: 65536,   // 64 MiB
  timeCost: 3,         // 3 passes
  parallelism: 4,      // 4 threads
  hashLength: 32,
  saltLength: 16,
};

const DEFAULT_SHOP_ID = 'shop_default';

// ---------------------------------------------------------------------------
// Role-based permission system
// ---------------------------------------------------------------------------

// Every permission in the system. Granular per-module actions.
const ALL_PERMISSIONS = [
  // Inventory
  'inventory:read', 'inventory:create', 'inventory:update', 'inventory:delete',
  // Sales
  'sales:read', 'sales:create', 'sales:cancel', 'sales:return',
  // POS
  'pos:create',
  // Cash drawer
  'cash_drawer:read', 'cash_drawer:create', 'cash_drawer:update',
  // Karigar & Jobs
  'karigar:read', 'karigar:create', 'karigar:update',
  // Production
  'production:read', 'production:create', 'production:update',
  // Accounting
  'accounting:read', 'accounting:create',
  // Settings
  'settings:read', 'settings:update',
  // User management
  'users:read', 'users:create', 'users:update', 'users:delete',
  // Shop management
  'shop:read', 'shop:update',
  // Reports
  'reports:read',
  // Exchanges
  'exchanges:read', 'exchanges:create',
  // Expenses
  'expenses:read', 'expenses:create',
  // Multi-branch
  'branches:read', 'branches:write',
  // Stock counting
  'stock_count:read', 'stock_count:write', 'stock_adjust:write',
  // Purchase returns
  'purchase_returns:read', 'purchase_returns:create',
  // Stock transfers
  'stock_transfers:read', 'stock_transfers:write',
  // Bank reconciliation
  'bank_reconciliation:read', 'bank_reconciliation:write',
  // Backup
  'backup:read', 'backup:write', 'backup:verify',
];

// Role hierarchy (higher = more powerful). Used to prevent users from
// granting themselves or others equal/higher roles.
const ROLE_HIERARCHY = {
  super_admin: 5,
  owner: 4,
  admin: 3,
  manager: 2,
  staff: 1,
};

// Super admin gets every permission plus platform-level permissions.
const SUPER_ADMIN_PERMISSIONS = [
  ...ALL_PERMISSIONS,
  // Platform-level permissions (no shop_id scope)
  'platform:shops:read', 'platform:shops:create', 'platform:shops:update', 'platform:shops:delete',
  'platform:users:read', 'platform:users:update', 'platform:users:delete',
  'platform:subscriptions:read',
];

// Role -> permissions mapping. Owner gets every permission.
const ROLE_PERMISSIONS = {
  super_admin: SUPER_ADMIN_PERMISSIONS,
  owner: [...ALL_PERMISSIONS],
  admin: [
    'inventory:read', 'inventory:create', 'inventory:update', 'inventory:delete',
    'sales:read', 'sales:create', 'sales:cancel', 'sales:return',
    'pos:create',
    'cash_drawer:read', 'cash_drawer:create', 'cash_drawer:update',
    'karigar:read', 'karigar:create', 'karigar:update',
    'production:read', 'production:create', 'production:update',
    'accounting:read', 'accounting:create',
    'settings:read', 'settings:update',
    'users:read', 'users:create', 'users:update',
    'shop:read',
    'reports:read',
    'exchanges:read', 'exchanges:create',
    'expenses:read', 'expenses:create',
    'branches:read', 'branches:write',
    'stock_count:read', 'stock_count:write', 'stock_adjust:write',
    'purchase_returns:read', 'purchase_returns:create',
    'stock_transfers:read', 'stock_transfers:write',
    'bank_reconciliation:read', 'bank_reconciliation:write',
    'backup:read', 'backup:write', 'backup:verify',
  ],
  manager: [
    'inventory:read', 'inventory:create', 'inventory:update',
    'sales:read', 'sales:create',
    'pos:create',
    'cash_drawer:read', 'cash_drawer:create',
    'karigar:read', 'karigar:create', 'karigar:update',
    'production:read', 'production:create', 'production:update',
    'settings:read',
    'users:read',
    'shop:read',
    'reports:read',
    'exchanges:read', 'exchanges:create',
    'expenses:read', 'expenses:create',
    'branches:read', 'branches:write',
    'stock_count:read', 'stock_count:write', 'stock_adjust:write',
    'purchase_returns:read', 'purchase_returns:create',
    'stock_transfers:read', 'stock_transfers:write',
    'bank_reconciliation:read', 'bank_reconciliation:write',
  ],
  staff: [
    'inventory:read',
    'sales:read',
    'pos:create',
    'cash_drawer:read',
    'karigar:read',
    'production:read',
    'settings:read',
    'users:read',
    'shop:read',
    'reports:read',
    'exchanges:read',
    'expenses:read',
  ],
};

function getPermissionsForRole(role) {
  return ROLE_PERMISSIONS[role] || ROLE_PERMISSIONS.staff;
}

function canManageRole(actorRole, targetRole) {
  // An actor can only manage roles strictly below their own in the hierarchy.
  // Owners can manage anyone; staff cannot manage anyone.
  const actorLevel = ROLE_HIERARCHY[actorRole] || 0;
  const targetLevel = ROLE_HIERARCHY[targetRole] || 0;
  return actorLevel > targetLevel;
}

function hasPermission(user, permission) {
  if (!user) return false;
  const perms = getPermissionsForRole(user.role);
  return perms.includes(permission);
}

function requirePermission(permission) {
  return (req, res, next) => {
    if (!req.user || !hasPermission(req.user, permission)) {
      return res.status(403).json({
        error: 'Forbidden',
        message: `Insufficient permissions: ${permission} required`,
        code: 'INSUFFICIENT_PERMISSIONS',
        required: permission,
      });
    }
    next();
  };
}

// Validate role against known roles
function isValidRole(role) {
  return Object.keys(ROLE_HIERARCHY).includes(role);
}

function generateCsrfToken() {
  return randomBytes(32).toString('hex');
}

// No default users are created automatically. The first admin user must be
// created explicitly through the registration endpoint or via database seeding.
async function ensureDefaultShop() {
  let shop = await ShopModel.findById(DEFAULT_SHOP_ID);
  if (!shop) {
    shop = await ShopModel.create({
      id: DEFAULT_SHOP_ID,
      name: 'RatnaOS Jewellery',
      slug: 'ratnaos',
      currency: 'NPR',
      country: 'NP',
      tax_rate: 13,
      tax_label: 'VAT',
      weight_unit: 'tola',
      calendar: 'bs',
      vat_number: '',
      settings: {},
    });
  }
  return shop;
}

async function initUsers() {
  const shop = await ensureDefaultShop();
  // No default users are provisioned automatically. The first admin must be
  // created through /api/auth/register or via explicit database seeding.
  return shop;
}

function randomUUID() {
  return crypto.randomUUID();
}

const loginLimiter = createCombinedRateLimiter(
  createRateLimiter({
    category: 'auth',
    endpoint: 'login',
    keyPrefix: 'login',
    getAccountId: (req) => req.body?.username,
  }),
  createIpRateLimiter({ category: 'auth' })
);

const registerLimiter = createCombinedRateLimiter(
  createRateLimiter({
    category: 'auth',
    endpoint: 'register',
    keyPrefix: 'register',
  }),
  createIpRateLimiter({ category: 'auth' })
);

const passwordResetLimiter = createCombinedRateLimiter(
  createRateLimiter({
    category: 'auth',
    endpoint: 'passwordReset',
    keyPrefix: 'pwreset',
    getAccountId: (req) => req.body?.username || req.body?.email,
  }),
  createIpRateLimiter({ category: 'auth' })
);

const tokenRefreshLimiter = createCombinedRateLimiter(
  createRateLimiter({
    category: 'auth',
    endpoint: 'tokenRefresh',
    keyPrefix: 'tokenrefresh',
    getAccountId: (req) => getRefreshToken(req),
  }),
  createIpRateLimiter({ category: 'auth' })
);

const logoutLimiter = createCombinedRateLimiter(
  createRateLimiter({
    category: 'auth',
    endpoint: 'logout',
    keyPrefix: 'logout',
    getAccountId: (req) => req.user?.username,
  }),
  createIpRateLimiter({ category: 'auth' })
);

router.post('/login', loginLimiter, async (req, res) => {
  try {
    const { username, password, shopId, mfa_code } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Bad Request', message: 'Username and password are required' });
    }

    const shopIdResolved = shopId || DEFAULT_SHOP_ID;

    // Account lockout check
    const isLocked = await UserModel.isLocked(shopIdResolved, username);
    if (isLocked) {
      return res.status(423).json({
        error: 'Locked',
        message: 'Account is locked due to multiple failed login attempts. Try again later.',
        code: 'ACCOUNT_LOCKED',
      });
    }

    const user = await UserModel.findByUsername(shopIdResolved, username);
    if (!user || !user.active) {
      await UserModel.incrementFailedLogin(username, shopIdResolved);
      return res.status(401).json({ error: 'Unauthorized', message: 'Invalid credentials' });
    }

    const validPassword = await argon2.verify(user.password_hash, password);
    if (!validPassword) {
      await UserModel.incrementFailedLogin(username, shopIdResolved);
      return res.status(401).json({ error: 'Unauthorized', message: 'Invalid credentials' });
    }

    // Password valid — check MFA
    const mfaConfig = await UserModel.getMFAConfig(username, shopIdResolved);
    const mfaRequired = mfaConfig && mfaConfig.mfa_enabled;

    if (mfaRequired) {
      // MFA enabled: require TOTP code to complete login
      if (!mfa_code) {
        return res.status(200).json({
          success: false,
          mfa_required: true,
          message: 'MFA verification required',
          code: 'MFA_REQUIRED',
        });
      }

      const mfaValid = await UserModel.verifyMFACode(username, shopIdResolved, mfa_code);
      if (!mfaValid) {
        await UserModel.incrementFailedLogin(username, shopIdResolved);
        return res.status(401).json({ error: 'Unauthorized', message: 'Invalid MFA code' });
      }
    }

    // Authentication complete — reset failed attempts and create session
    await UserModel.resetFailedLogin(username, shopIdResolved);

    const metadata = { ip: req.ip, userAgent: req.get('User-Agent') };
    const session = await createUserSession({ ...user, shop_id: user.shop_id }, metadata);
    const csrfToken = generateCsrfToken();
    setAuthCookies(res, {
      accessToken: session.accessToken,
      refreshToken: session.refreshTokenJwt,
      sessionId: session.sessionId,
      csrfToken,
    });

    res.json({
      success: true,
      shopId: user.shop_id,
      mfa_required: false,
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
        email: user.email,
        mustChangePassword: user.must_change_password,
        permissions: getPermissionsForRole(user.role),
      },
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      expiresIn: session.expiresIn,
      csrfToken,
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'An error occurred during login' });
  }
});

router.post('/register', registerLimiter, async (req, res) => {
  try {
    const { username, password, role, name, email } = req.body;
    if (!username || !password || !role || !name) {
      return res.status(400).json({ error: 'Bad Request', message: 'Username, password, role, and name are required' });
    }

    // Self-registration is restricted to non-privileged roles. Admin,
    // owner, and super_admin roles can only be assigned through the
    // platform/shops API by an existing super_admin, preventing privilege
    // escalation via self-registration.
    const SELF_REGISTRATION_ROLES = ['manager', 'sales', 'production', 'accountant', 'viewer', 'staff'];
    if (!SELF_REGISTRATION_ROLES.includes(role)) {
      return res.status(400).json({ error: 'Bad Request', message: 'Invalid role for self-registration' });
    }

    // Self-registration always assigns to the default shop. shopId from the
    // request body is ignored to prevent cross-shop user injection.
    // Super-admin registration is handled via shop provisioning + user creation
    // through the shops API, not through self-registration.
    const shopIdResolved = DEFAULT_SHOP_ID;
    const existing = await UserModel.findByUsername(shopIdResolved, username);
    if (existing) {
      return res.status(409).json({ error: 'Conflict', message: 'Username already exists' });
    }
    if (password.length < 10) {
      return res.status(400).json({ error: 'Bad Request', message: 'Password must be at least 10 characters' });
    }

    const breached = await isPasswordBreached(password);
    if (breached) {
      return res.status(400).json({ error: 'Bad Request', message: 'This password has appeared in a data breach. Please choose a different password.' });
    }

    const passwordHash = await argon2.hash(password, ARGON2ID_PARAMS);
    const user = await UserModel.create({
      id: randomUUID(),
      shop_id: shopIdResolved,
      username,
      passwordHash,
      role,
      name,
      email: email || '',
      active: true,
      mustChangePassword: true,
    });

    const metadata = { ip: req.ip, userAgent: req.get('User-Agent') };
    const session = await createUserSession(user, metadata);
    const csrfToken = generateCsrfToken();
    setAuthCookies(res, {
      accessToken: session.accessToken,
      refreshToken: session.refreshTokenJwt,
      sessionId: session.sessionId,
      csrfToken,
    });

    res.status(201).json({
      success: true,
      shopId: user.shop_id,
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
        email: user.email,
        mustChangePassword: user.mustChangePassword,
      },
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      expiresIn: session.expiresIn,
      csrfToken,
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'An error occurred during registration' });
  }
});

router.post('/password/reset', passwordResetLimiter, async (req, res) => {
  try {
    const { username, currentPassword, newPassword, shopId } = req.body;
    if (!username || !currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Bad Request', message: 'Username, current password, and new password are required' });
    }

    const shopIdResolved = shopId || DEFAULT_SHOP_ID;
    const user = await UserModel.findByUsername(shopIdResolved, username);
    if (!user || !user.active) {
      return res.status(401).json({ error: 'Unauthorized', message: 'Invalid credentials' });
    }

    const validPassword = await argon2.verify(user.passwordHash, currentPassword);
    if (!validPassword) {
      return res.status(401).json({ error: 'Unauthorized', message: 'Invalid credentials' });
    }
    if (newPassword.length < 10) {
      return res.status(400).json({ error: 'Bad Request', message: 'Password must be at least 10 characters' });
    }

    const breached = await isPasswordBreached(newPassword);
    if (breached) {
      return res.status(400).json({ error: 'Bad Request', message: 'This password has appeared in a data breach. Please choose a different password.' });
    }

    const passwordHash = await argon2.hash(newPassword, ARGON2ID_PARAMS);
    await UserModel.updatePassword(user.id, passwordHash);
    await invalidateAllUserSessions(user.username, null, 'password_change');

    res.json({ success: true, message: 'Password updated successfully. Please log in again.' });
  } catch (err) {
    console.error('Password reset error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'An error occurred during password reset' });
  }
});

router.post('/token/refresh', tokenRefreshLimiter, async (req, res) => {
  try {
    const refreshToken = getRefreshToken(req) || req.body?.refreshToken;
    if (!refreshToken) {
      return res.status(400).json({ error: 'Bad Request', message: 'Refresh token is required' });
    }

    const decoded = jwt.decode(refreshToken);
    if (!decoded || !decoded.sub) {
      return res.status(401).json({ error: 'Unauthorized', message: 'Invalid refresh token' });
    }

    const user = await UserModel.findById(decoded.sub);
    if (!user || !user.active) {
      return res.status(401).json({ error: 'Unauthorized', message: 'User not found or inactive' });
    }

    const result = await refreshAccessToken(refreshToken, user, {
      ip: req.ip,
      userAgent: req.get('User-Agent'),
    });
    if (!result.success) {
      return res.status(401).json({ error: 'Unauthorized', message: result.error });
    }

    const csrfToken = generateCsrfToken();
    setAuthCookies(res, {
      accessToken: result.accessToken,
      refreshToken: result.refreshTokenJwt,
      sessionId: result.sessionId,
      csrfToken,
    });

    res.json({
      success: true,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      expiresIn: result.expiresIn,
      csrfToken,
    });
  } catch (err) {
    console.error('Token refresh error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'An error occurred during token refresh' });
  }
});

router.post('/logout', logoutLimiter, async (req, res) => {
  try {
    const accessToken = getAccessToken(req);
    if (accessToken) {
      const validation = await validateAccessToken(accessToken, false);
      if (validation.valid && validation.decoded?.jti) {
        await invalidateSession(validation.decoded.jti, validation.decoded.sub, 'logout');
      }
    }
    clearAuthCookies(res);
    res.json({ success: true, message: 'Logged out successfully' });
  } catch (err) {
    console.error('Logout error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'An error occurred during logout' });
  }
});

router.post('/step-up', async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthorized', message: 'Authentication required' });
    }
    const { operation, password } = req.body;
    if (!operation || !password) {
      return res.status(400).json({ error: 'Bad Request', message: 'Operation and password are required' });
    }
    const validOperations = ['delete_user', 'change_role', 'export_data', 'financial_approval', 'settings_change'];
    if (!validOperations.includes(operation)) {
      return res.status(400).json({ error: 'Bad Request', message: 'Invalid operation' });
    }
    const user = await UserModel.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: 'Not Found', message: 'User not found' });
    }
    const validPassword = await argon2.verify(user.passwordHash, password);
    if (!validPassword) {
      return res.status(401).json({ error: 'Unauthorized', message: 'Invalid password' });
    }
    const accessToken = getAccessToken(req);
    const validation = await validateAccessToken(accessToken, false);
    if (!validation.valid) {
      return res.status(401).json({ error: 'Unauthorized', message: 'Invalid session' });
    }
    const stepUp = await createStepUpToken(user, validation.decoded.sid, operation);
    res.json({
      success: true,
      stepUpToken: stepUp.stepUpToken,
      expiresIn: stepUp.expiresIn,
      operation,
    });
  } catch (err) {
    console.error('Step-up error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'An error occurred during step-up authentication' });
  }
});

router.post('/authenticate-token', async (req, res) => {
  try {
    const token = getAccessToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Unauthorized', message: 'Access token required' });
    }
    const result = await validateAccessToken(token);
    if (!result.valid) {
      return res.status(401).json({ error: 'Unauthorized', message: result.error || 'Invalid token' });
    }
    const user = await UserModel.findById(result.decoded.sub);
    if (!user || !user.active) {
      return res.status(403).json({ error: 'Forbidden', message: 'User not found or inactive' });
    }
    res.json({ success: true, user: { id: user.id, username: user.username, role: user.role, shop_id: user.shop_id, permissions: getPermissionsForRole(user.role) } });
  } catch (err) {
    res.status(500).json({ error: 'Internal Server Error', message: 'Token validation failed' });
  }
});

export async function authContext(req) {
  const token = getAccessToken(req);
  if (!token) {
    const err = new Error('Unauthorized');
    err.status = 401;
    err.message = 'Access token required';
    throw err;
  }
  const result = await validateAccessToken(token);
  if (!result.valid) {
    const err = new Error(result.expired ? 'Token expired' : (result.error || 'Invalid token'));
    err.status = result.expired ? 401 : 403;
    throw err;
  }
  const { decoded } = result;
  const user = await UserModel.findByUsername(decoded.shop_id || DEFAULT_SHOP_ID, decoded.sub);
  if (!user || !user.active) {
    const err = new Error('User not found or inactive');
    err.status = 403;
    throw err;
  }
  return {
    user: {
      id: user.id,
      username: user.username,
      role: user.role,
      name: user.name,
      shop_id: user.shop_id,
      active: user.active,
      permissions: getPermissionsForRole(user.role),
    },
    shopId: user.shop_id,
  };
}

export function checkRole(user, ...roles) {
  if (!user || !roles.includes(user.role)) {
    const err = new Error('Insufficient permissions');
    err.status = 403;
    throw err;
  }
  return true;
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden', message: 'Insufficient permissions' });
    }
    next();
  };
}

export function requireShop() {
  return (req, res, next) => {
    // Shop ID is resolved from the authenticated user's session (JWT), NEVER
    // from a client-provided X-Shop-Id header. The header may be sent by the
    // frontend for informational purposes but is never trusted for authz.
    const shopId = req.user && req.user.shop_id;
    if (!shopId) {
      return res.status(400).json({ error: 'Bad Request', message: 'Shop ID is required' });
    }
    req.shopId = shopId;
    next();
  };
}

export function requireStepUp(operation) {
  return async (req, res, next) => {
    const stepUpToken = req.headers['x-step-up-token'] || req.body?.stepUpToken;
    if (!stepUpToken) {
      return res.status(403).json({
        error: 'Forbidden',
        message: 'Step-up authentication required',
        code: 'STEP_UP_REQUIRED',
        operation,
      });
    }
    const result = await validateStepUpToken(stepUpToken, operation);
    if (!result.valid) {
      return res.status(403).json({
        error: 'Forbidden',
        message: result.error || 'Invalid step-up token',
        code: 'STEP_UP_INVALID',
      });
    }
    req.stepUp = result.decoded;
    next();
  };
}

export function authenticate() {
  return async (req, res, next) => {
    try {
      const ctx = await authContext(req);
      req.user = ctx.user;
      req.shopId = ctx.shopId;
      next();
    } catch (err) {
      const status = err.status || 500;
      res.status(status).json({ error: err.message || 'Authentication failed', code: 'AUTH_FAILED' });
    }
  };
}

// ==================== MFA / TOTP ====================

router.post('/mfa/enable', authenticate(), async (req, res) => {
  try {
    const { user, shopId } = req;
    const mfaConfig = await UserModel.getMFAConfig(user.username, shopId);
    if (mfaConfig && mfaConfig.mfa_enabled) {
      return res.status(400).json({ error: 'Bad Request', message: 'MFA is already enabled' });
    }
    const secret = generateTOTPSecret();
    const recoveryCodes = generateRecoveryCodes();
    await UserModel.setMFASecret(user.username, shopId, secret, recoveryCodes);
    res.json({
      success: true,
      secret,
      issuer: 'RatnaOS',
      account: user.username,
      recovery_codes: recoveryCodes,
      message: 'Save recovery codes. They cannot be retrieved again.',
    });
  } catch (err) {
    console.error('MFA enable error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to enable MFA' });
  }
});

router.post('/mfa/verify', authenticate(), async (req, res) => {
  try {
    const { user, shopId } = req;
    const { code } = req.body;
    if (!code) {
      return res.status(400).json({ error: 'Bad Request', message: 'MFA code is required' });
    }
    const mfaConfig = await UserModel.getMFAConfig(user.username, shopId);
    if (!mfaConfig || !mfaConfig.mfa_secret) {
      return res.status(400).json({ error: 'Bad Request', message: 'MFA setup not initiated' });
    }
    const valid = verifyTOTP(mfaConfig.mfa_secret, code);
    if (!valid) {
      return res.status(401).json({ error: 'Unauthorized', message: 'Invalid MFA code' });
    }
    await UserModel.enableMFA(user.username, shopId);
    res.json({ success: true, message: 'MFA enabled successfully' });
  } catch (err) {
    console.error('MFA verify error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to verify MFA' });
  }
});

router.post('/mfa/disable', authenticate(), async (req, res) => {
  try {
    const { user, shopId } = req;
    const { code, password } = req.body;
    if (!code || !password) {
      return res.status(400).json({ error: 'Bad Request', message: 'MFA code and password are required' });
    }
    // Verify password
    const userRecord = await UserModel.findByUsername(shopId, user.username);
    if (!userRecord) {
      return res.status(404).json({ error: 'Not Found', message: 'User not found' });
    }
    const validPassword = await argon2.verify(userRecord.password_hash, password);
    if (!validPassword) {
      return res.status(401).json({ error: 'Unauthorized', message: 'Invalid password' });
    }
    // Verify MFA code
    const mfaValid = await UserModel.verifyMFACode(user.username, shopId, code);
    if (!mfaValid) {
      return res.status(401).json({ error: 'Unauthorized', message: 'Invalid MFA code' });
    }
    await UserModel.disableMFA(user.username, shopId);
    res.json({ success: true, message: 'MFA disabled successfully' });
  } catch (err) {
    console.error('MFA disable error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to disable MFA' });
  }
});

router.get('/mfa/qr', authenticate(), async (req, res) => {
  try {
    const { user, shopId } = req;
    const mfaConfig = await UserModel.getMFAConfig(user.username, shopId);
    if (!mfaConfig || !mfaConfig.mfa_secret) {
      return res.status(400).json({ error: 'Bad Request', message: 'MFA setup not initiated' });
    }
    const encodedIssuer = encodeURIComponent('RatnaOS');
    const encodedAccount = encodeURIComponent(user.username);
    const otpauth = `otpauth://totp/${encodedIssuer}:${encodedAccount}?secret=${mfaConfig.mfa_secret}&issuer=${encodedIssuer}`;
    res.json({ success: true, otpauth_url: otpauth });
  } catch (err) {
    console.error('MFA QR error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to generate QR URL' });
  }
});

export { initUsers, DEFAULT_SHOP_ID, ACCESS_TOKEN_TTL, REFRESH_TOKEN_TTL, getPermissionsForRole, hasPermission, requirePermission, isValidRole, canManageRole, ALL_PERMISSIONS, ROLE_HIERARCHY, ROLE_PERMISSIONS };
export default router;
