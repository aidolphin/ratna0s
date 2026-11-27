import { state, t, icon, input, select, esc, card, fmtDate, rows, PAGE_TITLES } from '../src.js';

function formatPrice(cents, currency = 'NPR') {
  const major = (cents || 0) / 100;
  return new Intl.NumberFormat('en-NP', {
    style: 'currency',
    currency: currency,
    minimumFractionDigits: 2,
  }).format(major);
}

function planBadge(plan) {
  const badges = {
    free: 'badge-warn',
    starter: 'badge-info',
    business: 'badge-completed',
    enterprise: 'badge-completed',
  };
  return `<span class="badge ${badges[plan] || 'badge-ghost'}">${t(plan)}</span>`;
}

function statusBadge(status) {
  const badges = {
    active: 'badge-completed',
    trialing: 'badge-info',
    past_due: 'badge-warn',
    canceled: 'badge-ghost',
    expired: 'badge-error',
    suspended: 'badge-error',
  };
  return `<span class="badge ${badges[status] || 'badge-ghost'}">${t(status)}</span>`;
}

function planCard(plan, currentSlug, isCurrent) {
  const features = plan.features || {};
  const featureList = Object.entries(features)
    .filter(([, v]) => v === true)
    .map(([k]) => `<li>${t(k)}</li>`)
    .join('');

  const isUnlimited = (v) => v === -1 ? t('Unlimited') : v;

  return `
  <div class="plan-card${isCurrent ? ' plan-current' : ''}" data-plan="${plan.slug}">
    <div class="plan-header">
      <h3 class="plan-name">${esc(plan.name)}</h3>
      ${isCurrent ? '<span class="badge badge-completed">' + t('Current Plan') + '</span>' : ''}
    </div>
    <div class="plan-price">
      <span class="plan-price-monthly">${formatPrice(plan.price_monthly, plan.currency)}</span>
      <span class="plan-price-note">${t('per month')}</span>
      ${plan.price_yearly > 0 ? `<span class="plan-price-yearly">${t('Yearly:')} ${formatPrice(plan.price_yearly, plan.currency)} ${t('(2 months free)')}</span>` : ''}
    </div>
    <p class="plan-description">${esc(plan.description)}</p>
    <div class="plan-limits">
      <div class="limit-row"><span class="limit-label">${t('Users')}</span><span class="limit-value">${isUnlimited(plan.max_users)}</span></div>
      <div class="limit-row"><span class="limit-label">${t('Items')}</span><span class="limit-value">${isUnlimited(plan.max_items)}</span></div>
      <div class="limit-row"><span class="limit-label">${t('Sales / month')}</span><span class="limit-value">${isUnlimited(plan.max_sales_per_month)}</span></div>
      <div class="limit-row"><span class="limit-label">${t('Karigars')}</span><span class="limit-value">${isUnlimited(plan.max_karigars)}</span></div>
    </div>
    <div class="plan-features">
      <h4>${t('Features')}</h4>
      <ul>${featureList}</ul>
    </div>
    <div class="plan-actions">
      ${isCurrent
        ? `<button class="btn btn-ghost btn-sm" data-subscription-manage="${plan.slug}">${t('Manage')}</button>`
        : `<button class="btn btn-champagne btn-sm" data-subscription-select="${plan.slug}">${t('Select Plan')}</button>`}
    </div>
  </div>`;
}

function currentSubscriptionCard(sub, plan) {
  if (!sub) {
    return `
    <div class="card">
      <div class="card-header"><h2 class="card-title">${t('No Active Subscription')}</h2></div>
      <div class="card-body">
        <p>${t('Your shop is on the Free plan. Upgrade to unlock more features.')}</p>
        <div class="field-full" style="margin-top:var(--space-4)">
          <button class="btn btn-champagne" data-subscription-select="starter">${t('Choose a Plan')}</button>
        </div>
      </div>
    </div>`;
  }

  const active = sub.status === 'active' || sub.status === 'trialing';
  return `
  <div class="card">
    <div class="card-header"><h2 class="card-title">${t('Current Subscription')}</h2></div>
    <div class="card-body">
      <div class="sub-summary" style="display:flex;gap:var(--space-4);flex-wrap:wrap;align-items:center;margin-bottom:var(--space-4)">
        <div class="sub-item"><span class="sub-label">${t('Plan')}</span><span class="sub-value">${planBadge(plan.slug)} ${esc(plan.name)}</span></div>
        <div class="sub-item"><span class="sub-label">${t('Status')}</span>${statusBadge(sub.status)}</div>
        <div class="sub-item"><span class="sub-label">${t('Period Ends')}</span><span class="sub-value mono">${fmtDate(sub.currentPeriodEnd)}</span></div>
        <div class="sub-item"><span class="sub-label">${t('Payment Method')}</span><span class="sub-value">${esc(sub.paymentMethod || t('Manual'))}</span></div>
      </div>
      <div class="sub-limits" style="display:flex;gap:var(--space-4);flex-wrap:wrap">
        <div class="limit-box"><span class="limit-label">${t('Users')}</span><span class="limit-value">${plan.max_users === -1 ? t('Unlimited') : plan.max_users}</span></div>
        <div class="limit-box"><span class="limit-label">${t('Items')}</span><span class="limit-value">${plan.max_items === -1 ? t('Unlimited') : plan.max_items}</span></div>
        <div class="limit-box"><span class="limit-label">${t('Sales / month')}</span><span class="limit-value">${plan.max_sales_per_month === -1 ? t('Unlimited') : plan.max_sales_per_month}</span></div>
      </div>
      ${sub.cancelAtPeriodEnd ? `<div class="alert alert-warn" style="margin-top:var(--space-4)">${t('Subscription will cancel at end of period.')} </div>` : ''}
      <div class="field-full" style="margin-top:var(--space-4);display:flex;gap:var(--space-2)">
        ${!sub.cancelAtPeriodEnd ? `<button class="btn btn-outline btn-sm" data-subscription-cancel>${t('Cancel Subscription')}</button>` : `<button class="btn btn-outline btn-sm" data-subscription-reactivate>${t('Reactivate')}</button>`}
        <button class="btn btn-secondary btn-sm" data-subscription-renew>${t('Renew / Change Plan')}</button>
      </div>
    </div>
  </div>`;
}

