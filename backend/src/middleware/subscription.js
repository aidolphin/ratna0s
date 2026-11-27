/*
 * RatnaOS Backend — Subscription Enforcement Middleware
 * -------------------------------------------------------
 * Ensures shops with expired/suspended subscriptions cannot use restricted
 * features while preserving their business data (read access is always allowed).
 *
 * The free plan is always available; shops without an active paid subscription
 * fall back to the free plan limits.
 */

import { authContext } from '../routes/auth.js';
import { getShopSubscription, isSubscriptionActive, checkFeatureAccess } from '../models/index.js';

/**
 * Resolve the shopId from the request. authContext populates req.shopId
 * via authenticate(), but financial.js routes call authContext directly per
 * route handler, so we fall back to that when req.shopId is absent.
 */
async function resolveShopId(req) {
  if (req.shopId) return req.shopId;
  try {
    const ctx = await authContext(req);
    return ctx.shopId;
  } catch (_) {
    return null;
  }
}

/**
 * Middleware factory: require an active subscription for state-changing routes.
 * Read-only (GET) requests always pass so business data remains accessible.
 *
 * Usage:
 *   router.post('/items', authenticate(), requireActiveSubscription(), createItem);
 */
export function requireActiveSubscription() {
  return async (req, res, next) => {
    // Read-only requests always pass (preserve data access)
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      return next();
    }

    try {
      const shopId = await resolveShopId(req);
      if (!shopId) {
        return res.status(401).json({ error: 'Unauthorized', message: 'Unable to resolve shop' });
      }
      const active = await isSubscriptionActive(shopId);

      if (!active.active) {
        return res.status(403).json({
          error: 'Forbidden',
          message: `Subscription ${active.reason}. Please renew or upgrade your subscription to continue using this feature.`,
          code: 'SUBSCRIPTION_NOT_ACTIVE',
          reason: active.reason,
          plan: active.plan,
        });
      }

      next();
    } catch (err) {
      console.error('Subscription enforcement error:', err);
      res.status(500).json({ error: 'Internal Server Error', message: 'Subscription check failed' });
    }
  };
}

/**
 * Middleware: require a specific feature to be available on the shop's plan.
 * Can be combined with requireActiveSubscription().
 */
export function requireFeature(feature) {
  return async (req, res, next) => {
    try {
      const shopId = await resolveShopId(req);
      if (!shopId) {
        return res.status(401).json({ error: 'Unauthorized', message: 'Unable to resolve shop' });
      }
      await checkFeatureAccess(shopId, feature);
      next();
    } catch (err) {
      if (err.name === 'SubscriptionLimitError') {
        return res.status(403).json({
          error: 'Forbidden',
          message: err.message,
          code: 'SUBSCRIPTION_LIMIT',
          feature: err.feature,
          limit: err.limit,
          current: err.current,
        });
      }
      console.error('Feature check error:', err);
      res.status(500).json({ error: 'Internal Server Error', message: 'Feature access check failed' });
    }
  };
}

/**
 * Middleware: require user limit to not be exceeded.
 */
export function requireUserLimit() {
  return async (req, res, next) => {
    try {
      const shopId = await resolveShopId(req);
      if (!shopId) {
        return res.status(401).json({ error: 'Unauthorized', message: 'Unable to resolve shop' });
      }
      await checkUserLimit(shopId);
      next();
    } catch (err) {
      if (err.name === 'SubscriptionLimitError') {
        return res.status(403).json({
          error: 'Forbidden',
          message: err.message,
          code: 'SUBSCRIPTION_LIMIT',
          feature: err.feature,
          limit: err.limit,
          current: err.current,
        });
      }
      console.error('User limit check error:', err);
      res.status(500).json({ error: 'Internal Server Error', message: 'User limit check failed' });
    }
  };
}

/**
 * Middleware: require item limit to not be exceeded.
 */
export function requireItemLimit() {
  return async (req, res, next) => {
    try {
      const shopId = await resolveShopId(req);
      if (!shopId) {
        return res.status(401).json({ error: 'Unauthorized', message: 'Unable to resolve shop' });
      }
      await checkItemLimit(shopId);
      next();
    } catch (err) {
      if (err.name === 'SubscriptionLimitError') {
        return res.status(403).json({
          error: 'Forbidden',
          message: err.message,
          code: 'SUBSCRIPTION_LIMIT',
          feature: err.feature,
          limit: err.limit,
          current: err.current,
        });
      }
      console.error('Item limit check error:', err);
      res.status(500).json({ error: 'Internal Server Error', message: 'Item limit check failed' });
    }
  };
}

/**
 * Middleware: require sales limit to not be exceeded.
 */
export function requireSalesLimit() {
  return async (req, res, next) => {
    try {
      const shopId = await resolveShopId(req);
      if (!shopId) {
        return res.status(401).json({ error: 'Unauthorized', message: 'Unable to resolve shop' });
      }
      await checkSalesLimit(shopId);
      next();
    } catch (err) {
      if (err.name === 'SubscriptionLimitError') {
        return res.status(403).json({
          error: 'Forbidden',
          message: err.message,
          code: 'SUBSCRIPTION_LIMIT',
          feature: err.feature,
          limit: err.limit,
          current: err.current,
        });
      }
      console.error('Sales limit check error:', err);
      res.status(500).json({ error: 'Internal Server Error', message: 'Sales limit check failed' });
    }
  };
}

export { requireActiveSubscription as requireSubscription };
