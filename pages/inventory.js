import { state, stock, calcItem, money, num, rnd, t, icon, input, select, textarea, card, rows, esc, lt, PAGE_TITLES, JEWELRY_CATEGORIES, STATUS_OPTIONS, LOCATIONS, PURITY_OPTIONS, METAL_TYPES_BY_CATEGORY, generateSKU, generateBarcode, generateQRData, recordMovement, save } from '../src.js';

function renderInventoryList(list) {
  if (!list.length) return `<div class="empty"><svg class="empty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 9h6v6H9z"/></svg><p class="empty-title">${t('No items found')}</p><p class="empty-message">${t('Add your first jewellery item')}</p></div>`;
  const header = `<tr><th>${t('SKU')}</th><th>${t('Name')}</th><th>${t('Category')}</th><th>${t('Metal')}</th><th>${t('Purity')}</th><th>${t('Weight (g)')}</th><th>${t('Selling Price')}</th><th>${t('Status')}</th><th>${t('Actions')}</th></tr>`;
  const rows = list.map(i => {
    const cat = JEWELRY_CATEGORIES.find(c => c.id === i.category);
    const cost = calcItem.totalCost(i);
    const margin = i.sellingPrice ? ((i.sellingPrice - cost) / i.sellingPrice * 100) : 0;
    const statusClass = 'badge-' + (i.status || 'stock').toLowerCase().replace('_', '-');
    return `
    <tr data-id="${esc(i.id)}">
      <td><code class="mono">${esc(i.sku || i.code)}</code></td>
      <td>${esc(i.name)}</td>
      <td>${cat ? esc(t(cat.label)) : ''}</td>
      <td>${esc(lt(i.metalType || i.metal || ''))}</td>
      <td>${esc(i.purity)}</td>
      <td class="align-right">${num(i.netWeight || i.weight || 0).toFixed(3)}</td>
      <td class="align-right">${money(i.sellingPrice || 0)}</td>
      <td><span class="badge ${statusClass}">${t(i.status || 'stock')}</span></td>
      <td class="actions"><button class="btn btn-secondary btn-sm" data-inv-edit="${esc(i.id)}">${t('Edit')}</button> <button class="btn btn-ghost btn-sm" data-inv-delete="${esc(i.id)}">${icon('trash-2')}</button></td>
    </tr>`;
  }).join('');
  return `<table class="inventory-table">${header}${rows}</table>`;
}

export default function inventory() {
  const searchQuery = state.invSearch || '';
  const filterCategory = state.invFilterCategory || 'all';
  const filterStatus = state.invFilterStatus || 'all';
  const filterMetal = state.invFilterMetal || 'all';
  const filterPurity = state.invFilterPurity || 'all';
  const sortBy = state.invSortBy || 'netWeight';
  const sortDir = state.invSortDir || 'asc';
  const formOpen = state.invFormOpen === true;
  let list = state.items.slice();
  if (searchQuery) { const q = searchQuery.toLowerCase(); list = list.filter(i => [i.code, i.sku, i.name, i.metalType, i.category].join(' ').toLowerCase().includes(q)); }
  if (filterCategory !== 'all') list = list.filter(i => i.category === filterCategory);
  if (filterStatus !== 'all') list = list.filter(i => i.status === filterStatus);
  if (filterMetal !== 'all') list = list.filter(i => (i.metalType || i.metal) === filterMetal);
  if (filterPurity !== 'all') list = list.filter(i => String(i.purity) === filterPurity);
  list.sort((a, b) => { let av = a[sortBy], bv = b[sortBy]; if (typeof av === 'string') { av = av.toLowerCase(); bv = (bv || '').toLowerCase(); } if (sortDir === 'asc') return av > bv ? 1 : -1; return av < bv ? 1 : -1; });
  const metals = [...new Set(state.items.map(i => i.metalType || i.metal).filter(Boolean))];
  const purities = [...new Set(state.items.map(i => String(i.purity)).filter(Boolean))].sort();
  const totalValue = list.reduce((s, i) => s + num(i.sellingPrice || 0), 0);
  const inStock = list.filter(i => i.status === 'stock').length;
  const sold = list.filter(i => i.status === 'sold').length;
  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.inventory[0]}</h1><p class="page-subtitle">${PAGE_TITLES.inventory[1]}</p></div><div class="page-header-actions"><button class="btn btn-champagne" data-inv-add>${icon('plus')} ${t('New Item')}</button></div></div></div>

<div class="metric-grid">
  ${card(t('Total Items'), list.length, t('In catalogue'), 'sparkle')}
  ${card(t('Stock Value'), money(totalValue), t('At selling price'), 'gem')}
  ${card(t('Available'), inStock, t('Ready to sell'), 'check')}
  ${card(t('Sold'), sold, t('No longer in stock'), 'cart')}
</div>

