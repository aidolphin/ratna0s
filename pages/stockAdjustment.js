import { state, money, num, rnd, t, icon, input, select, textarea, rows, card, esc, fmtDate, PAGE_TITLES } from '../src.js';

function stockAdjustmentStatusBadge(status){
  const map = { draft: 'badge-open', posted: 'badge-completed', cancelled: 'badge-cancelled' };
  return `<span class="badge ${map[status] || 'badge-open'}">${esc(t(status || 'Draft'))}</span>`;
}

function stockAdjustmentTypeBadge(type){
  const map = { count_variance: 'badge-info', damage: 'badge-warn', loss: 'badge-danger', found: 'badge-success' };
  return `<span class="badge ${map[type] || 'badge-info'}">${esc(t(type || 'count_variance'))}</span>`;
}

function stockAdjustmentList(){
  const adjustments = state.stockAdjustments || [];
  const adjRows = adjustments.map(a => {
    return '<tr><td class="mono">' + esc((a.id||'').slice(-8)) + '</td><td><strong>' + esc(a.adjustment_number) + '</strong></td><td>' + esc(fmtDate(a.adjustment_date || '')) + '</td><td>' + stockAdjustmentTypeBadge(a.type) + '</td><td>' + esc(a.branch_name || a.branch_id || '-') + '</td><td class="mono align-right">' + money(num(a.total_value_cents||0)/100) + '</td><td>' + stockAdjustmentStatusBadge(a.status) + '</td><td><button class="btn btn-sm btn-outline" data-stockadj-open="' + a.id + '">' + t('View') + '</button>' + (a.status === 'draft' ? ' <button class="btn btn-sm btn-outline" data-stockadj-additem="' + a.id + '">' + t('Add Item') + '</button>' : '') + (a.status === 'draft' ? ' <button class="btn btn-sm btn-outline btn-champagne" data-stockadj-post="' + a.id + '">' + t('Post') + '</button>' : '') + (a.status === 'draft' ? ' <button class="btn btn-sm btn-outline btn-danger" data-stockadj-del="' + a.id + '">' + t('Delete') + '</button>' : '') + '</td></tr>';
  }).join('');
  const emptyRow = '<tr><td colspan="9" class="align-center">' + t('No stock adjustments yet') + '</td></tr>';
  const draftCount = adjustments.filter(a => a.status === 'draft').length;
  const postedCount = adjustments.filter(a => a.status === 'posted').length;
  const totalValue = rnd(adjustments.reduce((s, a) => s + num(a.total_value_cents || 0), 0) / 100);

  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.stockAdjustment[0]}</h1><p class="page-subtitle">${PAGE_TITLES.stockAdjustment[1]}</p></div><div class="page-header-actions">
  <button class="btn btn-champagne" data-stockadj-new>${t('New Adjustment')}</button>
</div></div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('Stock Adjustments')}</h2></div><div class="card-body" style="padding:0">${rows([t('ID'), t('Number'), t('Date'), t('Type'), t('Branch'), t('Value'), t('Status'), t('Actions')], adjRows || emptyRow)}</div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('Overview')}</h2></div><div class="card-body"><div class="metric-grid">${card(t('Total Adjustments'), adjustments.length)}${card(t('Draft'), draftCount)}${card(t('Posted'), postedCount)}${card(t('Total Value'), money(totalValue))}</div></div></div>`;
}

function stockAdjustmentNew(){
  const branches = state.branches || [];
  const branchOpts = branches.map(b => `<option value="${esc(b.id)}">${esc(b.name)} (${esc(b.code)})</option>`).join('');
  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.stockAdjustment[0]} - ${t('New Adjustment')}</h1><p class="page-subtitle">${PAGE_TITLES.stockAdjustment[1]}</p></div><div class="page-header-actions">
  <button class="btn btn-outline" data-stockadj-back>${t('Back')}</button>
</div></div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('New Stock Adjustment')}</h2></div><div class="card-body"><form id="stockAdjustmentForm" class="form">
${select('branch_id', t('Branch'), branchOpts || '<option value="">No branches available</option>', '')}
${input('adjustment_date', t('Adjustment Date'), 'date', new Date().toISOString().slice(0, 10))}
${select('type', t('Type'), ['count_variance', 'damage', 'loss', 'found'], 'count_variance')}
${input('reason', t('Reason'), 'text', '', 'placeholder="e.g. Physical count variance"}')}
${textarea('notes', t('Notes'))}
<div class="field-full"><button class="btn btn-champagne" type="submit">${t('Create Adjustment')}</button></div>
</form></div></div>`;
}

