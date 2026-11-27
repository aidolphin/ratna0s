import { state, money, num, rnd, t, icon, input, select, textarea, rows, card, esc, fmtDate, PAGE_TITLES } from '../src.js';

function branchActiveBadge(branch){
  return `<span class="badge ${branch.active !== false ? 'badge-completed' : 'badge-warn'}">${esc(branch.active !== false ? t('Active') : t('Inactive'))}</span>`;
}

function branchHqBadge(branch){
  return branch.is_headquarters ? '<span class="badge badge-completed">' + t('HQ') + '</span>' : '';
}

function branchesList(){
  const branches = state.branches || [];
  const branchRows = branches.map(b => {
    return '<tr><td class="mono">' + esc((b.id||'').slice(-8)) + '</td><td><strong>' + esc(b.name) + '</strong>' + branchHqBadge(b) + '</td><td class="mono">' + esc(b.code) + '</td><td>' + esc(b.address || '-') + '</td><td>' + esc(b.phone || '-') + '</td><td>' + branchActiveBadge(b) + '</td><td><button class="btn btn-sm btn-outline" data-branch-edit="' + b.id + '">' + t('Edit') + '</button>' + (b.active !== false ? ' <button class="btn btn-sm btn-outline" data-branch-toggle="' + b.id + '">' + t('Deactivate') + '</button>' : ' <button class="btn btn-sm btn-outline" data-branch-toggle="' + b.id + '">' + t('Activate') + '</button>') + (b.is_headquarters !== true ? ' <button class="btn btn-sm btn-outline btn-danger" data-branch-del="' + b.id + '">' + t('Delete') + '</button>' : '') + '</td></tr>';
  }).join('');
  const emptyRow = '<tr><td colspan="8" class="align-center">' + t('No branches registered') + '</td></tr>';
  const activeBranches = branches.filter(b => b.active !== false).length;

  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.branches[0]}</h1><p class="page-subtitle">${PAGE_TITLES.branches[1]}</p></div><div class="page-header-actions">
  <button class="btn btn-champagne" data-branch-new>${t('New Branch')}</button>
</div></div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('Branches')}</h2></div><div class="card-body" style="padding:0">${rows([t('ID'), t('Name'), t('Code'), t('Address'), t('Phone'), t('Status'), t('Actions')], branchRows || emptyRow)}</div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('Overview')}</h2></div><div class="card-body"><div class="metric-grid">${card(t('Total Branches'), branches.length)}${card(t('Active'), activeBranches)}${card(t('Inactive'), branches.length - activeBranches)}</div></div></div>`;
}

function branchesNew(){
  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.branches[0]} - ${t('New Branch')}</h1><p class="page-subtitle">${PAGE_TITLES.branches[1]}</p></div><div class="page-header-actions">
  <button class="btn btn-outline" data-branch-back>${t('Back')}</button>
</div></div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('New Branch')}</h2></div><div class="card-body"><form id="branchForm" class="form">
${input('name', t('Branch Name'), 'text', '', 'placeholder="e.g. Durbarmarg Branch"')}
${input('code', t('Branch Code'), 'text', '', 'placeholder="e.g. DBM"')}
${input('address', t('Address'), 'text', '', 'placeholder="Street address"')}
${input('phone', t('Phone'), 'tel')}
<div class="field"><label class="field-label">${t('Headquarters')}</label><input type="checkbox" id="isHeadquarters" style="margin-left:8px"><span class="small muted" style="margin-left:4px">${t('Mark as headquarters (one per shop)')}</span></div>
<div class="field-full"><button class="btn btn-champagne" type="submit">${t('Create Branch')}</button></div>
</form></div></div>`;
}

function branchesEdit(editId){
  const branches = state.branches || [];
  const b = branches.find(x => x.id === editId);
  if (!b) return branchesList();
  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.branches[0]} - ${t('Edit Branch')}</h1><p class="page-subtitle">${PAGE_TITLES.branches[1]}</p></div><div class="page-header-actions">
  <button class="btn btn-outline" data-branch-back>${t('Back')}</button>
</div></div></div>
<div class="card"><div class="card-header"><h2 class="card-title">${t('Edit Branch')}</h2></div><div class="card-body"><form id="branchForm" class="form" data-edit-id="${editId}">
${input('name', t('Branch Name'), 'text', b.name || '')}
${input('code', t('Branch Code'), 'text', b.code || '')}
${input('address', t('Address'), 'text', b.address || '')}
${input('phone', t('Phone'), 'tel', b.phone || '')}
<div class="field"><label class="field-label">${t('Headquarters')}</label><input type="checkbox" id="isHeadquarters" ${b.is_headquarters ? 'checked' : ''} style="margin-left:8px"><span class="small muted" style="margin-left:4px">${t('Mark as headquarters')}</span></div>
<div class="field"><label class="field-label">${t('Active')}</label><input type="checkbox" id="isActive" ${b.active !== false ? 'checked' : ''} style="margin-left:8px"></div>
<div class="field-full"><button class="btn btn-champagne" type="submit">${t('Save Changes')}</button></div>
</form></div></div>`;
}

export default function branches(){
  const view = state.branchView || 'list';
  const editId = state.branchEditId;
  if (view === 'new') return branchesNew();
  if (view === 'edit' && editId) return branchesEdit(editId);
  return branchesList();
}
