import { BaseModel, query, toCamel } from './base.js';
import { randomUUID } from 'crypto';
import { SUBSCRIPTION_PLANS, getPlanBySlug, hasFeature, isWithinLimit, DEFAULT_PLAN_SLUG } from '../config/subscription.js';

export const SubscriptionPlanModel = {
  ...BaseModel('subscription_plans'),

  async seedDefaultPlans() {
    const plans = Object.values(SUBSCRIPTION_PLANS);
    for (const plan of plans) {
      const existing = await this.findOne('slug = $1', [plan.slug]);
      if (!existing) {
        await this.create({
          id: plan.id,
          name: plan.name,
          slug: plan.slug,
          description: plan.description,
          price_monthly: plan.price_monthly,
          price_yearly: plan.price_yearly,
          currency: plan.currency,
          interval: plan.interval,
          is_active: plan.is_active,
          is_public: plan.is_public,
          max_users: plan.max_users,
          max_items: plan.max_items,
          max_sales_per_month: plan.max_sales_per_month,
          max_purchases_per_month: plan.max_purchases_per_month,
          max_karigars: plan.max_karigars,
          max_storage_mb: plan.max_storage_mb,
          features: plan.features,
        });
      }
    }
    return true;
  },

  async findBySlug(slug) {
    return this.findOne('slug = $1', [slug]);
  },
};

export const SubscriptionModel = {
  ...BaseModel('subscriptions'),

  async findByShop(shopId) {
    return this.findOne('shop_id = $1 AND status = $2', [shopId, 'active']);
  },

  async findAnyByShop(shopId) {
    return this.findOne('shop_id = $1 ORDER BY created_at DESC LIMIT 1', [shopId]);
  },

  async createSubscription(shopId, planId, { paymentMethod = 'manual', interval = 'month', trialDays = 0 } = {}) {
    const plan = await SubscriptionPlanModel.findById(planId);
    if (!plan) throw new Error('Plan not found');

    const now = new Date();
    const periodStart = new Date(now);
    let periodEnd = new Date(now);

    if (trialDays > 0) {
      periodEnd = new Date(now.getTime() + trialDays * 24 * 60 * 60 * 1000);
    } else if (interval === 'year') {
      periodEnd = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate());
    } else {
      periodEnd = new Date(now.getMonth() + 1, now.getDate(), now.getDate());
    }

    const sub = await this.create({
      id: randomUUID(),
      shop_id: shopId,
      plan_id: planId,
      status: trialDays > 0 ? 'trialing' : 'active',
      current_period_start: periodStart.toISOString(),
      current_period_end: periodEnd.toISOString(),
      payment_method: paymentMethod,
    });

    // Record initial payment if not free
    if (plan.price_monthly > 0 && paymentMethod !== 'manual') {
      await PaymentHistoryModel.recordPayment(shopId, sub.id, {
        amount: interval === 'year' ? plan.price_yearly : plan.price_monthly,
        currency: plan.currency,
        status: 'paid',
        description: `Initial subscription: ${plan.name} (${interval})`,
        payment_method: paymentMethod,
      });
    }

    return sub;
  },

  async renew(shopId, { planId, interval = 'month', paymentMethod = 'manual' } = {}) {
    const sub = await this.findAnyByShop(shopId);
    if (!sub) throw new Error('No subscription found');

    const plan = await SubscriptionPlanModel.findById(planId || sub.planId);
    if (!plan) throw new Error('Plan not found');

    const now = new Date();
    let periodEnd = new Date(now);
    if (interval === 'year') {
      periodEnd = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate());
    } else {
      periodEnd = new Date(now.getMonth() + 1, now.getDate(), now.getDate());
    }

    const updated = await this.update(sub.id, {
      plan_id: planId || sub.planId,
      status: 'active',
      current_period_start: now.toISOString(),
      current_period_end: periodEnd.toISOString(),
      cancel_at_period_end: false,
      canceled_at: null,
      ended_at: null,
      payment_method: paymentMethod,
    }, shopId);

    // Record payment
    if (plan.price_monthly > 0) {
      await PaymentHistoryModel.recordPayment(shopId, sub.id, {
        amount: interval === 'year' ? plan.price_yearly : plan.price_monthly,
        currency: plan.currency,
        status: 'paid',
        description: `Subscription renewal: ${plan.name} (${interval})`,
        payment_method: paymentMethod,
      });
    }

    return updated;
  },

  async cancel(shopId, { atPeriodEnd = true } = {}) {
    const sub = await this.findAnyByShop(shopId);
    if (!sub) throw new Error('No subscription found');

    const updates = atPeriodEnd
      ? { cancel_at_period_end: true }
      : { status: 'canceled', canceled_at: new Date().toISOString(), ended_at: new Date().toISOString() };

    return this.update(sub.id, updates, shopId);
  },

  async suspend(shopId) {
    const sub = await this.findAnyByShop(shopId);
    if (!sub) throw new Error('No subscription found');
    return this.update(sub.id, { status: 'suspended' }, shopId);
  },

  async reactivate(shopId) {
    const sub = await this.findAnyByShop(shopId);
    if (!sub) throw new Error('No subscription found');
    return this.update(sub.id, { status: 'active' }, shopId);
  },

  async expireExpired() {
    const now = new Date().toISOString();
    const { rows } = await query(
      `UPDATE subscriptions
       SET status = 'expired', ended_at = now()
       WHERE status IN ('active', 'trialing', 'past_due')
         AND current_period_end < $1
       RETURNING id, shop_id, status`,
      [now]
    );
    return rows.map(toCamel);
  },
};

