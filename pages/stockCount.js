import { state, money, num, rnd, t, icon, input, select, textarea, rows, card, esc, fmtDate, PAGE_TITLES } from '../src.js';

function stockCountStatusBadge(status){
  const map = { open: 'badge-open', counted: 'badge-inprogress', posted: 'badge-completed', cancelled: 'badge-cancelled' };
  return `<span class="badge ${map[status] || 'badge-open'}">${esc(t(status || 'Open'))}</span>`;
}

function stockCountList(){
  const counts = state.stockCounts || [];
  const countRows = counts.map(c => {
    return '<tr><td class="mono">' + esc((c.id||'').slice(-8)) + '</td><td><strong>' + esc(c.count_number) + '</strong></td><td>' + esc(fmtDate(c.count_date || '')) + '</td><td>' + esc(c.branch_name || c.branch_id || '-') + '</td><td>' + stockCountStatusBadge(c.status) + '</td><td class="mono align-right">' + (c.item_count !== undefined ? c.item_count : '-') + '</td><td><button class="btn btn-sm btn-outline" data-stockcount-open="' + c.id + '">' + t('View') + '</button>' + (c.status === 'open' ? ' <button class="btn btn-sm btn-outline" data-stockcount-count="' + c.id + '">' + t('Count Items') + '</button>' : '') + (c.status === 'counted' ? ' <button class="btn btn-sm btn-outline btn-champagne" data-stockcount-post="' + c.id + '">' + t('Post Variance') + '</button>' : '') + (c.status === 'open' ? ' <button class="btn btn-sm btn-outline btn-danger" data-stockcount-del="' + c.id + '">' + t('Delete') + '</button>' : '') + '</td></tr>';
  }).join('');
  const emptyRow = '<tr><td colspan="8" class="align-center">' + t('No stock counts yet') + '</td></tr>';
  const openCounts = counts.filter(c => c.status === 'open').length;

  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.stockCount[0]}</h1><p class="page-subtitle">${PAGE_TITLES.stockCount[1]}</p></div><div class="page-header-actions">
  <button class="btn btn-champagne" data-stockcount-new>${t('New Stock Count')}</button>
</div></div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('Stock Count Sheets')}</h2></div><div class="card-body" style="padding:0">${rows([t('ID'), t('Count Number'), t('Date'), t('Branch'), t('Status'), t('Items'), t('Actions')], countRows || emptyRow)}</div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('Overview')}</h2></div><div class="card-body"><div class="metric-grid">${card(t('Total Counts'), counts.length)}${card(t('Open'), openCounts)}${card(t('Counted'), counts.filter(c => c.status === 'counted').length)}${card(t('Posted'), counts.filter(c => c.status === 'posted').length)}</div></div></div>`;
}

function stockCountNew(){
  const branches = state.branches || [];
  const branchOpts = branches.map(b => `<option value="${esc(b.id)}">${esc(b.name)} (${esc(b.code)})</option>`).join('');
  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.stockCount[0]} - ${t('New Stock Count')}</h1><p class="page-subtitle">${PAGE_TITLES.stockCount[1]}</p></div><div class="page-header-actions">
  <button class="btn btn-outline" data-stockcount-back>${t('Back')}</button>
</div></div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('New Stock Count')}</h2></div><div class="card-body"><form id="stockCountForm" class="form">
${select('branch_id', t('Branch'), branchOpts || '<option value="">No branches available</option>', '')}
${input('count_date', t('Count Date'), 'date', new Date().toISOString().slice(0, 10))}
${textarea('notes', t('Notes'))}
<div class="field-full"><button class="btn btn-champagne" type="submit">${t('Create Stock Count')}</button></div>
</form></div></div>`;
}

