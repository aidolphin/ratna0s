import { state, money, num, rnd, t, icon, input, select, textarea, rows, card, esc, fmtDate, PAGE_TITLES, PAYMENT_METHODS } from '../src.js';

function repairStatusBadge(status){
  const map={'received':'badge-open','in_progress':'badge-inprogress','quality_check':'badge-qc','ready':'badge-ready','delivered':'badge-completed','cancelled':'badge-cancelled'};
  return `<span class="badge ${map[status]||'badge-open'}">${esc(t(status||'Received'))}</span>`;
}

function repairList(){
  const repairs = state.repairs || [];
  const repairRows = repairs.map(r => {
    const balance = num(r.balance_cents) > 0 ? money(num(r.balance_cents)/100) : '0';
    return '<tr><td><code class="mono">' + esc((r.id||'').slice(-8)) + '</code></td><td>' + esc(r.customer_name || '-') + '</td><td>' + esc(r.phone || '-') + '</td><td>' + esc(r.item_description || '-') + '</td><td>' + esc(r.repair_type || '-') + '</td><td>' + esc(r.metal_type || '-') + ' ' + esc(r.purity || '') + '</td><td class="mono align-right">' + num(r.weight).toFixed(3) + ' g</td><td class="mono align-right">' + money(num(r.estimate_cents||0)/100) + '</td><td class="mono align-right">' + money(num(r.final_cents||0)/100) + '</td><td>' + repairStatusBadge(r.status) + '</td><td class="mono align-right">' + balance + '</td><td><button class="btn btn-sm btn-outline" data-repair-edit="' + r.id + '">' + t('Edit') + '</button><button class="btn btn-sm btn-outline" data-repair-del="' + r.id + '">' + t('Delete') + '</button></td></tr>';
  }).join('');
  const emptyRow = '<tr><td colspan="12" class="align-center">' + t('No repair jobs registered') + '</td></tr>';

  const totalRepairs = repairs.length;
  const pendingRepairs = repairs.filter(r => r.status === 'received' || r.status === 'in_progress').length;
  const totalOutstanding = rnd(repairs.reduce((s, r) => s + num(r.balance_cents || 0), 0) / 100);
  const deliveredRepairs = repairs.filter(r => r.status === 'delivered').length;

  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.repair[0]}</h1><p class="page-subtitle">${PAGE_TITLES.repair[1]}</p></div><div class="page-header-actions">
  <button class="btn btn-champagne" data-tab="repair" data-action="new">${t('New Repair Job')}</button>
</div></div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('Repair Jobs')}</h2></div><div class="card-body" style="padding:0">${rows([t('ID'), t('Customer'), t('Phone'), t('Item'), t('Type'), t('Metal'), t('Weight'), t('Estimate'), t('Final'), t('Status'), t('Balance'), t('Actions')], repairRows || emptyRow)}</div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('Overview')}</h2></div><div class="card-body"><div class="metric-grid">${card(t('Total Repairs'), totalRepairs)}${card(t('Pending'), pendingRepairs)}${card(t('Delivered'), deliveredRepairs)}${card(t('Outstanding Balance'), money(totalOutstanding))}</div></div></div>`;
}

function repairNew(){
  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.repair[0]} - ${t('New Repair Job')}</h1><p class="page-subtitle">${PAGE_TITLES.repair[1]}</p></div></div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('New Repair Job')}</h2></div><div class="card-body"><form id="repairForm" class="form">
${input('customerName', t('Customer Name'), 'text', '', 'placeholder="Walk-in Customer"')}
${input('phone', t('Phone'), 'tel')}
${select('customerId', t('Customer (optional)'), [], '', 'placeholder="Select customer..."')}
${input('itemDescription', t('Item Description'), 'text', '', 'placeholder="e.g. Gold ring resize"')}
${select('metalType', t('Metal Type'), ['Gold', 'Silver', 'Platinum'], 'Gold')}
${input('purity', t('Purity'), 'text', '22K', 'placeholder="e.g. 22K, 18K, 925"')}
${input('weight', t('Weight (g)'), 'number', '', 'min="0" step="0.001"')}
${select('repairType', t('Repair Type'), ['resize', 'polish', 'stone_setting', 'rhodium', 'other'], 'resize')}
${input('estimateCents', t('Estimate (NPR)'), 'number', '', 'min="0" step="0.01"')}
${input('deliveryDate', t('Promised Delivery Date'), 'date')}
${textarea('notes', t('Notes'))}
<div class="field-full"><button class="btn btn-champagne" type="submit">${t('Create Repair Job')}</button></div>
</form></div></div>`;
}

function repairEdit(editId){
  const repairs = state.repairs || [];
  const r = repairs.find(x => x.id === editId);
  if (!r) return repairList();
  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.repair[0]} - ${t('Edit Repair Job')}</h1><p class="page-subtitle">${PAGE_TITLES.repair[1]}</p></div></div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('Edit Repair Job')}</h2></div><div class="card-body"><form id="repairForm" class="form" data-edit-id="${editId}">
${input('customerName', t('Customer Name'), 'text', r.customer_name || '')}
${input('phone', t('Phone'), 'tel', r.phone || '')}
${input('itemDescription', t('Item Description'), 'text', r.item_description || '')}
${select('metalType', t('Metal Type'), ['Gold', 'Silver', 'Platinum'], r.metal_type || 'Gold')}
${input('purity', t('Purity'), 'text', r.purity || '22K')}
${input('weight', t('Weight (g)'), 'number', r.weight || '', 'min="0" step="0.001"')}
${select('repairType', t('Repair Type'), ['resize', 'polish', 'stone_setting', 'rhodium', 'other'], r.repair_type || 'resize')}
${select('status', t('Status'), ['received', 'in_progress', 'quality_check', 'ready', 'delivered', 'cancelled'], r.status || 'received')}
${input('estimateCents', t('Estimate (NPR)'), 'number', num(r.estimate_cents||0)/100, 'min="0" step="0.01"')}
${input('finalCents', t('Final Amount (NPR)'), 'number', num(r.final_cents||0)/100, 'min="0" step="0.01"')}
${input('advanceCents', t('Advance Received (NPR)'), 'number', num(r.advance_cents||0)/100, 'min="0" step="0.01"')}
${input('deliveryDate', t('Promised Delivery Date'), 'date', r.delivery_date || '')}
${textarea('notes', t('Notes'), r.notes || '')}
<div class="field-full"><button class="btn btn-champagne" type="submit">${t('Update Repair Job')}</button></div>
</form></div></div>`;
}

export default function repair(){
  const view = state.repairView || 'list';
  if (view === 'new') return repairNew();
  if (view === 'edit') return repairEdit(state.repairEditId);
  return repairList();
}