export const PaymentHistoryModel = {
  ...BaseModel('payment_history'),

  async recordPayment(shopId, subscriptionId, data) {
    return this.create({
      id: randomUUID(),
      shop_id: shopId,
      subscription_id: subscriptionId || null,
      amount: data.amount || 0,
      currency: data.currency || 'NPR',
      status: data.status || 'pending',
      payment_date: data.payment_date || new Date().toISOString(),
      due_date: data.due_date || null,
      invoice_number: data.invoice_number || '',
      description: data.description || '',
      payment_method: data.payment_method || '',
      gateway_payment_id: data.gateway_payment_id || '',
      receipt_url: data.receipt_url || '',
      metadata: data.metadata || {},
    });
  },

  async findByShop(shopId, { limit = 50, offset = 0 } = {}) {
    const { rows } = await query(
      `SELECT * FROM payment_history WHERE shop_id = $1 ORDER BY payment_date DESC LIMIT $2 OFFSET $3`,
      [shopId, limit, offset]
    );
    return rows.map(toCamel);
  },

  async findBySubscription(subscriptionId, { limit = 50, offset = 0 } = {}) {
    const { rows } = await query(
      `SELECT * FROM payment_history WHERE subscription_id = $1 ORDER BY payment_date DESC LIMIT $2 OFFSET $3`,
      [subscriptionId, limit, offset]
    );
    return rows.map(toCamel);
  },
};

// ---------------------------------------------------------------------------
// Subscription enforcement helpers
// ---------------------------------------------------------------------------

export class SubscriptionLimitError extends Error {
  constructor(message, feature, limit, current) {
    super(message);
    this.name = 'SubscriptionLimitError';
    this.feature = feature;
    this.limit = limit;
    this.current = current;
  }
}

export async function getShopSubscription(shopId) {
  const sub = await SubscriptionModel.findByShop(shopId);
  if (!sub) return null;
  const plan = await SubscriptionPlanModel.findById(sub.planId);
  return { ...sub, plan };
}

export async function checkFeatureAccess(shopId, feature) {
  const sub = await getShopSubscription(shopId);
  const planSlug = sub?.plan?.slug || DEFAULT_PLAN_SLUG;
  if (!hasFeature(planSlug, feature)) {
    throw new SubscriptionLimitError(
      `Feature '${feature}' is not available on your current plan`,
      feature,
      null,
      null
    );
  }
  return { allowed: true, plan: planSlug };
}