function paymentHistoryTable(payments) {
  if (!payments.length) {
    return `<div class="empty"><p>${t('No payment history')}</p></div>`;
  }
  const rowsHtml = payments.map(p => `
    <tr>
      <td><code class="mono">${esc(p.invoiceNumber || p.id.slice(0,8))}</code></td>
      <td class="mono">${fmtDate(p.paymentDate)}</td>
      <td class="align-right mono">${formatPrice(p.amount, p.currency)}</td>
      <td><span class="badge ${p.status === 'paid' ? 'badge-completed' : p.status === 'failed' ? 'badge-error' : 'badge-warn'}">${t(p.status)}</span></td>
      <td>${esc(p.paymentMethod)}</td>
      <td>${esc(p.description || '-')}</td>
    </tr>
  `).join('');
  return `<table class="inventory-table">
    <thead><tr><th>${t('Invoice')}</th><th>${t('Date')}</th><th>${t('Amount')}</th><th>${t('Status')}</th><th>${t('Method')}</th><th>${t('Description')}</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>`;
}

export default function subscription() {
  const plans = state.subscriptionPlans || [];
  const current = state.mySubscription || null;
  const currentPlan = plans.find(p => p.slug === (current?.plan?.slug || 'free')) || plans[0] || null;
  const payments = state.paymentHistory || [];
  const usage = state.usageStats || null;

  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.subscription[0]}</h1><p class="page-subtitle">${PAGE_TITLES.subscription[1]}</p></div></div></div>

${currentSubscriptionCard(current, currentPlan)}

<div class="card" style="margin-top:var(--space-4)">
  <div class="card-header"><h2 class="card-title">${t('Choose a Plan')}</h2></div>
  <div class="card-body">
    <div class="plans-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:var(--space-4)">
      ${plans.map(p => planCard(p, current?.plan?.slug, current?.plan?.slug === p.slug)).join('')}
    </div>
  </div>
</div>

${usage ? `
<div class="card" style="margin-top:var(--space-4)">
  <div class="card-header"><h2 class="card-title">${t('Usage &amp; Limits')}</h2></div>
  <div class="card-body">
    <div class="usage-grid" style="display:flex;gap:var(--space-4);flex-wrap:wrap">
      ${usage.users ? `<div class="usage-box"><span class="usage-label">${t('Users')}</span><span class="usage-value">${usage.users.current || 0}/${usage.users.limit === -1 ? t('∞') : usage.users.limit}</span><span class="usage-pct ${usage.users.allowed ? 'text-ok' : 'text-error'}">${usage.users.allowed ? t('OK') : t('Limit reached')}</span></div>` : ''}
      ${usage.items ? `<div class="usage-box"><span class="usage-label">${t('Items')}</span><span class="usage-value">${usage.items.current || 0}/${usage.items.limit === -1 ? t('∞') : usage.items.limit}</span><span class="usage-pct ${usage.items.allowed ? 'text-ok' : 'text-error'}">${usage.items.allowed ? t('OK') : t('Limit reached')}</span></div>` : ''}
      ${usage.sales ? `<div class="usage-box"><span class="usage-label">${t('Sales / month')}</span><span class="usage-value">${usage.sales.current || 0}/${usage.sales.limit === -1 ? t('∞') : usage.sales.limit}</span><span class="usage-pct ${usage.sales.allowed ? 'text-ok' : 'text-error'}">${usage.sales.allowed ? t('OK') : t('Limit reached')}</span></div>` : ''}
    </div>
  </div>
</div>
` : ''}

<div class="card" style="margin-top:var(--space-4)">
  <div class="card-header"><h2 class="card-title">${t('Payment History')}</h2></div>
  <div class="card-body">
    ${paymentHistoryTable(payments)}
  </div>
</div>`;
}
