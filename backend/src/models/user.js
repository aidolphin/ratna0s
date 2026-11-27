import crypto from 'crypto';
import { BaseModel } from './base.js';
import { query } from './base.js';

// ---------- TOTP (RFC 6238) ----------
const BASE32_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function base32Decode(input) {
  let bits = '';
  for (const ch of input.toUpperCase()) {
    const idx = BASE32_CHARS.indexOf(ch);
    if (idx === -1) continue;
    bits += idx.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.substring(i, i + 8), 2));
  }
  return new Uint8Array(bytes);
}

function generateTOTPSecret() {
  const random = crypto.randomBytes(10);
  let secret = '';
  for (const b of random) {
    secret += BASE32_CHARS[b % 32];
  }
  return secret;
}

function verifyTOTP(secret, code, window = 1) {
  const key = base32Decode(secret);
  const timeStep = 30;
  const currentTime = Math.floor(Date.now() / 1000);
  for (let offset = -window; offset <= window; offset++) {
    const counter = Math.floor((currentTime + offset) / timeStep);
    const counterBuf = new Uint8Array(8);
    for (let i = 7; i >= 0; i--) {
      counterBuf[i] = counter & 0xff;
      counter >>= 8;
    }
    const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
    const offsetByte = hmac[hmac.length - 1] & 0x0f;
    const binary =
      ((hmac[offsetByte] & 0x7f) << 24) |
      ((hmac[offsetByte + 1] & 0xff) << 16) |
      ((hmac[offsetByte + 2] & 0xff) << 8) |
      (hmac[offsetByte + 3] & 0xff);
    const otp = (binary % 1000000).toString().padStart(6, '0');
    if (otp === code) return true;
  }
  return false;
}

function generateRecoveryCodes(count = 8) {
  const codes = [];
  for (let i = 0; i < count; i++) {
    codes.push(crypto.randomBytes(4).toString('hex').toUpperCase().match(/.{1,4}/g).join('-'));
  }
  return codes;
}

