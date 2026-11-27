import { state, money, num, rnd, t, icon, input, select, textarea, rows, card, esc, fmtDate, PAGE_TITLES, PAYMENT_METHODS } from '../src.js';

function cashDrawerStatusBadge(status){
  return `<span class="badge ${status === 'closed' ? 'badge-completed' : 'badge-open'}">${esc(t(status === 'closed' ? 'Closed' : 'Open'))}</span>`;
}

function cashDrawerList(){
  const openDrawer = state.cashDrawers.find(d => d.status === 'open');
  const bodyRows = state.cashDrawers.map(d => {
    const variance = num(d.variance || 0);
    const varianceClass = variance > 0 ? 'text-success' : variance < 0 ? 'text-danger' : '';
    return '<tr><td class="mono">' + esc((d.id||'').slice(-8)) + '</td><td>' + esc(fmtDate(d.opened_at || '')) + '</td><td>' + esc(d.closed_at ? fmtDate(d.closed_at) : '-') + '</td><td class="mono align-right">' + money(num(d.opening_balance||0)/100) + '</td><td class="mono align-right">' + (d.closing_balance !== null ? money(num(d.closing_balance)/100) : '-') + '</td><td class="mono align-right ' + varianceClass + '">' + (d.variance !== null ? money(num(d.variance)/100) : '-') + '</td><td>' + cashDrawerStatusBadge(d.status) + '</td><td><button class="btn btn-sm btn-outline" data-cashdrawer-open="' + d.id + '">' + t('Open') + '</button>' + (d.status === 'open' ? ' <button class="btn btn-sm btn-outline" data-cashdrawer-close="' + d.id + '">' + t('Close') + '</button>' : '') + '</td></tr>';
  }).join('');
  const emptyRow = '<tr><td colspan="8" class="align-center">' + t('No cash drawers yet') + '</td></tr>';

  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.cashDrawer[0]}</h1><p class="page-subtitle">${PAGE_TITLES.cashDrawer[1]}</p></div><div class="page-header-actions">
  <button class="btn btn-champagne" data-cashdrawer-new>${t('Open New Drawer')}</button>
</div></div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('Cash Drawers / Shifts')}</h2></div><div class="card-body" style="padding:0">${rows([t('ID'), t('Opened'), t('Closed'), t('Opening'), t('Closing'), t('Variance'), t('Status'), t('Action')], bodyRows || emptyRow)}</div></div>
${openDrawer ? `
<div class="card"><div class="card-header"><h2 class="card-title">${t('Current Open Drawer')} - ${esc(fmtDate(openDrawer.opened_at || ''))}</h2></div><div class="card-body"><div class="metric-grid">${card(t('Opening Balance'), money(num(openDrawer.opening_balance||0)/100))}${card(t('ID'), esc((openDrawer.id||'').slice(-8)))}</div><div style="margin-top:12px"><button class="btn btn-secondary btn-sm" data-cashdrawer-txn="${openDrawer.id}">${t('Add Cash In')}</button><button class="btn btn-secondary btn-sm" data-cashdrawer-txn-out="${openDrawer.id}">${t('Cash Out')}</button><button class="btn btn-champagne btn-sm" data-cashdrawer-close="${openDrawer.id}">${t('Close Drawer')}</button></div></div></div>` : ''}`;
}

function cashDrawerNew(){
  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.cashDrawer[0]} - ${t('Open New Drawer')}</h1><p class="page-subtitle">${PAGE_TITLES.cashDrawer[1]}</p></div></div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('Open New Cash Drawer')}</h2></div><div class="card-body"><form id="cashDrawerForm" class="form">
${input('openingBalance', t('Opening Balance (NPR)'), 'number', '0', 'min="0" step="0.01"')}
${textarea('notes', t('Notes'))}
<div class="field-full"><button class="btn btn-champagne" type="submit">${t('Open Drawer')}</button></div>
</form></div></div>`;
}

function cashDrawerDetail(drawerId){
  const d = state.cashDrawers.find(x => x.id === drawerId);
  if (!d) return cashDrawerList();
  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.cashDrawer[0]} - ${t('Drawer Details')}</h1><p class="page-subtitle">${PAGE_TITLES.cashDrawer[1]}</p></div><div class="page-header-actions">
  <button class="btn btn-outline" data-cashdrawer-back>${t('Back')}</button>
</div></div></div>
<div class="metric-grid">${card(t('Status'), t(d.status === 'open' ? 'Open' : 'Closed'))}${card(t('Opening Balance'), money(num(d.opening_balance||0)/100))}${card(t('Closing Balance'), d.closing_balance !== null ? money(num(d.closing_balance)/100) : '-')}${card(t('Expected Close'), d.expected_close !== null ? money(num(d.expected_close)/100) : '-')}${card(t('Variance'), money(num(d.variance||0)/100), num(d.variance||0) >= 0 ? 'text-success' : 'text-danger')}</div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('Transactions')}</h2></div><div class="card-body"><div style="max-height:400px;overflow:auto">${rows([t('Time'), t('Type'), t('Amount'), t('Reason'), t('Reference')], [] /* txns loaded separately */)}</div></div></div>
<div style="margin-top:16px">${d.status === 'open' ? `<button class="btn btn-champagne" data-cashdrawer-close="${drawerId}">${t('Close Drawer')}</button>` : ''}</div>`;
}

export default function cashDrawer(){
  const view = state.cashDrawerView || 'list';
  if (view === 'new') return cashDrawerNew();
  if (view === 'detail') return cashDrawerDetail(state.cashDrawerDetailId);
  return cashDrawerList();
}
