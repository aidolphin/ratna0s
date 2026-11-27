import { state, money, num, t, icon, input, select, textarea, rows, card, esc, fmtDate, PAGE_TITLES } from '../src.js';

function platformStatsCard(title, value, subtitle) {
  return `
  <div class="stat-card" style="background:var(--bg-surface);border:1px solid var(--border-subtle);border-radius:var(--radius-md);padding:var(--space-4);text-align:center">
    <div class="stat-value" style="font-size:var(--fs-4xl);font-weight:700;color:var(--text-strong);margin-bottom:var(--space-1)">${value}</div>
    <div class="stat-label" style="font-size:var(--fs-sm);color:var(--text-muted);text-transform:uppercase;letter-spacing:0.05em">${esc(title)}</div>
    ${subtitle ? `<div class="stat-sub" style="font-size:var(--fs-xs);color:var(--text-muted);margin-top:var(--space-1)">${esc(subtitle)}</div>` : ''}
  </div>`;
}

function platformDashboard() {
  const stats = state.platformStats || {};
  const shopRows = (state.platformShops || []).map(s => {
    const statusBadge = s.settings?.subscription_status === 'active'
      ? '<span class="badge badge-completed">' + t('Active') + '</span>'
      : '<span class="badge badge-warn">' + t('Inactive') + '</span>';
    return '<tr><td>' + esc(s.name) + '</td><td><code class="mono">' + esc(s.slug) + '</code></td><td>' + esc(s.currency) + '</td><td>' + (s.settings?.plan || t('trial')) + '</td><td>' + statusBadge + '</td><td>' + s.activeUsers + '</td><td>' + s.totalItems + '</td><td>' + s.totalSales + '</td><td class="align-right mono">' + fmtDate(s.createdAt) + '</td></tr>';
  }).join('');
  const emptyShopRow = '<tr><td colspan="9" class="align-center">' + t('No shops') + '</td></tr>';

  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.superadmin[0]}</h1><p class="page-subtitle">${PAGE_TITLES.superadmin[1]}</p></div></div></div>

<div class="grid grid-4" style="margin-bottom:var(--space-4)">
  ${platformStatsCard(t('Total Shops'), stats.totalShops || 0)}
  ${platformStatsCard(t('Active Users'), stats.activeUsers || 0)}
  ${platformStatsCard(t('Total Items'), stats.totalItems || 0)}
  ${platformStatsCard(t('Total Sales'), stats.totalSales || 0)}
</div>

<div class="card"><div class="card-header"><h2 class="card-title">${t('Businesses')}</h2></div><div class="card-body" style="padding:0">${rows([t('Business'), t('Slug'), t('Currency'), t('Plan'), t('Status'), t('Users'), t('Items'), t('Sales'), t('Created')], shopRows || emptyShopRow)}</div></div>`;
}

function platformUsers() {
  const users = state.platformUsers || [];
  const userRows = users.map(u => {
    const activeBadge = u.active !== false ? '<span class="badge badge-completed">' + t('Active') + '</span>' : '<span class="badge badge-warn">' + t('Inactive') + '</span>';
    const toggleBtn = u.role !== 'super_admin' ? '<button class="btn btn-sm btn-outline" data-platform-user-toggle="' + esc(u.id) + '" data-platform-user-active="' + (u.active !== false) + '">' + (u.active !== false ? t('Suspend') : t('Activate')) + '</button>' : '<span class="mono">' + t('Platform Admin') + '</span>';
    const roleSelect = u.role !== 'super_admin' ? '<select class="field-select field-sm" data-platform-user-role="' + esc(u.id) + '">' + ['super_admin','owner','admin','manager','staff'].map(r => '<option value="' + r + '"' + (u.role === r ? ' selected' : '') + '>' + t(r) + '</option>').join('') + '</select>' : '<span class="mono">' + t(u.role) + '</span>';
    return '<tr><td>' + esc(u.username) + '</td><td>' + esc(u.name) + '</td><td>' + esc(u.email || '-') + '</td><td>' + roleSelect + '</td><td>' + esc(u.shop_name || t('Platform')) + '</td><td>' + activeBadge + '</td><td class="align-right mono">' + toggleBtn + '</td></tr>';
  }).join('');
  const emptyUserRow = '<tr><td colspan="7" class="align-center">' + t('No users') + '</td></tr>';

  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${t('Platform Users')}</h1><p class="page-subtitle">${t('Manage users across all businesses')}</p></div></div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('All Users')}</h2></div><div class="card-body" style="padding:0">${rows([t('Username'), t('Name'), t('Email'), t('Role'), t('Business'), t('Status'), t('Actions')], userRows || emptyUserRow)}</div></div>`;
}