export const UserModel = {
  ...BaseModel('users'),

  async create(data) {
    const mapped = {
      ...data,
      password_hash: data.passwordHash,
      must_change_password: data.mustChangePassword !== false,
    };
    delete mapped.passwordHash;
    delete mapped.mustChangePassword;
    return BaseModel('users').create(mapped);
  },

  async findByUsername(shopId, username) {
    const { rows } = await query(`SELECT * FROM users WHERE shop_id = $1 AND username = $2 LIMIT 1`, [shopId, username]);
    return rows[0] || null;
  },

  async findByEmail(shopId, email) {
    if (!email) return null;
    const { rows } = await query(`SELECT * FROM users WHERE shop_id = $1 AND email = $2 LIMIT 1`, [shopId, email]);
    return rows[0] || null;
  },

  async findByShop(shopId, { limit = 100, offset = 0, order = 'created_at DESC' } = {}) {
    const { rows } = await query(
      `SELECT * FROM users WHERE shop_id = $1 ORDER BY ${order} LIMIT $2 OFFSET $3`,
      [shopId, limit, offset]
    );
    return rows.map(r => ({
      id: r.id,
      username: r.username,
      name: r.name,
      email: r.email,
      role: r.role,
      active: r.active,
      shop_id: r.shop_id,
      created_at: r.created_at,
      updated_at: r.updated_at,
      last_login: r.last_login,
      must_change_password: r.must_change_password,
      mfa_enabled: r.mfa_enabled,
      failed_login_attempts: r.failed_login_attempts,
      locked_until: r.locked_until,
    }));
  },

  async countByShop(shopId) {
    const { rows } = await query(`SELECT COUNT(*)::int AS cnt FROM users WHERE shop_id = $1`, [shopId]);
    return rows[0].cnt;
  },

  async updatePassword(id, passwordHash) {
    await query(`UPDATE users SET password_hash = $1, must_change_password = false, updated_at = now() WHERE id = $2`, [passwordHash, id]);
    return this.findById(id);
  },

  async updateRoleAndStatus(id, shopId, updates) {
    const fields = [];
    const params = [];
    let paramIdx = 1;

    if (updates.role !== undefined) {
      fields.push(`role = $${paramIdx++}`);
      params.push(updates.role);
    }
    if (updates.active !== undefined) {
      fields.push(`active = $${paramIdx++}`);
      params.push(updates.active);
    }
    if (fields.length === 0) return this.findById(id, shopId);

    fields.push(`updated_at = now()`);
    params.push(id, shopId);

    await query(
      `UPDATE users SET ${fields.join(', ')} WHERE id = $${paramIdx} AND shop_id = $${paramIdx + 1}`,
      params
    );
    return this.findById(id, shopId);
  },

  async findByEmailAcrossShops(email) {
    if (!email) return null;
    const { rows } = await query(`SELECT * FROM users WHERE email = $1 LIMIT 1`, [email]);
    return rows[0] || null;
  },

  // ---------- Account lockout ----------
  async incrementFailedLogin(username, shopId) {
    const user = await this.findByUsername(shopId, username);
    if (!user) return;
    const attempts = Number(user.failed_login_attempts || 0) + 1;
    const lockedUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
    await query(
      `UPDATE users SET failed_login_attempts = $1, locked_until = $2, updated_at = now() WHERE id = $3`,
      [attempts, lockedUntil, user.id]
    );
  },

  async resetFailedLogin(username, shopId) {
    const user = await this.findByUsername(shopId, username);
    if (!user) return;
    await query(
      `UPDATE users SET failed_login_attempts = 0, locked_until = NULL, updated_at = now() WHERE id = $1`,
      [user.id]
    );
  },

  async isLocked(shopId, username) {
    const user = await this.findByUsername(shopId, username);
    if (!user) return false;
    const lockedUntil = user.locked_until;
    if (!lockedUntil) return false;
    return new Date(lockedUntil) > new Date();
  },

  // ---------- MFA ----------
  async getMFAConfig(username, shopId) {
    const user = await this.findByUsername(shopId, username);
    if (!user) return null;
    return {
      mfa_enabled: user.mfa_enabled === true,
      mfa_secret: user.mfa_secret || '',
    };
  },

  async setMFASecret(username, shopId, secret, recoveryCodes) {
    const user = await this.findByUsername(shopId, username);
    if (!user) return false;
    await query(
      `UPDATE users SET mfa_secret = $1, mfa_recovery_codes = $2, updated_at = now() WHERE id = $3`,
      [secret, JSON.stringify(recoveryCodes), user.id]
    );
    return true;
  },

  async enableMFA(username, shopId) {
    const user = await this.findByUsername(shopId, username);
    if (!user) return false;
    await query(
      `UPDATE users SET mfa_enabled = true, mfa_enabled_at = now(), updated_at = now() WHERE id = $1`,
      [user.id]
    );
    return true;
  },

  async disableMFA(username, shopId) {
    const user = await this.findByUsername(shopId, username);
    if (!user) return false;
    await query(
      `UPDATE users SET mfa_enabled = false, mfa_secret = '', mfa_recovery_codes = '[]', mfa_enabled_at = NULL, updated_at = now() WHERE id = $1`,
      [user.id]
    );
    return true;
  },

  async verifyMFACode(username, shopId, code) {
    const user = await this.findByUsername(shopId, username);
    if (!user || !user.mfa_secret) return false;
    // Verify TOTP code
    const valid = verifyTOTP(user.mfa_secret, code);
    if (valid) return true;
    // Verify recovery codes
    const recoveryCodes = user.mfa_recovery_codes ? JSON.parse(user.mfa_recovery_codes) : [];
    const idx = recoveryCodes.indexOf(code);
    if (idx !== -1) {
      // Consume recovery code
      recoveryCodes.splice(idx, 1);
      await query(
        `UPDATE users SET mfa_recovery_codes = $1, updated_at = now() WHERE id = $2`,
        [JSON.stringify(recoveryCodes), user.id]
      );
      return true;
    }
    return false;
  },
};

export { generateTOTPSecret, generateRecoveryCodes, verifyTOTP };