<div class="card">
  <div class="card-body">
    <div class="inv-toolbar" style="display:flex;gap:var(--space-3);flex-wrap:wrap;align-items:center">
      <input type="search" id="invSearch" class="field-input" placeholder="${t('Search items...')}" value="${esc(searchQuery)}" style="flex:1;min-width:260px">
      ${select('invFilterCategory', '', ['all', ...JEWELRY_CATEGORIES.map(c => ({ value: c.id, label: t(c.label) }))], filterCategory)}
      ${select('invFilterStatus', '', [{ value: 'all', label: t('All') }, ...STATUS_OPTIONS.map(v => ({ value: v, label: t(v) }))], filterStatus)}
      <button class="btn btn-ghost btn-sm" data-inv-reset>${t('Reset filters')}</button>
    </div>
    <div style="margin-top:var(--space-4);overflow-x:auto">${renderInventoryList(list)}</div>
    <div class="card section inv-form-card${formOpen ? '' : ' collapsed'}" data-inv-form-wrapper style="margin-top:var(--space-4);border-top:2px solid var(--border-default)">
      <div class="card-header" style="cursor:pointer;display:flex;justify-content:space-between;align-items:center" data-inv-form-toggle>
        <h2 class="card-title">${formOpen ? t('Hide Item Form') : t('Add Jewellery Item')}</h2>
        ${icon(formOpen ? 'chevronUp' : 'chevronDown')}
      </div>
      <div class="card-body" data-inv-form-body${formOpen ? '' : ' style="display:none"'}>
        <form id="itemForm" class="form inv-item-form" data-edit-id="">
          <input type="hidden" name="id" id="itemId"><input type="hidden" name="category" id="itemCategory" value="gold">
          <div class="tabs" id="itemTypeTabs" style="margin-bottom:var(--space-4)"><button type="button" class="tab active" data-cat="gold">${t('Gold')}</button><button type="button" class="tab" data-cat="silver">${t('Silver')}</button><button type="button" class="tab" data-cat="diamond">${t('Diamond')}</button><button type="button" class="tab" data-cat="gemstone">${t('Gemstone')}</button></div>

          <h3 class="form-section">${t('Basic Details')}</h3>
          <div class="form-grid">
            ${input('code', 'Item Code', 'text', '', '')}${input('sku', 'SKU', 'text', '', 'readonly')}
            ${input('name', 'Item Name', 'text', '', 'required')}${select('metalType', 'Metal Type', METAL_TYPES_BY_CATEGORY.gold.map(v => ({ value: v, label: lt(v) })), 'Gold')}
          </div>

          <h3 class="form-section">${t('Metal & Weight')}</h3>
          <div class="form-grid">
            ${select('purity', 'Purity', PURITY_OPTIONS, '22K')}${input('grossWeight', 'Gross (g)', 'number', '', 'min="0" step="0.001" required')}${input('stoneWeight', 'Stone (g)', 'number', '0', 'min="0" step="0.001"')}${input('netWeight', 'Net (g)', 'number', '', 'min="0" step="0.001" readonly')}
          </div>

          <h3 class="form-section">${t('Pricing')}</h3>
          <div class="form-grid">
            ${input('makingCharge', 'Making (NPR)', 'number', '0', 'min="0" step="0.01"')}${input('wastagePercent', 'Wastage %', 'number', '0', 'min="0" step="0.1"')}${input('wastageWeight', 'Wastage (g)', 'number', '0', 'min="0" step="0.001" readonly')}${input('costPrice', 'Cost (NPR)', 'number', '', 'min="0" step="0.01" readonly')}
            ${input('sellingPrice', 'Selling (NPR)', 'number', '', 'min="0" step="0.01"')}${input('marginPercent', 'Margin %', 'number', '', 'readonly')}${input('barcode', 'Barcode', 'text', '', 'readonly')}${input('qrCode', 'QR Data', 'text', '', 'readonly')}
          </div>

          <h3 class="form-section">${t('Tracking')}</h3>
          <div class="form-grid">
            ${select('status', 'Status', STATUS_OPTIONS.map(v => ({ value: v, label: t(v) })), 'stock')}${select('location', 'Location', LOCATIONS.map(v => ({ value: v, label: t(v) })), 'Showcase')}${input('tags', 'Tags (comma)', 'text', '', '')}
          </div>

          <div id="stoneDetailsSection" style="display:none;margin-top:var(--space-4)">
            <h3 class="form-section">${t('Stone Details')}</h3>
            <div id="stoneDetailsRows"></div>
            <button type="button" class="btn btn-secondary btn-sm" data-add-stone>${icon('plus')} ${t('Add Stone Row')}</button>
          </div>

          <div style="margin-top:var(--space-4)">
            <h3 class="form-section">${t('Images')}</h3>
            <input type="file" id="itemImages" accept="image/*" multiple style="display:none"><button type="button" class="btn btn-secondary btn-sm" data-add-images>Upload Images</button><div id="imagePreview" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"></div>
          </div>

          <div class="field-full" style="display:flex;gap:8px;margin-top:var(--space-6)"><button class="btn btn-champagne" type="submit" style="flex:1"><span id="submitBtnText">${t('Add to Inventory')}</span></button><button type="button" class="btn btn-secondary" data-inv-cancel style="display:none">${t('Cancel Edit')}</button></div>
        </form>
      </div>
    </div>
  </div>
</div>
`;
}