function stockCountDetail(countId){
  const counts = state.stockCounts || [];
  const c = counts.find(x => x.id === countId);
  if (!c) return stockCountList();
  const items = c.items || [];
  const itemRows = items.map(it => {
    const vq = num(it.variance_quantity || 0);
    const vw = num(it.variance_weight || 0);
    const vqClass = vq > 0 ? 'text-success' : vq < 0 ? 'text-danger' : '';
    const vwClass = vw > 0 ? 'text-success' : vw < 0 ? 'text-danger' : '';
    return '<tr><td class="mono">' + esc(it.sku) + '</td><td>' + esc(it.name) + '</td><td>' + esc(it.metal_type) + ' ' + esc(it.purity) + '</td><td class="mono align-right">' + num(it.system_quantity || 0).toFixed(0) + '</td><td class="mono align-right">' + num(it.system_weight || 0).toFixed(3) + '</td><td class="mono align-right"><input type="number" data-scitem-qty="' + it.id + '" value="' + num(it.counted_quantity || 0) + '" step="0.001" style="width:80px"></td><td class="mono align-right"><input type="number" data-scitem-wt="' + it.id + '" value="' + num(it.counted_weight || 0).toFixed(3) + '" step="0.001" style="width:80px"></td><td class="mono align-right ' + vqClass + '">' + vq.toFixed(0) + '</td><td class="mono align-right ' + vwClass + '">' + vw.toFixed(3) + '</td><td><span class="badge ' + (it.status === 'counted' ? 'badge-completed' : 'badge-open') + '">' + esc(t(it.status || 'pending')) + '</span></td><td><button class="btn btn-sm btn-outline" data-scitem-save="' + it.id + '">' + t('Save') + '</button></td></tr>';
  }).join('');
  const emptyRow = '<tr><td colspan="11" class="align-center">' + t('No items in this count yet') + '</td></tr>';
  const totalVariance = items.reduce((s, it) => s + Math.abs(num(it.variance_quantity || 0)), 0);

  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.stockCount[0]} - ${t('Stock Count Details')}</h1><p class="page-subtitle">${esc(c.count_number)}</p></div><div class="page-header-actions">
  <button class="btn btn-outline" data-stockcount-back>${t('Back')}</button>
  ${c.status === 'open' ? '<button class="btn btn-champagne" data-stockcount-additem="' + c.id + '">' + t('Add Item') + '</button>' : ''}
  ${c.status === 'counted' ? '<button class="btn btn-champagne" data-stockcount-post="' + c.id + '">' + t('Post Variance') + '</button>' : ''}
</div></div></div>
<div class="metric-grid">${card(t('Status'), t(c.status === 'open' ? 'Open' : c.status === 'counted' ? 'Counted' : c.status === 'posted' ? 'Posted' : 'Cancelled'))}${card(t('Branch'), esc(c.branch_name || c.branch_id || '-'))}${card(t('Total Variance'), totalVariance.toFixed(0) + ' items')}${card(t('Items Counted'), items.filter(i => i.status === 'counted').length + ' / ' + items.length)}</div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('Counted Items')}</h2></div><div class="card-body" style="padding:0">${rows([t('SKU'), t('Name'), t('Metal'), t('Sys Qty'), t('Sys Wt'), t('Counted Qty'), t('Counted Wt'), t('Var Qty'), t('Var Wt'), t('Status'), t('Action')], itemRows || emptyRow)}</div></div>`;
}

function stockCountNewItem(countId){
  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.stockCount[0]} - ${t('Add Counted Item')}</h1><p class="page-subtitle">${PAGE_TITLES.stockCount[1]}</p></div><div class="page-header-actions">
  <button class="btn btn-outline" data-stockcount-back-to-detail="${countId}">${t('Back')}</button>
</div></div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('Add Item to Stock Count')}</h2></div><div class="card-body"><form id="stockCountItemForm" class="form">
${input('sku', t('SKU'), 'text', '', 'placeholder="e.g. GOLD-22K-001"')}
${input('name', t('Item Name'), 'text', '', 'placeholder="e.g. 22K Gold Ring"')}
${select('category', t('Category'), ['gold', 'silver', 'platinum', 'diamond'], 'gold')}
${input('metal_type', t('Metal Type'), 'text', 'Gold')}
${input('purity', t('Purity'), 'text', '22K')}
${input('system_quantity', t('System Quantity'), 'number', '0', 'min="0" step="1"')}
${input('system_weight', t('System Weight (g)'), 'number', '0', 'min="0" step="0.001"')}
${input('counted_quantity', t('Counted Quantity'), 'number', '0', 'min="0" step="1"')}
${input('counted_weight', t('Counted Weight (g)'), 'number', '0', 'min="0" step="0.001"')}
${textarea('notes', t('Notes'))}
<input type="hidden" id="stockCountId" value="${esc(countId)}">
<div class="field-full"><button class="btn btn-champagne" type="submit">${t('Add Item')}</button></div>
</form></div></div>`;
}

export default function stockCount(){
  const view = state.stockCountView || 'list';
  const detailId = state.stockCountDetailId;
  const itemCountId = state.stockCountItemId;
  if (view === 'new') return stockCountNew();
  if (view === 'detail' && detailId) return stockCountDetail(detailId);
  if (view === 'newitem' && itemCountId) return stockCountNewItem(itemCountId);
  return stockCountList();
}
