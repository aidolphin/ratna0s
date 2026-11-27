/**
 * RatnaOS SaaS Subscription Configuration
 * Plan definitions, pricing, limits, and feature flags.
 *
 * Prices are in minor currency units (cents for NPR).
 */

export const SUBSCRIPTION_PLANS = {
  free: {
    id: 'plan_free',
    name: 'Free',
    slug: 'free',
    description: 'Perfect for small jewellery shops getting started.',
    price_monthly: 0,
    price_yearly: 0,
    currency: 'NPR',
    interval: 'month',
    is_active: true,
    is_public: true,
    max_users: 1,
    max_items: 50,
    max_sales_per_month: 50,
    max_purchases_per_month: 20,
    max_karigars: 0,
    max_storage_mb: 100,
    features: {
      inventory_management: true,
      pos_sales: true,
      basic_reports: true,
      karigar_management: false,
      multi_user: false,
      advanced_reports: false,
      api_access: false,
      priority_support: false,
      custom_reports: false,
      bulk_import_export: false,
      payment_history: false,
      subscription_management: false,
    },
  },
  starter: {
    id: 'plan_starter',
    name: 'Starter',
    slug: 'starter',
    description: 'For growing jewellery businesses with basic needs.',
    price_monthly: 49900,  // NPR 499.00
    price_yearly: 499000,  // NPR 4,990.00 (2 months free)
    currency: 'NPR',
    interval: 'month',
    is_active: true,
    is_public: true,
    max_users: 3,
    max_items: 500,
    max_sales_per_month: 500,
    max_purchases_per_month: 200,
    max_karigars: 2,
    max_storage_mb: 1000,
    features: {
      inventory_management: true,
      pos_sales: true,
      basic_reports: true,
      karigar_management: true,
      multi_user: true,
      advanced_reports: false,
      api_access: false,
      priority_support: false,
      custom_reports: false,
      bulk_import_export: false,
      payment_history: true,
      subscription_management: false,
    },
  },
  business: {
    id: 'plan_business',
    name: 'Business',
    slug: 'business',
    description: 'For established jewellery stores with multiple karigars.',
    price_monthly: 149900, // NPR 1,499.00
    price_yearly: 1499000, // NPR 14,990.00 (2 months free)
    currency: 'NPR',
    interval: 'month',
    is_active: true,
    is_public: true,
    max_users: 10,
    max_items: 5000,
    max_sales_per_month: 5000,
    max_purchases_per_month: 2000,
    max_karigars: 10,
    max_storage_mb: 5000,
    features: {
      inventory_management: true,
      pos_sales: true,
      basic_reports: true,
      karigar_management: true,
      multi_user: true,
      advanced_reports: true,
      api_access: true,
      priority_support: true,
      custom_reports: false,
      bulk_import_export: true,
      payment_history: true,
      subscription_management: true,
    },
  },
  enterprise: {
    id: 'plan_enterprise',
    name: 'Enterprise',
    slug: 'enterprise',
    description: 'For large jewellery chains with unlimited scale.',
    price_monthly: 399900, // NPR 3,999.00
    price_yearly: 3999000, // NPR 39,990.00 (2 months free)
    currency: 'NPR',
    interval: 'month',
    is_active: true,
    is_public: true,
    max_users: -1, // unlimited
    max_items: -1, // unlimited
    max_sales_per_month: -1, // unlimited
    max_purchases_per_month: -1, // unlimited
    max_karigars: -1, // unlimited
    max_storage_mb: -1, // unlimited
    features: {
      inventory_management: true,
      pos_sales: true,
      basic_reports: true,
      karigar_management: true,
      multi_user: true,
      advanced_reports: true,
      api_access: true,
      priority_support: true,
      custom_reports: true,
      bulk_import_export: true,
      payment_history: true,
      subscription_management: true,
    },
  },
};

// Payment gateway configuration (configurable via environment)
export const PAYMENT_GATEWAYS = {
  stripe: {
    enabled: process.env.STRIPE_SECRET_KEY ? true : false,
    publishableKey: process.env.STRIPE_PUBLISHABLE_KEY || '',
    secretKey: process.env.STRIPE_SECRET_KEY || '',
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
    currencies: ['NPR', 'USD', 'INR'],
  },
  razorpay: {
    enabled: process.env.RAZORPAY_KEY_ID ? true : false,
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
    currencies: ['INR', 'NPR'],
  },
  manual: {
    enabled: true,
    description: 'Bank transfer / manual payment',
    currencies: ['NPR', 'INR', 'USD'],
  },
};

// Feature keys that can be gated by subscription
export const SUBSCRIPTION_FEATURES = [
  'inventory_management',
  'pos_sales',
  'basic_reports',
  'karigar_management',
  'multi_user',
  'advanced_reports',
  'api_access',
  'priority_support',
  'custom_reports',
  'bulk_import_export',
  'payment_history',
  'subscription_management',
];

// Default plan for new shops
export const DEFAULT_PLAN_SLUG = 'free';

// Helper: get plan by slug
export function getPlanBySlug(slug) {
  return SUBSCRIPTION_PLANS[slug] || null;
}

// Helper: check if a feature is enabled for a plan
export function hasFeature(planSlug, feature) {
  const plan = getPlanBySlug(planSlug);
  if (!plan) return false;
  return plan.features[feature] === true;
}

// Helper: check if a limit is unlimited (-1) or within cap
export function isWithinLimit(current, max) {
  if (max === -1) return true; // unlimited
  return current <= max;
}

// Helper: get all active public plans
export function getPublicPlans() {
  return Object.values(SUBSCRIPTION_PLANS).filter(p => p.is_active && p.is_public);
}

// Helper: format price for display
export function formatPrice(cents, currency = 'NPR') {
  const major = cents / 100;
  return new Intl.NumberFormat('en-NP', {
    style: 'currency',
    currency: currency,
    minimumFractionDigits: 2,
  }).format(major);
}
