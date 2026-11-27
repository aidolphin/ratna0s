import { t, icon, input, select, textarea, esc, fmtDate, PAGE_TITLES } from '../src.js';

const VALID_CURRENCIES = ['NPR', 'USD', 'EUR', 'INR'];
const VALID_COUNTRIES = ['NP', 'US', 'IN', 'GB'];
const VALID_WEIGHT_UNITS = ['gram', 'tola', 'kg', 'pennyweight', 'ounce'];
const VALID_CALENDARS = ['bs', 'ad'];
const SLUG_REGEX = /^[a-z0-9]([a-z0-9-]{1,58}[a-z0-9])?$/;

let onboardStep = 1;
let onboardData = {};
let onboardError = null;
let onboardLoading = false;

function stepBadge(n) {
  return `
  <div class="onboard-steps">
    <div class="onboard-step ${n <= 1 ? 'active' : ''}">${icon('sparkle')}<span>${t('Business')}</span></div>
    <div class="onboard-step ${n <= 2 ? 'active' : ''}">${icon('user')}<span>${t('Owner')}</span></div>
    <div class="onboard-step ${n === 3 ? 'active' : n < 3 ? 'done' : ''}">${icon('check')}<span>${t('Review')}</span></div>
  </div>`;
}

function renderBusinessStep() {
  return `
  <form id="onboardBizForm" class="onboard-form">
    <div style="display:grid;grid-template-columns:1fr;gap:16px">
      ${input('businessName', t('Business Name *'), 'text', onboardData.businessName || '', 'required')}
      <p class="small muted">${t('The display name of your business')}</p>
      ${input('shopSlug', t('Shop URL Slug *'), 'text', onboardData.shopSlug || '', 'required')}
      <p class="small muted">${t('Used in your shop URL. Lowercase letters, numbers, and hyphens only. Example: my-jewelry')}</p>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px">
        ${select('currency', t('Currency'), VALID_CURRENCIES.map(c => ({ value: c, label: c })), onboardData.currency || 'NPR')}
        ${select('country', t('Country'), VALID_COUNTRIES.map(c => ({ value: c, label: c })), onboardData.country || 'NP')}
        ${input('taxRate', t('Tax Rate %'), 'number', String(onboardData.taxRate !== undefined ? onboardData.taxRate : 13), 'min="0" max="100" step="0.1"')}
      </div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px">
        ${select('weightUnit', t('Weight Unit'), VALID_WEIGHT_UNITS.map(u => ({ value: u, label: u })), onboardData.weightUnit || 'gram')}
        ${select('calendar', t('Calendar'), VALID_CALENDARS.map(c => ({ value: c, label: c })), onboardData.calendar || 'bs')}
        ${input('vatNumber', t('VAT / PAN Number'), 'text', onboardData.vatNumber || '')}
      </div>
    </div>
    <div class="onboard-actions">
      <button type="button" class="btn btn-secondary" data-onboard-next>${t('Next')}</button>
    </div>
  </form>`;
}

function renderOwnerStep() {
  return `
  <form id="onboardOwnerForm" class="onboard-form">
    <div style="display:grid;grid-template-columns:1fr;gap:16px">
      ${input('ownerName', t('Full Name *'), 'text', onboardData.ownerName || '', 'required')}
      ${input('ownerUsername', t('Username *'), 'text', onboardData.ownerUsername || '', 'required')}
      <p class="small muted">${t('Used to sign in. Cannot be changed later')}</p>
      ${input('ownerPassword', t('Password *'), 'password', '', 'required')}
      <p class="small muted">${t('Minimum 8 characters')}</p>
      ${input('ownerEmail', t('Email'), 'email', onboardData.ownerEmail || '')}
      ${input('ownerPhone', t('Phone'), 'tel', onboardData.ownerPhone || '')}
    </div>
    <div class="onboard-actions">
      <button type="button" class="btn btn-secondary" data-onboard-prev>${t('Back')}</button>
      <button type="button" class="btn btn-champagne" data-onboard-next>${t('Create Business')}</button>
    </div>
  </form>`;
}

