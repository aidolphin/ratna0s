import { state, money, num, t, icon, input, select, textarea, rows, card, esc, fmtDate, PAGE_TITLES, api } from '../src.js';

async function fetchShops() {
  try {
    const res = await api.getShops();
    return res.shops || [];
  } catch (_) { return []; }
}

async function fetchShopUsers(shopId) {
  try {
    const res = await api._request(`/shops/${shopId}/users`, { method: 'GET' });
    return res.users || [];
  } catch (_) { return []; }
}

export default function shops() {
  const isSuperAdmin = window.RatnaOS?.auth?.hasPermission?.('shops:read') || state.currentUser?.role === 'admin';
  if (!isSuperAdmin) {
    return `
    <div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.shops?PAGE_TITLES.shops[0]:t('Shops')}</h1><p class="page-subtitle">${t('Access denied')}</p></div></div></div>
    <div class="card"><div class="card-body">${t('You do not have permission to manage shops.')}</div></div>`;
  }

  return `
  <div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.shops?PAGE_TITLES.shops[0]:t('Shops')}</h1><p class="page-subtitle">${t('Manage businesses and their users')}</p></div><div class="page-header-actions"><button class="btn btn-champagne" data-shop-create>${icon('plus')} ${t('New Business')}</button></div></div></div>

  <div class="card"><div class="card-header"><h2 class="card-title">${t('Businesses')}</h2></div><div class="card-body" id="shopList" style="padding:0">
    <div class="empty"><p class="empty-title">${t('Loading shops...')}</p></div>
  </div></div>

  <div class="card section shops-form-card" id="shopFormCard" style="display:none"><div class="card-header"><h2 class="card-title">${t('Create Business')}</h2></div><div class="card-body"><form id="shopForm" class="form">
    ${input('shopName', t('Business Name *'), 'text', '', 'required')}
    ${input('shopSlug', t('URL Slug *'), 'text', '', 'required')}
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px">
      ${select('shopCurrency', t('Currency'), ['NPR','USD','EUR','INR'].map(c => ({ value: c, label: c })), 'NPR')}
      ${select('shopCountry', t('Country'), ['NP','US','IN','GB'].map(c => ({ value: c, label: c })), 'NP')}
      ${input('shopTaxRate', t('Tax Rate %'), 'number', '13', 'min="0" max="100" step="0.1"')}
    </div>
    ${input('shopTaxLabel', t('Tax Label'), 'text', 'VAT')}
    ${input('shopVatNumber', t('VAT / PAN Number'), 'text', '')}
    <div class="field-full" style="display:flex;gap:8px"><button class="btn btn-champagne" type="submit">${t('Create Business')}</button><button type="button" class="btn btn-secondary" data-shop-form-cancel>${t('Cancel')}</button></div>
  </form></div></div>

  <div class="card section shop-users-card" style="display:none"><div class="card-header"><h2 class="card-title" id="shopUsersTitle">${t('Users')}</h2></div><div class="card-body"><div id="shopUsersList" style="padding:0"><div class="empty"><p class="empty-title">${t('Select a business to manage users')}</p></div></div></div></div>

  <div class="card section shop-user-create-card" style="display:none"><div class="card-header"><h2 class="card-title" id="shopUserCreateTitle">${t('Add User to Business')}</h2></div><div class="card-body"><form id="shopUserForm" class="form">
    <input type="hidden" name="targetShopId" id="shopUserTargetShopId">
    ${input('userName', t('Full Name *'), 'text', '', 'required')}
    ${input('userEmail', t('Email'), 'email', '')}
    ${input('userPassword', t('Password *'), 'password', '', 'required')}
    ${select('userRole', t('Role *'), ['admin','manager','sales','production','accountant','viewer'].map(r => ({ value: r, label: t(r) })), 'sales')}
    <div class="field-full" style="display:flex;gap:8px"><button class="btn btn-champagne" type="submit">${t('Create User')}</button><button type="button" class="btn btn-secondary" data-shop-user-form-cancel>${t('Cancel')}</button></div>
  </form></div></div>`;
}

