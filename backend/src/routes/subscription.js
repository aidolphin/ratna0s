import express from 'express';
import { randomUUID } from 'crypto';
import { authenticate, requirePermission } from './auth.js';
import {
  SubscriptionPlanModel,
  SubscriptionModel,
  PaymentHistoryModel,
  getShopSubscription,
  checkFeatureAccess,
  checkUserLimit,
  checkItemLimit,
  checkSalesLimit,
  isSubscriptionActive,
} from '../models/index.js';
import { SUBSCRIPTION_PLANS, getPlanBySlug, getPublicPlans, formatPrice, PAYMENT_GATEWAYS } from '../config/subscription.js';
import { query } from '../config/db.js';

const router = express.Router();

// ---------------------------------------------------------------------------
// Plan catalog (public - no auth required for viewing plans)
// ---------------------------------------------------------------------------

// List all available plans
router.get('/plans', async (req, res) => {
  try {
    const plans = await SubscriptionPlanModel.findAll({ where: 'is_active = true AND is_public = true' });
    const formatted = plans.map(p => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      description: p.description,
      priceMonthly: p.price_monthly,
      priceYearly: p.price_yearly,
      currency: p.currency,
      interval: p.interval,
      maxUsers: p.max_users,
      maxItems: p.max_items,
      maxSalesPerMonth: p.max_sales_per_month,
      maxPurchasesPerMonth: p.max_purchases_per_month,
      maxKarigars: p.max_karigars,
      maxStorageMb: p.max_storage_mb,
      features: p.features,
      priceMonthlyDisplay: formatPrice(p.price_monthly, p.currency),
      priceYearlyDisplay: formatPrice(p.price_yearly, p.currency),
    }));
    res.json({ success: true, plans: formatted });
  } catch (err) {
    console.error('List plans error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to list plans' });
  }
});

// Get a single plan by slug
router.get('/plans/:slug', async (req, res) => {
  try {
    const plan = await SubscriptionPlanModel.findBySlug(req.params.slug);
    if (!plan) {
      return res.status(404).json({ error: 'Not Found', message: 'Plan not found' });
    }
    res.json({ success: true, plan });
  } catch (err) {
    console.error('Get plan error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to get plan' });
  }
});

// ---------------------------------------------------------------------------
// Shop subscription management (authenticated)
// ---------------------------------------------------------------------------

// Get current subscription for the user's shop
router.get('/subscription', authenticate(), async (req, res) => {
  try {
    const { shopId } = req;
    const sub = await getShopSubscription(shopId);
    const active = await isSubscriptionActive(shopId);

    if (!sub) {
      // No subscription exists - assign free plan by default
      const freePlan = await SubscriptionPlanModel.findBySlug('free');
      return res.json({
        success: true,
        subscription: null,
        active: active.active,
        reason: active.reason,
        plan: freePlan ? { id: freePlan.id, name: freePlan.name, slug: freePlan.slug } : null,
        message: 'No active subscription. Free plan assigned by default.',
      });
    }

    const plan = await SubscriptionPlanModel.findById(sub.planId);
    res.json({
      success: true,
      subscription: {
        id: sub.id,
        planId: sub.planId,
        planName: plan?.name,
        planSlug: plan?.slug,
        status: sub.status,
        currentPeriodStart: sub.currentPeriodStart,
        currentPeriodEnd: sub.currentPeriodEnd,
        cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
        canceledAt: sub.canceledAt,
        endedAt: sub.endedAt,
        paymentMethod: sub.paymentMethod,
        gatewayCustomerId: sub.gatewayCustomerId,
        gatewaySubscriptionId: sub.gatewaySubscriptionId,
      },
      active: active.active,
      reason: active.reason,
      plan: plan ? {
        id: plan.id,
        name: plan.name,
        slug: plan.slug,
        priceMonthly: plan.price_monthly,
        priceYearly: plan.price_yearly,
        maxUsers: plan.max_users,
        maxItems: plan.max_items,
        features: plan.features,
      } : null,
    });
  } catch (err) {
    console.error('Get subscription error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to get subscription' });
  }
});

// Create / subscribe to a plan
router.post('/subscription', authenticate(), requirePermission('shop:update'), async (req, res) => {
  try {
    const { shopId } = req;
    const { planSlug, interval = 'month', paymentMethod = 'manual', trialDays = 0 } = req.body;

    if (!planSlug) {
      return res.status(400).json({ error: 'Bad Request', message: 'planSlug is required' });
    }

    const plan = await SubscriptionPlanModel.findBySlug(planSlug);
    if (!plan || !plan.is_active) {
      return res.status(400).json({ error: 'Bad Request', message: 'Invalid or inactive plan' });
    }

    // Check if subscription already exists
    const existing = await SubscriptionModel.findAnyByShop(shopId);
    if (existing) {
      return res.status(409).json({ error: 'Conflict', message: 'Subscription already exists for this shop' });
    }

    const sub = await SubscriptionModel.createSubscription(shopId, plan.id, {
      paymentMethod,
      interval,
      trialDays,
    });

    // Record payment if paid plan
    if (plan.price_monthly > 0) {
      await PaymentHistoryModel.recordPayment(shopId, sub.id, {
        amount: interval === 'year' ? plan.price_yearly : plan.price_monthly,
        currency: plan.currency,
        status: paymentMethod === 'manual' ? 'pending' : 'paid',
        description: `New subscription: ${plan.name} (${interval})`,
        payment_method: paymentMethod,
      });
    }

    res.status(201).json({
      success: true,
      subscription: {
        id: sub.id,
        planId: sub.planId,
        status: sub.status,
        currentPeriodStart: sub.currentPeriodStart,
        currentPeriodEnd: sub.currentPeriodEnd,
      },
    });
  } catch (err) {
    console.error('Create subscription error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to create subscription' });
  }
});