function renderReviewStep() {
  const shop = onboardData;
  return `
  <div class="onboard-review">
    <div style="display:grid;grid-template-columns:1fr;gap:12px">
      <div><span class="small muted">${t('Business Name')}</span><div>${esc(shop.businessName || '')}</div></div>
      <div><span class="small muted">${t('Shop Slug')}</span><div class="mono">${esc(shop.shopSlug || '')}</div></div>
      <div><span class="small muted">${t('Currency')}</span><div>${esc(shop.currency || '')}</div></div>
      <div><span class="small muted">${t('Country')}</span><div>${esc(shop.country || '')}</div></div>
      <div><span class="small muted">${t('Tax Rate')}</span><div>${esc(shop.taxRate || '')}%</div></div>
      <div><span class="small muted">${t('Owner Name')}</span><div>${esc(shop.ownerName || '')}</div></div>
      <div><span class="small muted">${t('Owner Username')}</span><div class="mono">${esc(shop.ownerUsername || '')}</div></div>
      <div><span class="small muted">${t('Owner Email')}</span><div>${esc(shop.ownerEmail || '-')}</div></div>
    </div>
  </div>
  <div class="onboard-actions">
    <button type="button" class="btn btn-secondary" data-onboard-prev>${t('Back')}</button>
    <button type="button" class="btn btn-champagne" data-onboard-submit>${t('Create Business & Sign In')}</button>
  </div>`;
}

export default function onboard() {
  const title = PAGE_TITLES.onboard ? PAGE_TITLES.onboard[0] : t('Register Business');
  const subtitle = PAGE_TITLES.onboard ? PAGE_TITLES.onboard[1] : t('Create your jewellery business');

  const stepContent = onboardStep === 1 ? renderBusinessStep() : onboardStep === 2 ? renderOwnerStep() : renderReviewStep();

  const html = `
  <div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${esc(title)}</h1><p class="page-subtitle">${esc(subtitle)}</p></div></div></div>

  <div class="onboard-container">
    <div class="onboard-card">
      <div class="onboard-header">
        <div class="onboard-brand">${icon('gem')} <span class="onboard-brand-name">RatnaOS</span></div>
        <span class="onboard-tagline">${t('Multi-business ready')}</span>
      </div>

      ${onboardError ? `<div class="onboard-error">${esc(onboardError)}</div>` : ''}

      ${stepBadge(onboardStep)}
      <div class="onboard-progress"><div class="onboard-progress-bar" style="width:${(onboardStep / 3) * 100}%"></div></div>

      <div class="onboard-body">${stepContent}</div>

      <div class="onboard-footer">
        <p class="small muted">${t('Already have an account?')}&nbsp;<button type="button" class="btn-link" data-tab="login">${t('Sign in')}</button></p>
      </div>
    </div>
  </div>`;

  // Self-initialize after DOM is painted
  setTimeout(() => onboardInit(), 0);
  return html;
}

export async function onboardInit() {
  // Bind step navigation
  document.querySelectorAll('[data-onboard-next]').forEach(btn => {
    btn.onclick = async (e) => {
      e.preventDefault();
      if (onboardStep === 1) {
        await handleBizNext();
      } else if (onboardStep === 2) {
        await handleOwnerNext();
      } else if (onboardStep === 3) {
        await handleSubmit();
      }
    };
  });
  document.querySelectorAll('[data-onboard-prev]').forEach(btn => {
    btn.onclick = (e) => {
      e.preventDefault();
      onboardStep = Math.max(1, onboardStep - 1);
      onboardError = null;
      render();
    };
  });
}

function render() {
  window.RatnaOS.render();
}