export async function shopsInit() {
  // Render shop list
  const shops = await fetchShops();
  const listEl = document.getElementById('shopList');
  if (listEl) {
    if (!shops.length) {
      listEl.innerHTML = '<div class="empty"><p class="empty-title">' + t('No businesses found') + '</p><p class="empty-message">' + t('Create your first business') + '</p></div>';
    } else {
      listEl.innerHTML = rows(
        [t('Name'), t('Slug'), t('Currency'), t('Tax'), t('Status'), t('Actions')],
        shops.map(s => {
          const usersBtn = `<button class="btn btn-sm btn-outline" data-shop-users="${esc(s.id)}">${t('Manage Users')}</button>`;
          const editBtn = `<button class="btn btn-sm btn-outline" data-shop-edit="${esc(s.id)}">${t('Edit')}</button>`;
          return `<tr><td>${esc(s.name)}</td><td class="mono">${esc(s.slug)}</td><td>${esc(s.currency)}</td><td>${esc(s.tax_rate)}%</td><td><span class="badge badge-completed">${t('Active')}</span></td><td>${usersBtn} ${editBtn}</td></tr>`;
        }).join('')
      );
    }
  }

  // Bind shop form
  const form = document.getElementById('shopForm');
  if (form) {
    form.onsubmit = async (e) => {
      e.preventDefault();
      const d = data(form);
      try {
        const res = await api._request('/shops', { method: 'POST', body: { name: d.shopName, slug: d.shopSlug, currency: d.shopCurrency, country: d.shopCountry, tax_rate: d.shopTaxRate, tax_label: d.shopTaxLabel, vat_number: d.shopVatNumber } });
        if (res.success) {
          document.getElementById('shopFormCard').style.display = 'none';
          form.reset();
          shopsInit();
          notify(t('Business created'), 'success');
        }
      } catch (err) { notify(err.message || t('Failed to create business'), 'error'); }
    };
  }

  // Bind shop users form
  const userForm = document.getElementById('shopUserForm');
  if (userForm) {
    userForm.onsubmit = async (e) => {
      e.preventDefault();
      const d = data(userForm);
      const shopId = d.targetShopId;
      try {
        const res = await api._request(`/shops/${shopId}/users`, { method: 'POST', body: { username: d.userName, password: d.userPassword, role: d.userRole, name: d.userName, email: d.userEmail } });
        if (res.success) {
          document.getElementById('shopUserCreateCard').style.display = 'none';
          userForm.reset();
          notify(t('User created'), 'success');
        }
      } catch (err) { notify(err.message || t('Failed to create user'), 'error'); }
    };
  }

  // Bind dynamic UI for shop actions
  bindShopActions();
}

function bindShopActions() {
  document.querySelectorAll('[data-shop-create]').forEach(btn => {
    btn.onclick = () => { document.getElementById('shopFormCard').style.display = 'block'; };
  });
  document.querySelectorAll('[data-shop-form-cancel]').forEach(btn => {
    btn.onclick = () => { document.getElementById('shopFormCard').style.display = 'none'; };
  });
  document.querySelectorAll('[data-shop-users]').forEach(btn => {
    btn.onclick = async () => {
      const shopId = btn.dataset.shopUsers;
      const title = document.getElementById('shopUsersTitle');
      const list = document.getElementById('shopUsersList');
      const usersCard = document.getElementById('shopUsersList').closest('.card');
      usersCard.style.display = 'block';
      title.textContent = t('Users') + ' \u2022 ' + btn.closest('tr')?.querySelector('td').textContent;
      const users = await fetchShopUsers(shopId);
      if (!users.length) {
        list.innerHTML = '<div class="empty"><p class="empty-title">' + t('No users') + '</p></div>';
      } else {
        list.innerHTML = rows(
          [t('Name'), t('Username'), t('Role'), t('Status')],
          users.map(u => `<tr><td>${esc(u.name)}</td><td class="mono">${esc(u.username)}</td><td>${t(u.role)}</td><td><span class="badge badge-completed">${t('Active')}</span></td></tr>`)
        );
      }
      // Show user create form
      const createCard = document.getElementById('shopUserCreateCard');
      createCard.style.display = 'block';
      document.getElementById('shopUserTargetShopId').value = shopId;
      document.getElementById('shopUserCreateTitle').textContent = t('Add User to Business') + ' \u2022 ' + btn.closest('tr')?.querySelector('td').textContent;
    };
  });
  document.querySelectorAll('[data-shop-user-form-cancel]').forEach(btn => {
    btn.onclick = () => { document.getElementById('shopUserCreateCard').style.display = 'none'; };
  });
}