function platformSubscriptions() {
  const subs = state.platformSubscriptions || [];
  const subRows = subs.map(s => {
    const statusBadge = s.status === 'active'
      ? '<span class="badge badge-completed">' + t('Active') + '</span>'
      : '<span class="badge badge-warn">' + t(s.status) + '</span>';
    return '<tr><td>' + esc(s.shopName) + '</td><td><code class="mono">' + esc(s.slug) + '</code></td><td>' + s.plan + '</td><td>' + statusBadge + '</td><td>' + esc(s.currency) + '</td><td class="align-right mono">' + fmtDate(s.createdAt) + '</td></tr>';
  }).join('');
  const emptySubRow = '<tr><td colspan="6" class="align-center">' + t('No subscriptions') + '</td></tr>';

  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${t('Subscriptions')}</h1><p class="page-subtitle">${t('Subscription status across all businesses')}</p></div></div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('All Subscriptions')}</h2></div><div class="card-body" style="padding:0">${rows([t('Business'), t('Slug'), t('Plan'), t('Status'), t('Currency'), t('Created')], subRows || emptySubRow)}</div></div>`;
}

function platformCreateShop() {
  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${t('Create Business')}</h1><p class="page-subtitle">${t('Provision a new RatnaOS business')}</p></div></div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('New Business')}</h2></div><div class="card-body"><form id="platformShopForm" class="form">
${input('name', t('Business Name *'))}
${input('slug', t('URL Slug *'), 'text', '', 'placeholder="ratnaos-store"')}
${select('currency', t('Base Currency'), ['NPR','USD','EUR','INR'].map(c => ({ value: c, label: c })), 'NPR')}
${select('plan', t('Subscription Plan'), ['trial','starter','professional','enterprise'].map(p => ({ value: p, label: t(p) })), 'trial')}
${select('subscription_status', t('Subscription Status'), [{value:'active',label:t('Active')},{value:'suspended',label:t('Suspended')},{value:'expired',label:t('Expired')}] , 'active')}
${input('taxRate', t('Default Tax Rate (%)'), 'number', '13', 'min="0" max="100" step="0.1"')}
${input('vatNumber', t('VAT / PAN Number'), 'text')}
<div class="field-full"><button class="btn btn-champagne" type="submit">${t('Create Business')}</button> <button class="btn btn-ghost" type="button" data-tab="superadmin">${t('Cancel')}</button></div>
</form></div></div>`;
}

function platformTabs() {
  const tabs = [
    ['dashboard', t('Dashboard')],
    ['shops', t('Businesses')],
    ['users', t('Users')],
    ['subscriptions', t('Subscriptions')],
    ['createShop', t('Create Business')],
  ];
  const view = state.superadminView || 'dashboard';
  return tabs.map(([key, label]) => `<button class="tab ${view === key ? 'active' : ''}" data-superadmin-tab="${key}">${esc(label)}</button>`).join('');
}

export default function superadmin() {
  const view = state.superadminView || 'dashboard';
  const tabsHtml = '<div class="tabs" style="margin:8px 0 16px;flex-wrap:wrap">' + platformTabs() + '</div>';
  if (view === 'dashboard') return tabsHtml + platformDashboard();
  if (view === 'shops') return tabsHtml + platformUsers(); // shops view uses users list for now
  if (view === 'users') return tabsHtml + platformUsers();
  if (view === 'subscriptions') return tabsHtml + platformSubscriptions();
  if (view === 'createShop') return tabsHtml + platformCreateShop();
  return tabsHtml + platformDashboard();
}