function stockAdjustmentDetail(adjId){
  const adjustments = state.stockAdjustments || [];
  const a = adjustments.find(x => x.id === adjId);
  if (!a) return stockAdjustmentList();
  const items = a.items || [];
  const itemRows = items.map(it => {
    const dq = num(it.quantity_delta || 0);
    const dw = num(it.weight_delta || 0);
    const dqClass = dq > 0 ? 'text-success' : dq < 0 ? 'text-danger' : '';
    const dwClass = dw > 0 ? 'text-success' : dw < 0 ? 'text-danger' : '';
    return '<tr><td class="mono">' + esc(it.sku) + '</td><td>' + esc(it.name) + '</td><td>' + esc(it.metal_type) + ' ' + esc(it.purity) + '</td><td class="mono align-right ' + dqClass + '">' + dq.toFixed(0) + '</td><td class="mono align-right ' + dwClass + '">' + dw.toFixed(3) + '</td><td class="mono align-right">' + money(num(it.unit_cost_cents||0)/100) + '</td><td class="mono align-right">' + money(num(it.total_value_cents||0)/100) + '</td><td>' + esc(it.notes || '-') + '</td></tr>';
  }).join('');
  const emptyRow = '<tr><td colspan="8" class="align-center">' + t('No items in this adjustment yet') + '</td></tr>';

  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.stockAdjustment[0]} - ${t('Adjustment Details')}</h1><p class="page-subtitle">${esc(a.adjustment_number)}</p></div><div class="page-header-actions">
  <button class="btn btn-outline" data-stockadj-back>${t('Back')}</button>
  ${a.status === 'draft' ? '<button class="btn btn-sm btn-outline" data-stockadj-additem2="' + a.id + '">' + t('Add Item') + '</button>' : ''}
  ${a.status === 'draft' ? '<button class="btn btn-sm btn-outline btn-champagne" data-stockadj-post2="' + a.id + '">' + t('Post Adjustment') + '</button>' : ''}
</div></div></div>
<div class="metric-grid">${card(t('Number'), esc(a.adjustment_number))}${card(t('Status'), t(a.status === 'draft' ? 'Draft' : a.status === 'posted' ? 'Posted' : 'Cancelled'))}${card(t('Type'), t(a.type || 'count_variance'))}${card(t('Total Value'), money(num(a.total_value_cents||0)/100))}</div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('Adjustment Items')}</h2></div><div class="card-body" style="padding:0">${rows([t('SKU'), t('Name'), t('Metal'), t('Qty Delta'), t('Wt Delta'), t('Unit Cost'), t('Value'), t('Notes')], itemRows || emptyRow)}</div></div>`;
}

function stockAdjustmentNewItem(adjId){
  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.stockAdjustment[0]} - ${t('Add Adjustment Item')}</h1><p class="page-subtitle">${PAGE_TITLES.stockAdjustment[1]}</p></div><div class="page-header-actions">
  <button class="btn btn-outline" data-stockadj-back-to-detail="${adjId}">${t('Back')}</button>
</div></div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('Add Item to Adjustment')}</h2></div><div class="card-body"><form id="stockAdjustmentItemForm" class="form">
${input('sku', t('SKU'), 'text', '', 'placeholder="e.g. GOLD-22K-001"')}
${input('name', t('Item Name'), 'text', '', 'placeholder="e.g. 22K Gold Ring"')}
${input('metal_type', t('Metal Type'), 'text', 'Gold')}
${input('purity', t('Purity'), 'text', '22K')}
${input('quantity_delta', t('Quantity Delta'), 'number', '0', 'placeholder="+5 or -3"')}
${input('weight_delta', t('Weight Delta (g)'), 'number', '0', 'placeholder="+10.500 or -2.000"')}
${input('unit_cost_cents', t('Unit Cost (NPR)'), 'number', '0', 'min="0" step="0.01"')}
${textarea('notes', t('Notes'))}
<input type="hidden" id="stockAdjustmentId" value="${esc(adjId)}">
<div class="field-full"><button class="btn btn-champagne" type="submit">${t('Add Item')}</button></div>
</form></div></div>`;
}

export default function stockAdjustment(){
  const view = state.stockAdjustmentView || 'list';
  const detailId = state.stockAdjustmentDetailId;
  const itemAdjId = state.stockAdjustmentItemId;
  if (view === 'new') return stockAdjustmentNew();
  if (view === 'detail' && detailId) return stockAdjustmentDetail(detailId);
  if (view === 'newitem' && itemAdjId) return stockAdjustmentNewItem(itemAdjId);
  return stockAdjustmentList();
}