export async function checkUserLimit(shopId) {
  const sub = await getShopSubscription(shopId);
  let plan = sub?.plan;
  if (!plan) {
    const freePlan = await SubscriptionPlanModel.findBySlug(DEFAULT_PLAN_SLUG);
    if (!freePlan) return { allowed: false, reason: 'no_subscription' };
    plan = freePlan;
  }

  const maxUsers = plan.max_users || 1;
  if (maxUsers === -1) return { allowed: true, plan: plan.slug };

  const { rows } = await query(
    `SELECT COUNT(*)::int AS cnt FROM users WHERE shop_id = $1 AND active = true`,
    [shopId]
  );
  const currentUsers = rows[0].cnt;

  if (!isWithinLimit(currentUsers, maxUsers)) {
    throw new SubscriptionLimitError(
      `User limit reached: ${currentUsers}/${maxUsers} users on ${plan.name} plan`,
      'multi_user',
      maxUsers,
      currentUsers
    );
  }
  return { allowed: true, plan: plan.slug, current: currentUsers, limit: maxUsers };
}

export async function checkItemLimit(shopId) {
  const sub = await getShopSubscription(shopId);
  let plan = sub?.plan;
  if (!plan) {
    const freePlan = await SubscriptionPlanModel.findBySlug(DEFAULT_PLAN_SLUG);
    if (!freePlan) return { allowed: false, reason: 'no_subscription' };
    plan = freePlan;
  }

  const maxItems = plan.max_items || 50;
  if (maxItems === -1) return { allowed: true, plan: plan.slug };

  const { rows } = await query(
    `SELECT COUNT(*)::int AS cnt FROM items WHERE shop_id = $1`,
    [shopId]
  );
  const currentItems = rows[0].cnt;

  if (!isWithinLimit(currentItems, maxItems)) {
    throw new SubscriptionLimitError(
      `Item limit reached: ${currentItems}/${maxItems} items on ${plan.name} plan`,
      'inventory_management',
      maxItems,
      currentItems
    );
  }
  return { allowed: true, plan: plan.slug, current: currentItems, limit: maxItems };
}

export async function checkSalesLimit(shopId) {
  const sub = await getShopSubscription(shopId);
  let plan = sub?.plan;
  if (!plan) {
    const freePlan = await SubscriptionPlanModel.findBySlug(DEFAULT_PLAN_SLUG);
    if (!freePlan) return { allowed: false, reason: 'no_subscription' };
    plan = freePlan;
  }

  const maxSales = plan.max_sales_per_month || 50;
  if (maxSales === -1) return { allowed: true, plan: plan.slug };

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

  const { rows } = await query(
    `SELECT COUNT(*)::int AS cnt FROM sales WHERE shop_id = $1 AND created_at >= $2`,
    [shopId, monthStart]
  );
  const currentSales = rows[0].cnt;

  if (!isWithinLimit(currentSales, maxSales)) {
    throw new SubscriptionLimitError(
      `Monthly sales limit reached: ${currentSales}/${maxSales} on ${plan.name} plan`,
      'pos_sales',
      maxSales,
      currentSales
    );
  }
  return { allowed: true, plan: plan.slug, current: currentSales, limit: maxSales };
}

export async function isSubscriptionActive(shopId) {
  const sub = await getShopSubscription(shopId);
  if (!sub) {
    // No subscription record: fall back to free plan, which is always active
    const plan = await SubscriptionPlanModel.findBySlug(DEFAULT_PLAN_SLUG);
    return { active: true, reason: 'ok', plan: plan?.slug || DEFAULT_PLAN_SLUG, periodEnd: null };
  }

  const now = new Date();
  const periodEnd = new Date(sub.currentPeriodEnd);
  const status = sub.status;

  if (status === 'suspended') {
    return { active: false, reason: 'suspended', plan: sub.plan?.slug };
  }
  if (status === 'canceled' || status === 'expired') {
    return { active: false, reason: status, plan: sub.plan?.slug };
  }
  if (status === 'past_due') {
    return { active: false, reason: 'past_due', plan: sub.plan?.slug };
  }
  if (periodEnd <= now && status !== 'trialing') {
    return { active: false, reason: 'expired', plan: sub.plan?.slug };
  }

  return { active: true, reason: 'ok', plan: sub.plan?.slug, periodEnd: sub.currentPeriodEnd };
}