async function handleBizNext() {
  const form = document.getElementById('onboardBizForm');
  if (!form) return;
  const d = data(form);

  const errors = [];
  if (!d.businessName || String(d.businessName).trim().length < 2) errors.push(t('Business name required'));
  if (!d.shopSlug || !SLUG_REGEX.test(String(d.shopSlug).trim())) errors.push(t('Invalid shop slug'));
  if (!VALID_CURRENCIES.includes(d.currency)) errors.push(t('Invalid currency'));
  if (!VALID_COUNTRIES.includes(d.country)) errors.push(t('Invalid country'));
  const tr = Number(d.taxRate);
  if (!Number.isFinite(tr) || tr < 0 || tr > 100) errors.push(t('Invalid tax rate'));
  if (!VALID_WEIGHT_UNITS.includes(d.weightUnit)) errors.push(t('Invalid weight unit'));
  if (!VALID_CALENDARS.includes(d.calendar)) errors.push(t('Invalid calendar'));

  if (errors.length > 0) {
    onboardError = errors.join('. ');
    render();
    return;
  }

  onboardData = {
    businessName: String(d.businessName).trim(),
    shopSlug: String(d.shopSlug).trim().toLowerCase(),
    currency: d.currency,
    country: d.country,
    taxRate: tr,
    taxLabel: 'VAT',
    weightUnit: d.weightUnit,
    calendar: d.calendar,
    vatNumber: String(d.vatNumber || '').trim(),
  };
  onboardError = null;
  onboardStep = 2;
  render();
}

async function handleOwnerNext() {
  const form = document.getElementById('onboardOwnerForm');
  if (!form) return;
  const d = data(form);

  const errors = [];
  if (!d.ownerName || String(d.ownerName).trim().length < 2) errors.push(t('Owner name required'));
  if (!d.ownerUsername || String(d.ownerUsername).trim().length < 3) errors.push(t('Owner username required (min 3 chars)'));
  if (!d.ownerPassword || d.ownerPassword.length < 8) errors.push(t('Password must be at least 8 characters'));

  if (errors.length > 0) {
    onboardError = errors.join('. ');
    render();
    return;
  }

  onboardData.ownerName = String(d.ownerName).trim();
  onboardData.ownerUsername = String(d.ownerUsername).trim();
  onboardData.ownerPassword = d.ownerPassword;
  onboardData.ownerEmail = String(d.ownerEmail || '').trim();
  onboardData.ownerPhone = String(d.ownerPhone || '').trim();
  onboardError = null;
  onboardStep = 3;
  render();
}

async function handleSubmit() {
  onboardLoading = true;
  render();

  try {
    const api = window.RatnaOS?.api;
    if (!api) throw new Error(t('API not available'));

    const res = await api._request('/public/onboard', {
      method: 'POST',
      body: {
        businessName: onboardData.businessName,
        shopSlug: onboardData.shopSlug,
        currency: onboardData.currency,
        country: onboardData.country,
        taxRate: onboardData.taxRate,
        taxLabel: onboardData.taxLabel,
        weightUnit: onboardData.weightUnit,
        calendar: onboardData.calendar,
        vatNumber: onboardData.vatNumber,
        ownerUsername: onboardData.ownerUsername,
        ownerPassword: onboardData.ownerPassword,
        ownerName: onboardData.ownerName,
        ownerEmail: onboardData.ownerEmail,
        ownerPhone: onboardData.ownerPhone,
      },
    });

    if (res.success) {
      // Auto-login: set token and shopId
      if (res.accessToken) {
        api.setToken(res.accessToken);
        api.setShopId(res.shop.id);
      }
      onboardError = null;
      onboardLoading = false;
      // Notify and redirect to dashboard
      window.RatnaOS?.showNotification?.(t('Business created and signed in'), 'success');
      window.location.hash = '#dashboard';
      render();
    } else {
      onboardError = res.message || t('Onboarding failed');
      onboardLoading = false;
      render();
    }
  } catch (err) {
    onboardLoading = false;
    onboardError = err.message || t('Onboarding failed');
    render();
  }
}

function data(form) {
  const fd = new FormData(form);
  const out = {};
  for (const [k, v] of fd.entries()) {
    if (v !== null && v !== undefined && v !== '') out[k] = v;
  }
  return out;
}
