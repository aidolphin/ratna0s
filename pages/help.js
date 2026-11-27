import { t, icon, esc, state, PAGE_TITLES } from '../src.js';

const MODULES = [
  ['dashboard', 'chart', 'See stock value, sales, open jobs, gold/silver balances and daily metal rates at a glance.'],
  ['pos', 'cart', 'Record a sale: add items, choose customer and payment method, apply discount/tax, then print or download the receipt.'],
  ['inventory', 'sparkle', 'Add and manage jewellery items — SKU, barcode, metal, purity, weight, stones, cost, margin and photos.'],
  ['exchange', 'refresh', 'Record old-gold exchange receipts with weight, assessed purity, agreed rate and deductions.'],
  ['karigar', 'users', 'Manage karigars/workshops and assign production jobs with issued/returned metal and labour.'],
  ['production', 'clock', 'Track each job through its stages, record wastage and quality checks, and export the job card.'],
  ['repair', 'repair', 'Log customer repair jobs with item details, purity, notes and status.'],
  ['metals', 'gem', 'Maintain the metal ledger: opening balances, purchases, issues, returns and period posting.'],
  ['cashDrawer', 'wallet', 'Open/close a cash shift, record cash-in/cash-out, and reconcile the closing balance and variance.'],
  ['accounting', 'accounting', 'Double-entry ledger, vouchers, day/cash/bank books, trial balance and fiscal-year close.'],
  ['expenses', 'expenses', 'Track business expenses by category and period.'],
  ['suppliers', 'users', 'Supplier ledger, purchases and payments with outstanding balances.'],
  ['tax', 'file', 'VAT/GST and TDS registers, liability and returns.'],
  ['reports', 'chart', 'Sales, purchases, stock valuation, metal balances, P&L and daily cash reports.'],
  ['branches', 'layers', 'Manage multiple shop locations and per-branch stock.'],
  ['stockCount', 'check', 'Run physical stock counts and post variances.'],
  ['stockAdjustment', 'edit', 'Post manual stock adjustments with a reason and audit trail.'],
  ['settings', 'settings', 'Shop profile, language, country, currency, tax, calendar, users and roles.'],
  ['shops', 'layers', 'Create and manage businesses (multi-tenant).'],
  ['subscription', 'subscription', 'View and manage the plan and billing.'],
  ['knowledge', 'knowledge', 'Jewellery catalogue, gemstones, metals/purity, units, ring sizes and compliance reference.'],
];

const FAQ = [
  ['Where is my data saved?', 'With the backend connected, data is stored securely in PostgreSQL. In local/offline mode it is saved in this browser only — export a JSON backup regularly.'],
  ['How do I add a new user or change a role?', 'Open Settings → Users & Roles. Only admin/owner can create users or change roles. Self-registration is limited to non-privileged roles.'],
  ['Why can I not see a page?', 'Pages appear based on your role permissions. Ask an admin to grant the matching permission (for example inventory:read). The Help page is always available.'],
  ['How do I print a receipt or job card?', 'On the sale receipt or job card, use the Download / Print button. For best results use a modern browser with pop-ups allowed.'],
  ['The app shows "Page error" or a blank page.', 'Hard-reload (Ctrl/Cmd+Shift+R). If it persists, check your connection to the backend and that your session has not expired, then sign in again.'],
  ['How do I back up my data?', 'In local mode use Settings → export JSON backup. With the backend, scheduled backups run automatically; an admin can also trigger one from the backup section.'],
  ['Can I use Nepali / Hindi?', 'Yes. Switch language from the EN / ने / हि control in the header, or Settings → Language.'],
  ['My login fails or is locked.', 'After several failed attempts the account locks for a short period. Wait, then try again, or ask an admin to reset the password.'],
];

function faqHtml() {
  return FAQ.map(([q, a]) => `<details class="help-faq"><summary>${esc(t(q))}</summary><div class="help-faq-a">${esc(t(a))}</div></details>`).join('');
}

function moduleCards() {
  return MODULES.map(([tab, ic, desc]) => `
    <button class="help-mod" data-tab="${tab}">
      <span class="help-mod-icon">${icon(ic)}</span>
      <span class="help-mod-body">
        <span class="help-mod-title">${esc(PAGE_TITLES[tab] ? PAGE_TITLES[tab][0] : tab)}</span>
        <span class="help-mod-desc">${esc(t(desc))}</span>
      </span>
    </button>`).join('');
}

export default function help() {
  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.help[0]}</h1><p class="page-subtitle">${PAGE_TITLES.help[1]}</p></div></div></div>

<div class="card section">
  <div class="card-header"><h2 class="card-title">${t('Getting Started')}</h2></div>
  <div class="card-body">
    <ol class="help-steps">
      <li>${t('Sign in with the username and password created by your administrator.')}</li>
      <li>${t('Open Settings and confirm your shop name, currency, tax and calendar.')}</li>
      <li>${t('Add your jewellery items in Inventory (SKU, metal, purity, weight, price).')}</li>
      <li>${t('Record your first sale in Point of Sale, then print the receipt.')}</li>
      <li>${t('Use Reports to review sales, stock and metal balances.')}</li>
    </ol>
  </div>
</div>

<div class="card section">
  <div class="card-header"><h2 class="card-title">${t('Module Guide')}</h2></div>
  <div class="card-body">
    <div class="help-mod-grid">${moduleCards()}</div>
  </div>
</div>

<div class="card section">
  <div class="card-header"><h2 class="card-title">${t('Frequently Asked Questions')}</h2></div>
  <div class="card-body"><div class="help-faq-list">${faqHtml()}</div></div>
</div>

<div class="card section">
  <div class="card-header"><h2 class="card-title">${t('Help Desk')}</h2></div>
  <div class="card-body">
    <p class="muted" style="margin-top:0">${t('Need help? Contact your administrator or the RatnaOS support desk.')}</p>
    <div class="help-contact">${state.settings.helpEmail ? `<a class="help-contact-item" href="mailto:${esc(state.settings.helpEmail)}">${icon('mail')}<span>${esc(state.settings.helpEmail)}</span></a>` : ''}${state.settings.helpPhone ? `<a class="help-contact-item" href="tel:${esc(state.settings.helpPhone)}">${icon('phone')}<span>${esc(state.settings.helpPhone)}</span></a>` : ''}</div>
    <p class="note note-caution" style="margin-top:12px">${t('For account, billing or data issues, include your shop name and the exact error message when contacting support.')}</p>
  </div>
</div>`;
}