// Renew subscription
router.post('/subscription/renew', authenticate(), requirePermission('shop:update'), async (req, res) => {
  try {
    const { shopId } = req;
    const { planSlug, interval = 'month', paymentMethod = 'manual' } = req.body;

    const planId = planSlug ? (await SubscriptionPlanModel.findBySlug(planSlug))?.id : undefined;
    const sub = await SubscriptionModel.renew(shopId, { planId, interval, paymentMethod });

    res.json({
      success: true,
      subscription: {
        id: sub.id,
        status: sub.status,
        currentPeriodStart: sub.currentPeriodStart,
        currentPeriodEnd: sub.currentPeriodEnd,
      },
    });
  } catch (err) {
    console.error('Renew subscription error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: err.message || 'Failed to renew subscription' });
  }
});

// Cancel subscription
router.post('/subscription/cancel', authenticate(), requirePermission('shop:update'), async (req, res) => {
  try {
    const { shopId } = req;
    const { atPeriodEnd = true } = req.body;

    const sub = await SubscriptionModel.cancel(shopId, { atPeriodEnd });

    res.json({
      success: true,
      subscription: {
        id: sub.id,
        status: sub.status,
        cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
        canceledAt: sub.canceledAt,
      },
      message: atPeriodEnd
        ? 'Subscription will cancel at end of period'
        : 'Subscription canceled immediately',
    });
  } catch (err) {
    console.error('Cancel subscription error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: err.message || 'Failed to cancel subscription' });
  }
});

// ---------------------------------------------------------------------------
// Payment history
// ---------------------------------------------------------------------------

// Get payment history for the shop
router.get('/payments', authenticate(), async (req, res) => {
  try {
    const { shopId } = req;
    const { limit = 50, offset = 0 } = req.query;
    const payments = await PaymentHistoryModel.findByShop(shopId, {
      limit: Number(limit),
      offset: Number(offset),
    });
    res.json({ success: true, payments });
  } catch (err) {
    console.error('List payments error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to list payments' });
  }
});

// Record a manual payment
router.post('/payments', authenticate(), requirePermission('shop:update'), async (req, res) => {
  try {
    const { shopId } = req;
    const { subscriptionId, amount, currency = 'NPR', description, paymentMethod = 'manual', receiptUrl } = req.body;

    if (!amount || amount <= 0) {
      return res.status(400).json({ error: 'Bad Request', message: 'Valid amount is required' });
    }

    const payment = await PaymentHistoryModel.recordPayment(shopId, subscriptionId, {
      amount,
      currency,
      status: 'paid',
      description: description || 'Manual payment',
      payment_method: paymentMethod,
      receipt_url: receiptUrl || '',
    });

    res.status(201).json({ success: true, payment });
  } catch (err) {
    console.error('Record payment error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to record payment' });
  }
});

// ---------------------------------------------------------------------------
// Subscription limits / usage check
// ---------------------------------------------------------------------------

// Check if a feature is accessible
router.get('/check/:feature', authenticate(), async (req, res) => {
  try {
    const { shopId } = req;
    const { feature } = req.params;

    try {
      const result = await checkFeatureAccess(shopId, feature);
      res.json({ success: true, ...result });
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
      throw err;
    }
  } catch (err) {
    console.error('Check feature error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to check feature access' });
  }
});

// Get usage stats for the shop
router.get('/usage', authenticate(), async (req, res) => {
  try {
    const { shopId } = req;

    const [userResult, itemResult, salesResult] = await Promise.all([
      checkUserLimit(shopId).catch(e => ({ allowed: false, reason: e.message })),
      checkItemLimit(shopId).catch(e => ({ allowed: false, reason: e.message })),
      checkSalesLimit(shopId).catch(e => ({ allowed: false, reason: e.message })),
    ]);

    const sub = await getShopSubscription(shopId);

    res.json({
      success: true,
      shopId,
      plan: sub?.plan?.slug || 'free',
      planName: sub?.plan?.name || 'Free',
      users: userResult,
      items: itemResult,
      sales: salesResult,
    });
  } catch (err) {
    console.error('Get usage error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to get usage stats' });
  }
});

// ---------------------------------------------------------------------------
// Admin: Expire expired subscriptions (cron job endpoint)
// ---------------------------------------------------------------------------

router.post('/admin/expire-expired', authenticate(), requirePermission('platform:shops:read'), async (req, res) => {
  try {
    const expired = await SubscriptionModel.expireExpired();
    res.json({ success: true, expired: expired.length, shops: expired });
  } catch (err) {
    console.error('Expire expired error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to expire subscriptions' });
  }
});

// ---------------------------------------------------------------------------
// Payment gateway config (public - returns which gateways are configured)
// ---------------------------------------------------------------------------

router.get('/gateways', async (req, res) => {
  try {
    const gateways = {};
    for (const [key, gw] of Object.entries(PAYMENT_GATEWAYS)) {
      gateways[key] = {
        enabled: gw.enabled,
        currencies: gw.currencies,
        description: gw.description || '',
      };
      // Don't expose secret keys
      delete gw.secretKey;
      delete gw.keySecret;
      delete gw.webhookSecret;
    }
    res.json({ success: true, gateways });
  } catch (err) {
    console.error('Get gateways error:', err);
    res.status(500).json({ error: 'Internal Server Error', message: 'Failed to get gateways' });
  }
});

export default router;
