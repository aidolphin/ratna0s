import './style.css';
import { api } from './src/api.js';
import { createLoginPage } from './pages/login.js';
import {
  t, tAll, LOCALES, COUNTRIES, LANGUAGE_OPTIONS, COUNTRY_OPTIONS,
  setLanguage, getLanguage, setCountry, getCountry, countryProfile, applyCountryPreset,
  formatMoney, formatNumber, formatDate, formatDateTime, formatDateLong, formatWeight, localizeDom, toDevanagariDigits,
  setNumeralStyle, getNumeralStyle
} from './i18n.js';
import {
  JEWELLERY_CATALOGUE, REGIONAL_COLLECTIONS, METALS, GOLD_PURITIES as KC_GOLD_PURITIES, SILVER_PURITIES as KC_SILVER_PURITIES,
  MEASUREMENT_TYPES, UNITS as KC_UNITS, UNIT_BY_ID, RING_SIZE_SYSTEMS, REGIONS, REGIONAL_TERMS, TOOLS,
  GEMSTONES, PROCESSES, CURRENCIES, INTERNATIONAL_STANDARDS, RING_SIZE_TABLE, CONFIRMATION_ITEMS, ringSizeNearest, ringSizeToCircumference,
  convert as convertUnits, convertRounded, karatToFineness, finenessToKarat, searchKnowledge
} from './knowledge.js';
import {
  ensureAccounting, postSale, postExpense, postMetalTxn, postSupplierPayment,
  trialBalance, accountLedger, backfill, accountingSummary, formatMinor, fromMinor,
  reverseJournal, ACCOUNTS, addAccount, updateAccount, archiveAccount, accountsForEntry,
  postVoucher, voucherRegister, postOpeningBalances, addFiscalYear, closeFiscalYear,
  reopenFiscalYear, cashBook, fiscalYearById, isDateInClosedYear, makeLine, toMinor
} from './accounting.js';
import {
  ensureTax, addTaxRule, endTaxRule, verifyTaxRule, ruleFor, vatRateFor, tdsCategories,
  postVatPurchase, vatRegisters, vatLiability, addVatPeriod, vatPeriodSummary,
  prepareVatReturn, payVatPeriod, postTdsEntry, depositTds, tdsOutstanding, taxSummary,
  taxRegisterRows
} from './tax.js';
import {
  calcItemCost, calcCartTotals as trustedCalcCartTotals, calcInvoiceTotal, calcExchangeValue,
  calcJobFinancials, validateSaleFinancials, toMinorUnits, fromMinorUnits,
  formatMinorUnits, roundWeight3, roundCurrency2, roundPercent4,
  validatePurity, validateTaxRate, validateMetalRate, validateWeight,
  validateMakingCharge, validateWastagePercent, CURRENCY_MINOR, WEIGHT_MILLI
} from './financial.js';
import {
  JEWELRY_CATEGORIES, ITEM_CATEGORIES, PURITY_OPTIONS, METAL_TYPES, STONE_TYPES, STATUS_OPTIONS, LOCATIONS,
  MOVEMENT_TYPES, MOVEMENT_REASONS, PAYMENT_METHODS,
  METAL_TXN_TYPES, GOLD_PURITIES, SILVER_PURITIES, PLATINUM_PURITIES, METAL_UNITS,
  JOB_STATUSES, JOB_STAGES, LABOUR_METHODS, KARIGAR_SPECIALTIES, QC_RESULTS, PRIORITY_OPTIONS,
  JEWELRY_ICONS, NAV_ICONS, ICON_PATHS, EXPENSE_CATEGORIES, EXPENSE_STATUSES, _PAGE_TITLES,
  METAL_TYPES_BY_CATEGORY, INCOME_CATEGORIES, TAX_TYPES,
  PURITY_STANDARDS, GEMSTONE_TYPES, GEMSTONE_CUTS, GEMSTONE_CLARITY, GEMSTONE_COLORS, NEPALI_UNITS
} from './constants.js';

// Expose the translator so the classic reliability.js layer can localize its messages
if(typeof window!=='undefined'){
  window.RatnaOS=window.RatnaOS||{};
  window.RatnaOS.t=t;
  window.RatnaOS.i18n={t,setLanguage,getLanguage,setCountry,getCountry,countryProfile,formatDate,formatDateTime,formatMoney,formatWeight,LOCALES,COUNTRIES};
  window.RatnaOS.api=api;
  window.RatnaOS.login=({username,password,shopId})=>api.login({username,password,shopId});
  window.RatnaOS.logout=()=>api.logout();
  window.RatnaOS.isApiOnline=()=>api.online;
  window.RatnaOS.sync={
    getStatus:()=>api.getSyncStatus(),
    resolveConflict:(opId,resolution)=>api.resolveConflict(opId,resolution),
    flush:()=>api.online?api._flushPending():Promise.resolve(),
  };
  // Wait for reliability.js to initialize (runs on DOMContentLoaded)
  window.RatnaOS.ready = new Promise(resolve => {
    if(window.RatnaOS.atomicOperation) return resolve();
    const check = setInterval(() => {
      if(window.RatnaOS.atomicOperation) {
        clearInterval(check);
        resolve();
      }
    }, 50);
    // Fallback timeout
    setTimeout(() => { clearInterval(check); resolve(); }, 5000);
  });
}

// Pre-load all page modules at module level to avoid circular dependency issues
const pageModules = {};
const PAGE_MODULE_NAMES = ['dashboard','inventory','exchange','pos','karigar','production','repair','cashDrawer','metals','reports','accounting','tax','knowledge','suppliers','expenses','settings','shops','onboard','subscription','superadmin','branches','stockCount','stockAdjustment','help'];
const preloadPageModules = (async () => {
  await Promise.all(PAGE_MODULE_NAMES.map(async (name) => {
    try {
      const m = await import(`./pages/${name}.js`);
      pageModules[name] = m.default;
    } catch (e) {
      console.error(`Failed to preload page module: ${name}`, e);
    }
  }));
})();

const initial=()=>({rates:{gold:15000,silver:180},items:[],sales:[],exchanges:[],jobs:[],repairs:[],cashDrawers:[],audit:[],branches:[],stockCounts:[],stockAdjustments:[],materials:{metals:[],gemstones:[],consumables:[]},boms:[],metalIssues:[],stockMovements:[],customers:[],karigars:[],suppliers:[],expenses:[],fiscalYears:[],metalManagement:{openingBalances:{},transactions:[],postedPeriods:[]},quotes:[],repairView:'list',repairEditId:null,settings:{shop:'RatnaOS Jewellery',currency:'NPR',taxRate:13,taxLabel:'VAT',invoicePrefix:'INV',country:'NP',language:'en',taxInclusive:true,weightUnit:'tola',calendar:'bs',vatNumber:'',rateSync:{enabled:false,url:'',goldPath:'gold',silverPath:'silver',unit:'tola',lastSync:null,lastAttempt:null,lastStatus:'',lastMessage:''}},sync:{pending:0,synced:0,failed:0,conflict:0,ops:[],lastSync:null}});
let state = initial();
state.kcOverrides=state.kcOverrides||{};
state.settings=state.settings||{};
state.settings.confirmations=state.settings.confirmations||{};
state={...initial(),...state};
state.rates={...initial().rates,...(state.rates||{})};
state.settings={...initial().settings,...(state.settings||{})};
state.materials={metals:[],gemstones:[],consumables:[],...(state.materials||{})};
state.metalManagement={openingBalances:{},transactions:[],postedPeriods:[],...(state.metalManagement||{})};
['items','sales','exchanges','jobs','repairs','audit','boms','metalIssues','stockMovements','customers','karigars','suppliers','expenses','fiscalYears','quotes','branches','stockCounts','stockAdjustments'].forEach(k=>{if(!Array.isArray(state[k])) state[k]=[];});
ensureAccounting(state);

// Prototype pollution guard: strip dangerous keys from user-controlled objects
const DANGEROUS_KEYS=new Set(['__proto__','constructor','prototype']);
function sanitizeObject(obj){
  if(obj===null||obj===undefined) return obj;
  if(Array.isArray(obj)) return obj.map(sanitizeObject);
  if(typeof obj!=='object') return obj;
  const clean={};
  for(const [k,v] of Object.entries(obj)){
    if(DANGEROUS_KEYS.has(k)) continue;
    clean[k]=sanitizeObject(v);
  }
  return clean;
}

// --- API-backed state loading (replaces localStorage boot) ---
let _loadPromise = null;
function normalizeItem(it){
  if(!it) return it;
  return {...it, code: it.code || it.sku, costPrice: it.costPriceCents != null ? fromMinorUnits(Number(it.costPriceCents)) : it.costPrice, sellingPrice: it.sellingPriceCents != null ? fromMinorUnits(Number(it.sellingPriceCents)) : it.sellingPrice};
}
async function loadCollection(name, fetcher, setter){
  if(api.loading.has('/'+name)) return;
  try {
    const res = await fetcher();
    const arr = res && res[name] || res && res.items || res && res.sales || res && res.jobs || res && res.karigars || res && res.materials || res && res.expenses || res && res.transactions || res && res.accounts || res && res.karigars || [];
    setter(Array.isArray(arr) ? arr : []);
  } catch (err) {
    notify(t('Failed to load '+name)+': '+(err&&err.message?err.message:String(err)), 'error');
  }
}

async function loadFromApi(){
  if(!api.online||!api._token) return;
  if(_loadPromise) return _loadPromise;
  _loadPromise = (async () => {
    await loadCollection('items', ()=>api.getItems(), (v)=>{state.items=(v||[]).map(normalizeItem);});
    await loadCollection('sales', ()=>api.getSales(), (v)=>{state.sales=v;});
    await loadCollection('exchanges', ()=>api.getExchanges(), (v)=>{state.exchanges=v;});
    await loadCollection('jobs', ()=>api.getJobs(), (v)=>{state.jobs=v;});
    await loadCollection('repairs', ()=>api.getRepairs(), (v)=>{state.repairs=v;});
    await loadCollection('cashDrawers', ()=>api.getCashDrawers(), (v)=>{state.cashDrawers=v;});
    await loadCollection('branches', ()=>api.getBranches(), (v)=>{state.branches=v;});
    await loadCollection('stockCounts', ()=>api.getStockCounts(), (v)=>{state.stockCounts=v;});
    await loadCollection('stockAdjustments', ()=>api.getStockAdjustments(), (v)=>{state.stockAdjustments=v;});
    await loadCollection('karigars', ()=>api.getKarigars(), (v)=>{state.karigars=v;});
    await loadCollection('materials', ()=>api.getMaterials(), (v)=>{
      state.materials={metals:[],gemstones:[],consumables:[]};
      (v||[]).forEach(m=>{if(m.type==='metal')state.materials.metals.push(m);else if(m.type==='gemstone')state.materials.gemstones.push(m);else state.materials.consumables.push(m);});
    });
    await loadCollection('expenses', ()=>api.getExpenses(), (v)=>{state.expenses=v;});
    await loadCollection('metal-transactions', ()=>api.getMetalTransactions(), (v)=>{state.metalManagement.transactions=v||[];});
    await loadCollection('accounts', ()=>api.getAccounts(), (v)=>{/* accounting accounts loaded */});
    // Load users for user management (requires shopId from auth)
    if (api.shopId) {
      await loadCollection('users', ()=>api.getUsers(api.shopId), (v)=>{state.users=(v||[]).map(u=>({...u, id:u.id, username:u.username, name:u.name, email:u.email||'', role:u.role, active:u.active!==false, lastLogin:u.last_login||null}));});
    }
    // Shop settings from PostgreSQL
    try {
      const s = await api.getSettings();
      if (s && s.shop) {
        const prof = s.settings && s.settings.shop_profile || {};
        state.settings = {
          ...state.settings,
          shop: s.shop.name || state.settings.shop,
          currency: s.shop.currency || state.settings.currency,
          taxRate: s.shop.taxRate != null ? num(s.shop.taxRate) : state.settings.taxRate,
          taxLabel: s.shop.taxLabel || state.settings.taxLabel,
          weightUnit: s.shop.weightUnit || state.settings.weightUnit,
          calendar: s.shop.calendar || state.settings.calendar,
          vatNumber: s.shop.vatNumber || state.settings.vatNumber,
          language: prof.language || state.settings.language,
          dial: prof.dial || state.settings.dial,
          invoicePrefix: prof.invoicePrefix || state.settings.invoicePrefix,
        };
      }
    } catch (_) {}
    // Subscription data
    if (api.shopId) {
      try {
        const plans = await api.getSubscriptionPlans();
        state.subscriptionPlans = plans && plans.plans ? plans.plans : (plans || []);
      } catch (_) {}
      try {
        const sub = await api.getMySubscription();
        state.mySubscription = sub && sub.subscription ? sub.subscription : sub;
        if (sub && sub.plan) state.subscriptionPlan = sub.plan;
      } catch (_) {}
      try {
        const pay = await api.getPaymentHistory();
        state.paymentHistory = pay && pay.payments ? pay.payments : (pay || []);
      } catch (_) {}
      try {
        const usage = await api.getUsageStats();
        state.usageStats = usage && usage.usage ? usage.usage : usage;
      } catch (_) {}
    }
    render();
  })();
  return _loadPromise;
}

loadFromApi();

// Re-load business records from PostgreSQL after login, and clear stale local
// state on logout so a new session never shows the previous user's data.
api.onStateChange((ev) => {
  if (ev.type === 'authenticated') { loadFromApi(); }
  if (ev.type === 'unauthenticated') {
    Object.assign(state, initial());
    render();
  }
  if (ev.type === 'sync-status') {
    state.sync = ev.sync;
    render();
  }
  if (ev.type === 'offline-queued') {
    state.sync.ops.unshift(ev.op);
    state.sync.pending = state.sync.ops.filter(o=>o.status==='pending').length;
    render();
  }
});

// Recover queued sync data after browser restart (IndexedDB persists).
async function recoverSync() {
  try {
    const status = await api.getSyncStatus();
    state.sync = status;
    render();
  } catch (_) {}
}


const money=n=>formatMoney(n,state.settings);
const translateDigits=v=>/[0-9]/.test(String(v))&&!/[<>]/.test(String(v))?toDevanagariDigits(v):v;
const fmtDate=v=>formatDate(v,state.settings);
const fmtDateTime=v=>formatDateTime(v,state.settings);
const fmtLongDate=v=>formatDateLong(v,state.settings);
const fmtWeight=g=>formatWeight(g,state.settings);
const fmtNum=v=>formatNumber(v);
const num=x=>Number(x||0);
const rnd=n=>Math.round((n+Number.EPSILON)*100)/100;
const id=()=>crypto.randomUUID();
const lt=v=>v?t(String(v)):'';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const save=(event,detail)=>{state.audit.unshift({id:id(),date:new Date().toISOString(),event:t(event),detail});notify(t('Recorded locally')+': '+(detail||event),'info');render()};

// Export state and utilities for page modules
export { state, money, t, translateDigits, fmtDate, fmtDateTime, fmtLongDate, fmtWeight, fmtNum, num, rnd, id, lt, esc, save, api, PAGE_TITLES, NAV_ICONS, JOB_STAGES, JOB_STATUSES, LABOUR_METHODS, KARIGAR_SPECIALTIES, QC_RESULTS, PRIORITY_OPTIONS, JEWELRY_CATEGORIES, METAL_TYPES, METAL_TYPES_BY_CATEGORY, PURITY_OPTIONS, STONE_TYPES, STATUS_OPTIONS, LOCATIONS, MOVEMENT_TYPES, MOVEMENT_REASONS, PAYMENT_METHODS, METAL_TXN_TYPES, GOLD_PURITIES, SILVER_PURITIES, PLATINUM_PURITIES, METAL_UNITS, EXPENSE_CATEGORIES, EXPENSE_STATUSES, ICON_PATHS, JEWELRY_ICONS, PURITY_STANDARDS, GEMSTONE_TYPES, GEMSTONE_CUTS, GEMSTONE_CLARITY, GEMSTONE_COLORS, NEPALI_UNITS };
const notify=(msg,type='success')=>window.RatnaOS?.showNotification?.(msg,type);
function persistState(){
  notify(t('Data is saved automatically to PostgreSQL via the backend API.'),'info');
  return true;
}
const stock=()=>state.items.filter(i=>i.status==='stock');
const fine=i=>calcItem.fineWeight(i);
const rateFor=i=>calcItem.metalRate(i);
const price=i=>i.sellingPrice||calcItem.totalCost(i);
const totals=()=>({sales:state.sales.reduce((s,x)=>s+x.total,0),gold:stock().filter(i=>(i.metalType||i.metal)==='Gold').reduce((s,i)=>s+calcItem.fineWeight(i),0),silver:stock().filter(i=>(i.metalType||i.metal)==='Silver').reduce((s,i)=>s+num(i.netWeight||i.weight),0),value:stock().reduce((s,i)=>s+price(i),0),items:stock().length});
const data=form=>Object.fromEntries(new FormData(form).entries());
const validatePositive=n=>Number.isFinite(n)&&n>0;
function download(name,content,type){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}

const UNITS={gram:1,milligram:0.001,tola:11.664,aana:0.729,lal:0.11664,ratti:0.1215,carat:0.2};
const toGram=(v,unit)=>num(v)*num(UNITS[unit]||1);
const fromGram=(v,unit)=>num(v)/num(UNITS[unit]||1);
const convert=(v,from,to)=>fromGram(toGram(v,from),to);

// Calculations (integer minor units; see src/financial.js)
const calcItem = {
  fineWeight: (i) => {
    const r = calcItemCost({
      netWeight: i.netWeight ?? i.weight,
      purity: i.purity,
      metalRate: 0,
      wastagePercent: 0,
      makingCharge: 0
    });
    return r.ok ? r.result.fineWeight : rnd(num(i.netWeight ?? i.weight) * num(i.purity) / 24);
  },
  metalRate: (i) => (i.metalType || i.metal) === 'Silver' ? num(state.rates.silver) : num(state.rates.gold),
  metalCost: (i) => {
    const r = calcItemCost({
      netWeight: i.netWeight ?? i.weight,
      purity: i.purity,
      metalRate: calcItem.metalRate(i),
      wastagePercent: 0,
      makingCharge: 0
    });
    return r.ok ? fromMinorUnits(r.result.metalValueMinor) : rnd(calcItem.fineWeight(i) * calcItem.metalRate(i));
  },
  wastageCost: (i) => {
    const r = calcItemCost({
      netWeight: i.netWeight ?? i.weight,
      purity: i.purity,
      metalRate: calcItem.metalRate(i),
      wastagePercent: i.wastagePercent || 0,
      makingCharge: 0
    });
    return r.ok ? fromMinorUnits(r.result.wastageCostMinor) : rnd(calcItem.metalCost(i) * num(i.wastagePercent) / 100);
  },
  makingCost: (i) => num(i.makingCharge ?? i.making),
  stoneCost: (i) => {
    const r = calcItemCost({
      netWeight: i.netWeight ?? i.weight,
      purity: i.purity,
      metalRate: calcItem.metalRate(i),
      wastagePercent: i.wastagePercent || 0,
      makingCharge: i.makingCharge ?? i.making,
      stoneDetails: i.stoneDetails || []
    });
    return r.ok ? fromMinorUnits(r.result.stoneCostMinor) : (() => { let c = 0; (i.stoneDetails || []).forEach(st => { c += num(st.weight) * num(st.rate) + num(st.setting); }); return rnd(c || num(i.stones)); })();
  },
  totalCost: (i) => {
    const r = calcItemCost({
      netWeight: i.netWeight ?? i.weight,
      purity: i.purity,
      metalRate: calcItem.metalRate(i),
      wastagePercent: i.wastagePercent || 0,
      makingCharge: i.makingCharge ?? i.making,
      stoneDetails: i.stoneDetails || []
    });
    return r.ok ? fromMinorUnits(r.result.totalCostMinor) : rnd(calcItem.metalCost(i) + calcItem.wastageCost(i) + calcItem.makingCost(i) + calcItem.stoneCost(i));
  },
  margin: (i) => i.sellingPrice > 0 ? rnd((i.sellingPrice - calcItem.totalCost(i)) / i.sellingPrice * 100) : 0,
  marginAmount: (i) => rnd(num(i.sellingPrice) - calcItem.totalCost(i))
};
function calcTax(amount){
  const rate = num(state.settings.taxRate);
  const inclusive = state.settings.taxInclusive !== false;
  const r = trustedCalcCartTotals([{ basePrice: amount, qty: 1, discount: 0 }], rate, inclusive);
  return r.ok ? r.result.taxNpr : (state.settings.taxInclusive ? rnd(amount - (amount / (1 + num(state.settings.taxRate) / 100))) : rnd(amount * num(state.settings.taxRate) / 100));
}
// Daily metal rate sync
const RATE_SYNC_DEFAULT={enabled:false,url:'',goldPath:'gold',silverPath:'silver',unit:'tola',lastSync:null,lastAttempt:null,lastStatus:'',lastMessage:''};
function rateSyncSettings(){return {...RATE_SYNC_DEFAULT,...(state.settings.rateSync||{})};}
function pickPath(obj,path){
  return String(path||'').split('.').filter(Boolean).reduce((o,k)=> (o==null?o:o[k]), obj);
}
function toPerGram(value,unit){
  const v=num(value);
  if(!(v>0)) return 0;
  if(unit==='tola') return v/11.6638;
  if(unit==='10gram') return v/10;
  return v;
}
async function syncDailyRates({auto=false}={}){
  const cfg=rateSyncSettings();
  const notify=(m,t)=>window.RatnaOS?.showNotification?.(m,t);
  if(!cfg.url){
    state.settings.rateSync={...cfg,lastStatus:'error',lastMessage:'Rate source URL not configured'};
    persistState();
    if(!auto) notify(t('Rate source URL not configured'),'warning');
    render(); return {ok:false,error:'no-url'};
  }
  try{
    const ctrl=new AbortController();
    const timer=setTimeout(()=>ctrl.abort(),12000);
    let data;
    try {
      // Try backend proxy first (avoids CORS)
      const res = await fetch('/api/rates/sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: cfg.url }), signal: ctrl.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error('HTTP '+res.status);
      const json = await res.json();
      data = json.data;
    } catch (proxyErr) {
      // Fallback to direct fetch
      const res=await fetch(cfg.url,{signal:ctrl.signal,headers:{Accept:'application/json'}});
      clearTimeout(timer);
      if(!res.ok) throw new Error('HTTP '+res.status);
      data=await res.json();
    }
    const gold=toPerGram(pickPath(data,cfg.goldPath),cfg.unit);
    const silver=toPerGram(pickPath(data,cfg.silverPath),cfg.unit);
    if(!(gold>0)||!(silver>0)) throw new Error('Missing gold/silver values at configured paths');
    if(gold>1000000||silver>100000||silver>=gold) throw new Error('Rate values rejected: out of range');
    state.rates={gold:rnd(gold),silver:rnd(silver),updatedAt:new Date().toISOString(),source:cfg.url};
    state.settings.rateSync={...cfg,lastSync:new Date().toISOString(),lastStatus:'ok',lastMessage:`Gold ${money(rnd(gold))}/g · Silver ${money(rnd(silver))}/g`};
    save('Metal rates synced',cfg.url);
    notify(t('Daily rates updated'),'success');
    return {ok:true};
  }catch(err){
    const msg=String(err&&err.message||err);
    state.settings.rateSync={...rateSyncSettings(),lastStatus:'error',lastMessage:msg};
    persistState();
    if(!auto){ notify(t('Rate sync failed')+': '+msg,'error'); render(); }
    return {ok:false,error:msg};
  }
}
function maybeAutoSyncRates(){
  const cfg=rateSyncSettings();
  if(!cfg.enabled||!cfg.url) return;
  const today=new Date().toISOString().slice(0,10);
  if(cfg.lastSync&&String(cfg.lastSync).slice(0,10)===today) return;
  if(cfg.lastAttempt&&String(cfg.lastAttempt).slice(0,10)===today) return;
  state.settings.rateSync={...cfg,lastAttempt:new Date().toISOString()};
  persistState();
  syncDailyRates({auto:true});
}

function calcGross(taxable,tax){return state.settings.taxInclusive?roundCurrency2(taxable):roundCurrency2(taxable+tax);}
function calcDiscount(amount,pct){return roundCurrency2(amount*pct/100);}
function calcCartItem(item,qty=1){
  const basePrice=num(item.sellingPrice)||calcItem.totalCost(item);
  const r = calcCartTotals([{ basePrice, qty: Number(qty)||1, discount: 0 }], num(state.settings.taxRate), state.settings.taxInclusive !== false);
  const itemTotal = r.ok ? r.result.totalNpr : roundCurrency2(basePrice*qty);
  const tax = r.ok ? r.result.taxNpr : 0;
  const taxable = r.ok ? r.result.taxableNpr : itemTotal;
  return {item,itemId:item.id,qty:Number(qty)||1,basePrice,subtotal:itemTotal,discount:0,taxable,tax,total:itemTotal};
}
function calcCartTotals(cart){
  const r = trustedCalcCartTotals(cart, num(state.settings.taxRate), state.settings.taxInclusive !== false);
  if (r.ok) {
    return {
      subtotal: r.result.subtotalNpr,
      discount: r.result.discountNpr,
      taxable: r.result.taxableNpr,
      tax: r.result.taxNpr,
      total: r.result.totalNpr
    };
  }
  // Fallback to legacy float calculation
  const subtotal=rnd(cart.reduce((s,x)=>s+x.subtotal,0));
  const discount=rnd(cart.reduce((s,x)=>s+x.discount,0));
  const taxable=rnd(subtotal-discount);
  const tax=rnd(cart.reduce((s,x)=>s+x.tax,0));
  const total=calcGross(taxable,tax);
  return {subtotal,discount,taxable,tax,total};
}

// Metal ledger helpers
function getMetalKey(metal,purity){return `${metal}_${purity}`;}
function getOpeningBalance(metal,purity){return num(state.metalManagement?.openingBalances?.[getMetalKey(metal,purity)]);}
function setOpeningBalance(metal,purity,weight){if(!state.metalManagement.openingBalances) state.metalManagement.openingBalances={}; state.metalManagement.openingBalances[getMetalKey(metal,purity)]=num(weight);}
function calcMetalBalance(metal,purity,asOfDate=null){
  let balance=getOpeningBalance(metal,purity);
  let txns=(state.metalManagement?.transactions||[]).filter(t=>t.metal===metal&&t.purity===purity&&t.posted!==false);
  if(asOfDate) txns=txns.filter(t=>new Date(t.date)<=new Date(asOfDate));
  txns.forEach(t=>{if(['OPENING_BALANCE','PURCHASE','RETURN','RECEIPT'].includes(t.type)) balance+=num(t.weight); if(['ISSUE','WASTAGE'].includes(t.type)) balance-=num(t.weight); if(t.type==='ADJUSTMENT') balance+=num(t.adjustment||0);});
  return rnd(balance);
}
function getAllMetalBalances(){
  const purities={Gold:GOLD_PURITIES,Silver:SILVER_PURITIES}; const balances={};
  ['Gold','Silver'].forEach(m=>purities[m].forEach(p=>{const bal=calcMetalBalance(m,p); if(bal!==0||getOpeningBalance(m,p)!==0){balances[getMetalKey(m,p)]={metal:m,purity:p,balance:bal,opening:getOpeningBalance(m,p)};}}));
  return balances;
}

// Export core functions for page modules
export { stock, totals, calcItem, getAllMetalBalances, getKarigar, getKarigarJobs, isJobActiveStatus, ensureJobShape, getJobIssuedWeight, getJobReturnedWeight, getJobNetIssued, recalcJobFinancials, updateKarigarStats, syncJobKarigar, generateSKU, generateBarcode, generateQRData, recordMovement, generateInvoiceNumber, getCustomer, updateCustomerStats, fine, rateFor, price, UNITS, toGram, fromGram, convert, download, data, validatePositive, INCOME_CATEGORIES, TAX_TYPES, canEditTransaction, postPeriod, isPeriodPosted, generateMetalTxnNumber, calcCartTotals, calcMetalBalance, getMetalKey, getSupplier, getExpense, generateExpenseNumber, generateSupplierCode, updateSupplierStats };
function canEditTransaction(txn){if(!txn.posted) return true; const period=txn.date?.slice(0,7); return !state.metalManagement.postedPeriods.includes(period);}
function postPeriod(period){if(!state.metalManagement.postedPeriods.includes(period)){state.metalManagement.postedPeriods.push(period);state.metalManagement.postedPeriods.sort();}}
function isPeriodPosted(period){return state.metalManagement.postedPeriods.includes(period);}
function generateMetalTxnNumber(type){const prefix=(type||'TXN').slice(0,3).toUpperCase();const date=new Date();const seq=(state.metalManagement.transactions.filter(t=>t.type===type&&t.date&&t.date.startsWith(date.toISOString().slice(0,10))).length+1).toString().padStart(4,'0');return `${prefix}-${date.toISOString().slice(0,10).replace(/-/g,'')}-${seq}`;}
async function recordMetalTxn(data){
  const reference = data.reference || generateMetalTxnNumber(data.type||'TXN');
  const idempotencyKey = `metal_txn:${reference}:${data.type}:${data.metal}:${data.purity}:${data.date||new Date().toISOString().slice(0,10)}`;

  if (window.RatnaOS?.idempotencyHas?.(idempotencyKey)) {
    return { success: true, _idempotent: true, txn: null };
  }

  notify(t('Recording metal transaction...'),'info');
  const result = await window.RatnaOS.atomicOperation(idempotencyKey, async () => {
    const server = await api.createMetalTransaction({
      type: data.type, metal: data.metal, purity: data.purity,
      unit: data.unit || 'gram', weight: num(data.weight), rate: num(data.rate || 0),
      valueCents: toMinorUnits(num(data.value || 0)),
      adjustment: num(data.adjustment || 0), reference,
      notes: data.notes || '', karigar: data.karigar || '', jobCode: data.jobCode || '',
      customer: data.customer || '', date: data.date || new Date().toISOString().slice(0, 10),
      posted: data.posted !== false,
    });
    return server;
  });
  const serverTxn = (result && result.txn) || result || {};
  const txn = {
    id: serverTxn.id || id(), type: serverTxn.type || data.type, metal: serverTxn.metal || data.metal,
    purity: serverTxn.purity || data.purity, unit: serverTxn.unit || 'gram',
    weight: num(serverTxn.weight), rate: num(serverTxn.rate),
    value: serverTxn.valueCents != null ? fromMinorUnits(Number(serverTxn.valueCents)) : num(data.value || 0),
    adjustment: num(serverTxn.adjustment || 0), reference: serverTxn.reference || reference,
    notes: serverTxn.notes || '', karigar: serverTxn.karigar || '', jobCode: serverTxn.jobCode || '',
    customer: serverTxn.customer || '', date: serverTxn.date || new Date().toISOString().slice(0,10),
    posted: serverTxn.posted !== false, postedAt: serverTxn.postedAt || new Date().toISOString(),
    createdAt: serverTxn.createdAt || new Date().toISOString(), schemaVersion: 1
  };
  state.metalManagement.transactions.unshift(txn);
  if (txn.posted !== false) postMetalTxn(state, txn);
  notify(t('Metal transaction recorded') + ' ' + num(txn.weight).toFixed(3) + 'g', 'success');
  return { success: true, txn };
}
// Supplier helpers
function getSupplier(id){return state.suppliers.find(s=>s.id===id);}
function generateSupplierCode(){const date=new Date();const seq=(state.suppliers.filter(s=>(s.createdAt||'').startsWith(date.toISOString().slice(0,10))).length+1).toString().padStart(3,'0');return `SUP-${date.toISOString().slice(0,10).replace(/-/g,'')}-${seq}`;}
function updateSupplierStats(supplierId,amount){const s=getSupplier(supplierId); if(s){s.totalPurchases=(s.totalPurchases||0)+1; s.totalAmount=rnd((s.totalAmount||0)+amount); s.balance=rnd((s.balance||0)+amount); s.updatedAt=new Date().toISOString();}}
function recordSupplierPayment(supplierId,amount,method,reference,notes){const s=getSupplier(supplierId); if(s){s.balance=rnd((s.balance||0)-amount); s.updatedAt=new Date().toISOString(); const payment={id:'pay_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,6),date:new Date().toISOString().slice(0,10),amount:num(amount),method:method||'Cash',reference:reference||'',supplierId,supplierName:s.name}; postSupplierPayment(state,payment); save('Supplier payment',`${s.name} - ${money(amount)}`);}}

// Expense helpers
function getExpense(id){return state.expenses.find(e=>e.id===id);}
function generateExpenseNumber(){const date=new Date();const seq=(state.expenses.filter(e=>(e.date||e.createdAt||'').startsWith(date.toISOString().slice(0,10))).length+1).toString().padStart(4,'0');return `EXP-${date.toISOString().slice(0,10).replace(/-/g,'')}-${seq}`;}
function getExpenseTotals(startDate,endDate){let list=state.expenses; if(startDate) list=list.filter(e=>new Date(e.date)>=new Date(startDate)); if(endDate) list=list.filter(e=>new Date(e.date)<=new Date(endDate)); const byCat={}; let total=0; list.forEach(e=>{if(e.status!=='cancelled'){total+=num(e.amount); byCat[e.category]=(byCat[e.category]||0)+num(e.amount);}}); return {total,byCat,count:list.length};}


// Karigar/Job helpers
function getKarigar(id){return state.karigars.find(k=>k.id===id);}
function getJob(jobId){return state.jobs.find(j=>j.id===jobId);}
function getKarigarJobs(karigarId){return state.jobs.filter(j=>j.assignedKarigarId===karigarId);}
function generateJobNumber(){const date=new Date();const seq=(state.jobs.filter(j=>(j.date||j.createdAt||'').startsWith(date.toISOString().slice(0,10))).length+1).toString().padStart(4,'0');return `JOB-${date.toISOString().slice(0,10).replace(/-/g,'')}-${seq}`;}
function isJobActiveStatus(status){return status!=='Completed';}
function jobStatusBadge(status){const map={'Pending':'badge-pending','In Progress':'badge-inprogress',QC:'badge-qc',Rework:'badge-rework',Completed:'badge-completed'};return `<span class="badge ${map[status]||'badge-open'}">${esc(t(status||'Pending'))}</span>`;}
function ensureJobShape(job){
  if(!job) return job;
  if(!Array.isArray(job.stages)||!job.stages.length){job.stages=JOB_STAGES.map(s=>({id:s.id,label:s.label,status:'pending',startedAt:null,completedAt:null,notes:''}));}
  job.photos=Array.isArray(job.photos)?job.photos:[];
  job.qualityChecks=Array.isArray(job.qualityChecks)?job.qualityChecks:[];
  job.labourCharges=job.labourCharges||{method:'perGram',rate:0,total:0};
  job.wastageAllowed=num(job.wastageAllowed||0); job.wastageActual=num(job.wastageActual||0);
  job.metalIssues=Array.isArray(job.metalIssues)?job.metalIssues:[];
  job.materialReturns=Array.isArray(job.materialReturns)?job.materialReturns:[];
  job.assignedKarigarName=job.assignedKarigarName||job.karigar||'';
  job.karigar=job.karigar||job.assignedKarigarName||'';
  job.due=job.due||job.deadline||''; job.deadline=job.deadline||job.due||'';
  job.code=job.code||generateJobNumber();
  job.description=job.description||job.name||'Job';
  job.metalType=job.metalType||'Gold'; job.purity=job.purity||'22K';
  job.priority=job.priority||'normal';
  job.qcStatus=job.qcStatus||'pending';
  const legacy=job.status||'Pending';
  job.status=legacy==='Open'?'In Progress':(JOB_STATUSES.includes(legacy)?legacy:'Pending');
  return job;
}
function getJobIssuedWeight(job){return rnd((job.metalIssues||[]).reduce((s,m)=>s+num(m.weight||m.issued||0),0));}
function getJobReturnedWeight(job){return rnd((job.materialReturns||[]).reduce((s,r)=>s+num(r.weight||r.returned||0),0));}
function getJobNetIssued(job){return rnd(getJobIssuedWeight(job)-getJobReturnedWeight(job));}
function recalcJobFinancials(job){
  const issued=getJobIssuedWeight(job), returned=getJobReturnedWeight(job), net=rnd(Math.max(0,issued-returned));
  const method=job.labourCharges?.method||'perGram'; const rate=num(job.labourCharges?.rate||0); let labour=0;
  if(method==='perGram') labour=rnd(net*rate);
  else if(method==='perTola') labour=rnd((net/11.664)*rate);
  else if(method==='flat') labour=rate;
  else if(method==='pctMetal'){const metalRate=(job.metalType==='Silver'?num(state.rates.silver):num(state.rates.gold)); labour=rnd(net*metalRate*rate/100);} 
  job.labourCharges={...job.labourCharges,method,rate,total:labour};
  job.wastageActual=rnd(Math.max(0,net-num(job.outputWeight||0)));
  job.netWeight=net; job.issuedWeight=issued; job.returnedWeight=returned;
  return {issued,returned,net,labour};
}
function syncJobKarigar(job){if(job.assignedKarigarId){const k=getKarigar(job.assignedKarigarId);if(k){job.assignedKarigarName=k.name;job.karigar=k.name;}} if(job.assignedKarigarName) job.karigar=job.assignedKarigarName;}
function updateKarigarStats(karigarId){const k=getKarigar(karigarId); if(!k) return; const jobs=getKarigarJobs(karigarId).map(j=>{ensureJobShape(j);recalcJobFinancials(j);return j;}); k.totalJobs=jobs.length; k.totalWeightIssued=rnd(jobs.reduce((s,j)=>s+getJobIssuedWeight(j),0)); k.totalWeightReturned=rnd(jobs.reduce((s,j)=>s+getJobReturnedWeight(j),0)); k.totalWastage=rnd(jobs.reduce((s,j)=>s+num(j.wastageActual||0),0)); k.totalLabourEarned=rnd(jobs.reduce((s,j)=>s+num(j.labourCharges?.total||0),0)); k.updatedAt=new Date().toISOString();}
function recordJobMetalTxn(job,type,metal,purity,weight,reference,notes,karigar){
  const txn={type,metal,purity,unit:'gram',weight:num(weight),rate:metal==='Gold'?num(state.rates.gold):num(state.rates.silver),value:num(weight)*(metal==='Gold'?num(state.rates.gold):num(state.rates.silver)),reference:reference||generateMetalTxnNumber(type),notes:notes||`Job ${job.code}: ${type}`,karigar:karigar||job.assignedKarigarName||'',jobCode:job.code,date:new Date().toISOString().slice(0,10),posted:true};
  recordMetalTxn(txn); return txn;
}
async function createJob(data){
  const karigar=getKarigar(data.assignedKarigarId);
  const due=data.deadline||data.due||'';
  const job=ensureJobShape({id:id(),code:data.code||generateJobNumber(),name:data.name||data.description||'Job',description:data.description||data.name||'',status:'Pending',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),date:new Date().toISOString().slice(0,10),assignedKarigarId:data.assignedKarigarId||null,assignedKarigarName:karigar?.name||data.karigar||'',karigar:karigar?.name||data.karigar||'',due,deadline:due,priority:data.priority||'normal',metalType:data.metalType||'Gold',purity:data.purity||'22K',wastageAllowed:num(data.wastageAllowed||0),labourCharges:{method:data.labourMethod||'perGram',rate:num(data.labourRate||0),total:0},notes:data.notes||''});
  // Save through the backend API first; only mutate local state on success.
  try {
    const payload = {
      code: job.code, name: job.name, description: job.description, status: job.status,
      deadline: job.deadline, priority: job.priority, metalType: job.metalType, purity: job.purity,
      wastageAllowed: job.wastageAllowed, labourMethod: job.labourCharges.method, labourRate: job.labourCharges.rate,
      notes: job.notes, assignedKarigarId: job.assignedKarigarId
    };
    const saved = await api.createJob(payload);
    const server = saved.job || saved;
    Object.assign(job, { id: server.id || job.id, code: server.code || job.code, createdAt: server.createdAt || job.createdAt, updatedAt: server.updatedAt || job.updatedAt });
  } catch (err) {
    console.error('[createJob] Error:', err);
    throw err;
  }
  state.jobs.unshift(job);
  if(karigar) updateKarigarStats(karigar.id);
  return job;
}
function addJobIssue(job,data){
  ensureJobShape(job);
  const karigar=job.assignedKarigarName||job.karigar||'';
  const weight=num(data.weight); const metal=data.metal||job.metalType||'Gold'; const purity=data.purity||job.purity||'22K';
  const voucher=data.voucher||generateMetalTxnNumber('ISSUE');
  const issue={id:id(),voucher,date:data.date||new Date().toISOString().slice(0,10),metal,purity,weight,notes:data.notes||'',karigar};
  job.metalIssues.push(issue);
  recordJobMetalTxn(job,'ISSUE',metal,purity,weight,voucher,data.notes||`Metal issued for ${job.code}`,karigar);
  job.updatedAt=new Date().toISOString(); recalcJobFinancials(job);
  if(job.assignedKarigarId) updateKarigarStats(job.assignedKarigarId);
  return issue;
}
function addJobReturn(job,data){
  ensureJobShape(job);
  const karigar=job.assignedKarigarName||job.karigar||'';
  const weight=num(data.weight); const metal=data.metal||job.metalType||'Gold'; const purity=data.purity||job.purity||'22K';
  const type=data.type||'RETURN'; const voucher=data.voucher||generateMetalTxnNumber(type==='WASTAGE'?'WASTAGE':'RETURN');
  const ret={id:id(),voucher,date:data.date||new Date().toISOString().slice(0,10),metal,purity,weight,type,notes:data.notes||'',karigar};
  job.materialReturns.push(ret);
  if(type==='WASTAGE') recordJobMetalTxn(job,'WASTAGE',metal,purity,weight,voucher,data.notes||`Wastage for ${job.code}`,karigar);
  else recordJobMetalTxn(job,'RETURN',metal,purity,weight,voucher,data.notes||`Material return for ${job.code}`,karigar);
  job.updatedAt=new Date().toISOString(); recalcJobFinancials(job);
  if(job.assignedKarigarId) updateKarigarStats(job.assignedKarigarId);
  return ret;
}
function setJobStatus(job,status){ensureJobShape(job); const prev=job.status; job.status=status; job.updatedAt=new Date().toISOString(); if(status==='In Progress'&&!job.startedAt) job.startedAt=new Date().toISOString(); if(status==='Completed') job.completedAt=new Date().toISOString(); if(status==='QC') job.qcStatus='pending'; if(status==='Rework') job.qcStatus='fail'; recalcJobFinancials(job); if(job.assignedKarigarId) updateKarigarStats(job.assignedKarigarId); save('Job status updated',`${job.code}: ${prev} → ${status}`);}
function addJobPhoto(job,dataUrl,name,note){ensureJobShape(job); job.photos.push({id:id(),data:dataUrl,name:name||'photo',note:note||'',date:new Date().toISOString()}); job.updatedAt=new Date().toISOString(); save('Job photo added',job.code);} 
function addJobQC(job,data){ensureJobShape(job); const qc={id:id(),date:data.date||new Date().toISOString().slice(0,10),result:data.result||'Pass',stage:data.stage||'QC',checker:data.checker||'',notes:data.notes||''}; job.qualityChecks.push(qc); job.qcStatus=qc.result==='Pass'?'pass':qc.result==='Fail'?'fail':'conditional'; if(qc.result==='Fail') job.status='Rework'; if(qc.result==='Pass' && job.status==='QC') job.status='Completed'; job.updatedAt=new Date().toISOString(); recalcJobFinancials(job); if(job.assignedKarigarId) updateKarigarStats(job.assignedKarigarId); save('Quality check recorded',`${job.code}: ${qc.result}`); return qc;}
function updateJobStage(job,stageId,patch){ensureJobShape(job); let st=job.stages.find(s=>s.id===stageId); if(!st){const def=JOB_STAGES.find(s=>s.id===stageId); st={id:stageId,label:def?.label||stageId,status:'pending',startedAt:null,completedAt:null,notes:''}; job.stages.push(st);} Object.assign(st,patch||{}); if(st.status==='in_progress'&&!st.startedAt) st.startedAt=new Date().toISOString(); if(st.status==='completed'&&!st.completedAt) st.completedAt=new Date().toISOString(); const done=job.stages.filter(s=>s.status==='completed').length; const inprog=job.stages.some(s=>s.status==='in_progress'); if(job.status==='Pending'&&(inprog||done>0)) job.status='In Progress'; if(stageId==='qc'&&st.status==='in_progress') job.status='QC'; job.updatedAt=new Date().toISOString(); save('Production stage updated',`${job.code}: ${st.label||stageId}`);} 
function fileToDataUrl(file){return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(file);});}
function downloadJobCardPDF(job){ensureJobShape(job);recalcJobFinancials(job);const k=getKarigar(job.assignedKarigarId);const issued=getJobIssuedWeight(job),returned=getJobReturnedWeight(job),net=getJobNetIssued(job);const html=`<html><head><title>${esc(job.code)} Job Card</title><style>body{font-family:Arial,sans-serif;padding:24px;color:#222}h1{margin:0 0 8px}table{width:100%;border-collapse:collapse;margin:12px 0}th,td{border:1px solid #ddd;padding:8px;text-align:left;font-size:13px}th{background:#f5f5f5}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}</style></head><body><h1>${esc(state.settings.shop||'RatnaOS')} - Job Card</h1><div class="grid"><div><b>Job:</b> ${esc(job.code)}<br><b>Description:</b> ${esc(job.description||'')}<br><b>Status:</b> ${esc(job.status)}<br><b>Priority:</b> ${esc(job.priority||'normal')}</div><div><b>Karigar:</b> ${esc(job.assignedKarigarName||k?.name||'-')}<br><b>Deadline:</b> ${esc(job.deadline||job.due||'-')}<br><b>Metal:</b> ${esc(job.metalType||'-')} ${esc(job.purity||'')}<br><b>Labour:</b> ${money(num(job.labourCharges?.total||0))}</div></div><h3>Metal Summary</h3><table><tr><th>Issued (g)</th><th>Returned (g)</th><th>Net (g)</th><th>Wastage Allowed (g)</th><th>Wastage Actual (g)</th></tr><tr><td>${issued.toFixed(3)}</td><td>${returned.toFixed(3)}</td><td>${net.toFixed(3)}</td><td>${num(job.wastageAllowed).toFixed(3)}</td><td>${num(job.wastageActual).toFixed(3)}</td></tr></table><h3>Issue Vouchers</h3><table><tr><th>Date</th><th>Voucher</th><th>Metal</th><th>Weight (g)</th><th>Notes</th></tr>${(job.metalIssues||[]).map(m=>`<tr><td>${esc(m.date||'')}</td><td>${esc(m.voucher||'')}</td><td>${esc(m.metal||'')} ${esc(m.purity||'')}</td><td>${num(m.weight).toFixed(3)}</td><td>${esc(m.notes||'')}</td></tr>`).join('')||'<tr><td colspan="5">None</td></tr>'}</table><h3>Material Returns</h3><table><tr><th>Date</th><th>Voucher</th><th>Type</th><th>Metal</th><th>Weight (g)</th><th>Notes</th></tr>${(job.materialReturns||[]).map(r=>`<tr><td>${esc(r.date||'')}</td><td>${esc(r.voucher||'')}</td><td>${esc(r.type||'RETURN')}</td><td>${esc(r.metal||'')} ${esc(r.purity||'')}</td><td>${num(r.weight).toFixed(3)}</td><td>${esc(r.notes||'')}</td></tr>`).join('')||'<tr><td colspan="6">None</td></tr>'}</table><h3>Stages</h3><table><tr><th>Stage</th><th>Status</th><th>Started</th><th>Completed</th><th>Notes</th></tr>${(job.stages||[]).map(s=>`<tr><td>${esc(s.label||s.id)}</td><td>${esc(s.status||'pending')}</td><td>${esc((s.startedAt||'').slice(0,16).replace('T',' '))}</td><td>${esc((s.completedAt||'').slice(0,16).replace('T',' '))}</td><td>${esc(s.notes||'')}</td></tr>`).join('')}</table><h3>Quality Checks</h3><table><tr><th>Date</th><th>Stage</th><th>Result</th><th>Checker</th><th>Notes</th></tr>${(job.qualityChecks||[]).map(q=>`<tr><td>${esc(q.date||'')}</td><td>${esc(q.stage||'')}</td><td>${esc(q.result||'')}</td><td>${esc(q.checker||'')}</td><td>${esc(q.notes||'')}</td></tr>`).join('')||'<tr><td colspan="5">None</td></tr>'}</table><script>window.onload=()=>window.print()</script></body></html>`; const w=window.open('','_blank'); if(w){w.document.write(html); w.document.close();}}


// Inventory/POS helpers
function generateSKU(category,metal,purity){
  const prefix=category==='gold'?'G':category==='silver'?'S':category==='diamond'?'D':'GM';
  const metalCode=metal==='Gold'?'AU':metal==='Silver'?'AG':metal==='Platinum'?'PT':metal==='Diamond'?'DIA':'ST';
  const purityCode=String(purity||'').replace('K','').replace('PT','');
  const seq=(state.items.filter(i=>i.category===category).length+1).toString().padStart(4,'0');
  return `${prefix}-${metalCode}${purityCode}-${seq}`;
}
function generateBarcode(sku){return String(sku).replace(/-/g,'').padStart(13,'0').slice(0,13);}
function generateQRData(item){return JSON.stringify({v:1,sku:item.sku,name:item.name,metal:item.metalType,purity:item.purity,gross:item.grossWeight,net:item.netWeight,stone:item.stoneWeight,price:item.sellingPrice,currency:state.settings.currency});}
function recordMovement(itemId,type,reason,qty,weight,ref,notes){const item=state.items.find(i=>i.id===itemId); if(!item) return; state.stockMovements.unshift({id:id(),itemId,itemCode:item.code,itemName:item.name,type,reason,quantity:qty,weight,reference:ref,notes,date:new Date().toISOString()});}
function generateInvoiceNumber(){const prefix=state.settings.invoicePrefix||'INV'; const date=new Date(); const seq=(state.sales.filter(s=>s.date && s.date.startsWith(date.toISOString().slice(0,10))).length+1).toString().padStart(4,'0'); return `${prefix}-${date.toISOString().slice(0,10).replace(/-/g,'')}-${seq}`;}
function getCustomer(id){return state.customers.find(c=>c.id===id);}
function updateCustomerStats(customerId,saleTotal){const c=getCustomer(customerId); if(c){c.totalPurchases=(c.totalPurchases||0)+1; c.totalSpent=rnd((c.totalSpent||0)+saleTotal); c.updatedAt=new Date().toISOString(); if(c.creditLimit>0) c.balance=rnd((c.balance||0)+saleTotal);}}

// Migrations
function migrateItems(){let changed=false; state.items.forEach(item=>{if(item.schemaVersion===2) return; changed=true; item.schemaVersion=2; item.sku=item.sku||item.code||generateSKU(item.category||'gold',item.metalType||item.metal||'Gold',item.purity||'22K'); item.barcode=item.barcode||generateBarcode(item.sku); item.qrCode=item.qrCode||''; item.category=item.category||(item.metal==='Gold'?'gold':item.metal==='Silver'?'silver':'gemstone'); item.grossWeight=typeof item.grossWeight==='number'?item.grossWeight:num(item.weight); item.netWeight=typeof item.netWeight==='number'?item.netWeight:num(item.weight); item.stoneWeight=typeof item.stoneWeight==='number'?item.stoneWeight:0; item.makingCharge=typeof item.makingCharge==='number'?item.makingCharge:num(item.making); item.wastagePercent=typeof item.wastagePercent==='number'?item.wastagePercent:0; item.wastageWeight=rnd(num(item.netWeight)*num(item.wastagePercent)/100); item.purity=num(item.purity)||22; item.metalType=item.metalType||item.metal||'Gold'; item.stoneDetails=item.stoneDetails||[]; item.status=item.status||'stock'; item.location=item.location||'Showcase'; item.tags=item.tags||[]; item.images=item.images||[]; item.costPrice=typeof item.costPrice==='number'?item.costPrice:calcItem.totalCost(item); item.sellingPrice=typeof item.sellingPrice==='number'?item.sellingPrice:item.costPrice; item.marginPercent=calcItem.margin(item); item.createdAt=item.createdAt||new Date().toISOString(); item.updatedAt=new Date().toISOString();}); }
function migrateCustomers(){state.customers.forEach(c=>{if(c.schemaVersion===1) return; c.schemaVersion=1; c.id=c.id||id(); c.createdAt=c.createdAt||new Date().toISOString(); c.updatedAt=new Date().toISOString(); c.totalPurchases=c.totalPurchases||0; c.totalSpent=c.totalSpent||0; c.creditLimit=c.creditLimit||0; c.balance=c.balance||0;});}
function migrateKarigars(){state.karigars.forEach(k=>{if(k.schemaVersion===1) return; k.schemaVersion=1; k.id=k.id||id(); k.createdAt=k.createdAt||new Date().toISOString(); k.updatedAt=new Date().toISOString(); k.specialties=k.specialties||[]; k.ratePerGram=num(k.ratePerGram||0); k.ratePerTola=num(k.ratePerTola||0); k.phone=k.phone||''; k.address=k.address||''; k.status=k.status||'active'; k.totalJobs=k.totalJobs||0; k.totalWeightIssued=k.totalWeightIssued||0; k.totalWeightReturned=k.totalWeightReturned||0; k.totalWastage=k.totalWastage||0; k.totalLabourEarned=k.totalLabourEarned||0;});}
function migrateJobs(){state.jobs.forEach(j=>{ensureJobShape(j); if(j.schemaVersion===3) return; j.schemaVersion=3; j.id=j.id||id(); j.createdAt=j.createdAt||new Date().toISOString(); j.updatedAt=new Date().toISOString(); recalcJobFinancials(j); syncJobKarigar(j);});}
function migrateSuppliers(){state.suppliers.forEach(s=>{if(s.schemaVersion===1) return; s.schemaVersion=1; s.id=s.id||id(); s.createdAt=s.createdAt||new Date().toISOString(); s.updatedAt=s.updatedAt||new Date().toISOString(); s.totalPurchases=s.totalPurchases||0; s.totalAmount=s.totalAmount||0; s.balance=s.balance||0; s.paymentTerms=s.paymentTerms||''; s.contactPerson=s.contactPerson||'';});}
function migrateExpenses(){state.expenses.forEach(e=>{if(e.schemaVersion===1) return; e.schemaVersion=1; e.id=e.id||id(); e.createdAt=e.createdAt||new Date().toISOString(); e.updatedAt=e.updatedAt||new Date().toISOString(); e.category=e.category||'General'; e.paymentMethod=e.paymentMethod||'Cash'; e.status=e.status||'paid'; e.reference=e.reference||''; e.notes=e.notes||'';});}
function migrateMetalManagement(){if(!state.metalManagement.transactions) state.metalManagement.transactions=[]; state.metalManagement.transactions.forEach(t=>{if(t.schemaVersion===1) return; t.schemaVersion=1; t.id=t.id||id(); t.posted=t.posted!==false; t.createdAt=t.createdAt||new Date().toISOString(); t.postedAt=t.postedAt||t.createdAt;});}
migrateItems(); migrateCustomers(); migrateKarigars(); migrateJobs(); migrateSuppliers(); migrateExpenses(); migrateMetalManagement();

// UI helpers
let tab='dashboard';
let query='';
let sidebarOpen=false;

// Role-based navigation filtering
function getAllowedTabs() {
  if (!window.RatnaOS?.auth?.isAuthenticated()) return ['dashboard'];
  const permissions = window.RatnaOS.auth.hasPermission ? window.RatnaOS.auth : null;
  const has = (perm) => window.RatnaOS.auth.hasPermission(perm);
  
  const tabPermissions = {
    dashboard: () => true,
    inventory: () => has('inventory:read'),
    pos: () => has('sales:create'),
    metals: () => has('metals:read'),
    exchange: () => has('metals:read'),
    karigar: () => has('karigar:read') || has('jobs:read'),
    repair: () => has('karigar:read') || has('jobs:read'),
    cashDrawer: () => has('cash_drawer:read') || has('pos:create'),
    branches: () => has('branches:read'),
    stockCount: () => has('stock_count:read'),
    stockAdjustment: () => has('stock_adjust:write') || has('stock_count:read'),
    production: () => has('production:read') || has('bom:read'),
    reports: () => has('reports:read'),
    accounting: () => has('accounting:read'),
    tax: () => has('tax:read'),
    knowledge: () => has('knowledge:read'),
    help: () => true,
    suppliers: () => has('suppliers:read'),
    expenses: () => has('expenses:read'),
    settings: () => has('settings:read'),
    shops: () => has('shops:read'),
    subscription: () => has('subscription:read'),
    superadmin: () => has('platform:shops:read'),
  };
  
  return Object.keys(tabPermissions).filter(tab => tabPermissions[tab]());
}

// Sidebar navigation sections
const SIDEBAR_SECTIONS = [
  { label: 'Home', icon: 'chart', items: ['dashboard'] },
  { label: 'Sell', icon: 'cart', items: ['pos'] },
  { label: 'Stock', icon: 'sparkle', items: ['inventory', 'branches', 'stockCount', 'stockAdjustment'] },
  { label: 'Make', icon: 'clock', items: ['karigar', 'production', 'repair'] },
  { label: 'Metal', icon: 'gem', items: ['metals', 'exchange'] },
  { label: 'Money', icon: 'wallet', items: ['accounting', 'expenses', 'tax', 'cashDrawer'] },
  { label: 'Partners', icon: 'users', items: ['suppliers'] },
  { label: 'Learn', icon: 'book', items: ['knowledge', 'help'] },
  { label: 'Setup', icon: 'settings', items: ['settings', 'shops', 'subscription'] },
  { label: 'Platform', icon: 'superadmin', items: ['superadmin'] },
];

function renderSidebarNav(allowedTabs) {
  let html = '';
  SIDEBAR_SECTIONS.forEach(section => {
    const sectionItems = section.items.filter(k => allowedTabs.includes(k));
    if (!sectionItems.length) return;
    html += `<div class="sidebar-section"><span class="sidebar-section-label">${t(section.label)}</span></div>`;
    sectionItems.forEach(k => {
      const isActive = tab === k;
      html += `<button class="nav-item ${isActive ? 'active' : ''}" data-tab="${k}" title="${PAGE_TITLES[k][0]}">${NAV_ICONS[k]}<span class="nav-label">${PAGE_TITLES[k][0]}</span></button>`;
    });
  });
  return html;
}

function icon(name, cls = ''){
  const p = ICON_PATHS[name];
  if(!p) return '';
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}

const PAGE_TITLES=new Proxy(_PAGE_TITLES,{get(o,k){const v=o[k];return Array.isArray(v)?v.map(x=>t(x)):(typeof v==='string'?t(v):v);}});


const input=(name,label,type='text',value='',extra='')=>`<div class="field"><label class="field-label" for="${name}">${t(label)}</label><input class="field-input" id="${name}" name="${name}" type="${type}" value="${esc(value)}" ${extra}></div>`;
const select=(name,label,opts,val='',extra='')=>`<div class="field" ${extra.includes('data-field-wrap')?'': ''}><label class="field-label" for="${name}">${t(label)}</label><select class="field-select" id="${name}" name="${name}" ${extra}>${opts.map(x=>{const v=(typeof x==='object')?x.value:x; const l=(typeof x==='object')?x.label:x; return `<option value="${esc(v)}" ${String(v)===String(val)?'selected':''}>${esc(l)}</option>`}).join('')}</select></div>`;
const textarea=(name,label,val='',extra='')=>`<div class="field"><label class="field-label" for="${name}">${t(label)}</label><textarea class="field-textarea" id="${name}" name="${name}" ${extra}>${esc(val)}</textarea></div>`;
const card=(label,value,sub='',iconName='',tab='')=>`<div class="metric-card${tab?' metric-link':''}"${tab?` data-tab="${tab}" role="button" tabindex="0"`:''}>${iconName?`<span class="metric-icon">${icon(iconName)}</span>`:''}<div class="metric-label">${t(label)}</div><div class="metric-value">${translateDigits(value)}</div>${sub?`<div class="metric-sub">${sub}</div>`:''}</div>`;
const rows=(headers,body)=>`<div class="table-wrap"><table class="table"><thead><tr>${headers.map(h=>`<th>${t(h)}</th>`).join('')}</tr></thead><tbody>${body||`<tr><td colspan="${headers.length}" class="align-center"><div class="empty"><p class="empty-title">${t('No records yet')}</p></div></td></tr>`}</tbody></table></div>`;

// Export UI helpers for page modules
export { input, select, textarea, card, rows, icon, jobStatusBadge, kcBadge, kcName, kcLang, kcCanEdit, kcEditBtns, kcAdminBar, kcStatus };










function clearReportFilters(){
  state.reportStartDate='';
  state.reportEndDate='';
  state.reportFilterSupplier='all';
  state.reportFilterCustomer='all';
  state.reportFilterKarigar='all';
  state.reportFilterCategory='all';
  state.reportFilterMetal='all';
}

function exportReportCSV(type){
  const exportFn={
    sales: exportSalesCSV,
    purchases: exportPurchasesCSV,
    stock: exportStockCSV,
    metalbalances: exportMetalBalancesCSV,
    karigar: exportKarigarCSV,
    customers: exportCustomersCSV,
    suppliers: exportSuppliersCSV,
    expenses: exportExpensesCSV,
    pnl: exportPNLCSV,
    cash: exportCashCSV
  }[type];
  if(exportFn) exportFn();
  else alert(t('CSV export not implemented for')+' '+type);
}

function exportReportPDF(type){
  const exportFn={
    sales: exportSalesPDF,
    purchases: exportPurchasesPDF,
    stock: exportStockPDF,
    metalbalances: exportMetalBalancesPDF,
    karigar: exportKarigarPDF,
    customers: exportCustomersPDF,
    suppliers: exportSuppliersPDF,
    expenses: exportExpensesPDF,
    pnl: exportPnlPDF,
    cash: exportCashPDF,
    trialbalance: exportTrialBalancePDF,
    balancesheet: exportBalanceSheetPDF,
    araging: exportARAgingPDF,
    apaging: exportAPAgingPDF
  }[type];
  if(exportFn) exportFn();
  else alert(t('PDF export not implemented for')+' '+type);
}

function getFilteredData(type){
  const startDate = state.reportStartDate || '';
  const endDate = state.reportEndDate || '';
  const inRange = (dateStr) => {
    if (!dateStr) return true;
    const d = new Date(dateStr);
    if (startDate && d < new Date(startDate)) return false;
    if (endDate && d > new Date(endDate + 'T23:59:59')) return false;
    return true;
  };
  
  switch(type){
    case 'sales':
      return state.sales.filter(s => inRange(s.date));
    case 'purchases':
      return state.metalManagement.transactions.filter(t => t.type === 'PURCHASE' && inRange(t.date));
    case 'stock':
      return state.items.filter(i => i.status === 'stock');
    case 'metalbalances':
      return state.metalManagement.transactions.filter(t => inRange(t.date));
    case 'karigar':
      return state.karigars;
    case 'customers':
      return state.customers;
    case 'suppliers':
      return state.suppliers;
    case 'expenses':
      return state.expenses.filter(e => inRange(e.date));
    case 'pnl':
      return {sales: state.sales.filter(s => inRange(s.date)), expenses: state.expenses.filter(e => inRange(e.date) && e.status !== 'cancelled')};
    case 'cash':
      return {sales: state.sales.filter(s => inRange(s.date)), expenses: state.expenses.filter(e => inRange(e.date) && e.status === 'paid')};
  }
  return [];
}

function downloadCSV(filename, headers, rows){
  const csv = [headers.join(','), ...rows.map(r => r.map(c => '"'+String(c).replace(/"/g,'""')+'"').join(','))].join('\n');
  download(filename, csv, 'text/csv');
}

function generatePDFContent(title, subtitle, tables){
  const dateStr = fmtDate();
  const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><title>${esc(title)}</title>
<style>
body{font-family:Arial,sans-serif;padding:20px;color:#222}
h1{margin:0 0 4px;font-size:22px}
.subtitle{color:#666;margin-bottom:16px;font-size:13px}
table{width:100%;border-collapse:collapse;margin:16px 0;font-size:11px}
th,td{border:1px solid #ddd;padding:6px;text-align:left}
th{background:#f5f5f5;font-weight:600}
.align-right{text-align:right}
.mono{font-family:monospace}
.section-title{margin:20px 0 8px;font-size:14px;font-weight:600;color:#1a3a3a}
</style></head>
<body>
<h1>${esc(title)}</h1>
<div class="subtitle">${esc(subtitle)} · Generated: ${dateStr}</div>
${tables.map(t => `<div class="section-title">${esc(t.title)}</div>${t.html}`).join('')}
</body></html>`;
  return html;
}

function exportSalesCSV(){
  const data = getFilteredData('sales');
  const filterCustomer = state.reportFilterCustomer || 'all';
  let sales = data;
  if (filterCustomer !== 'all') sales = sales.filter(s => s.customerId === filterCustomer);
  
  const rows = sales.map(s => [
    fmtDate(s.date),
    s.invoice,
    s.customerName || s.customer || 'Walk-in',
    (s.items||[]).reduce((sum,it)=>sum+num(it.qty),0),
    num(s.subtotal).toFixed(2),
    num(s.discount).toFixed(2),
    num(s.tax).toFixed(2),
    num(s.total).toFixed(2),
    (s.payments||[]).map(p=>`${p.method} ${num(p.amount).toFixed(2)}`).join('; ')
  ]);
  downloadCSV('sales-report-'+new Date().toISOString().slice(0,10)+'.csv',
    ['Date','Invoice','Customer','Items','Subtotal','Discount','Tax','Total','Payments'], rows);
}

function exportPurchasesCSV(){
  const data = getFilteredData('purchases');
  const filterSupplier = state.reportFilterSupplier || 'all';
  let purchases = data;
  if (filterSupplier !== 'all') purchases = purchases.filter(t => t.karigar === filterSupplier);
  
  const rows = purchases.map(t => [
    t.date||'',
    t.type,
    t.metal,
    t.purity,
    num(t.weight).toFixed(3),
    num(t.rate).toFixed(2),
    num(t.value).toFixed(2),
    t.karigar||'-',
    t.reference||'-',
    t.notes||'-'
  ]);
  downloadCSV('purchase-report-'+new Date().toISOString().slice(0,10)+'.csv',
    ['Date','Type','Metal','Purity','Weight (g)','Rate/g','Value','Supplier','Reference','Notes'], rows);
}

function exportStockCSV(){
  const items = getFilteredData('stock');
  const filterCategory = state.reportFilterCategory || 'all';
  const filterMetal = state.reportFilterMetal || 'all';
  let list = items;
  if (filterCategory !== 'all') list = list.filter(i => i.category === filterCategory);
  if (filterMetal !== 'all') list = list.filter(i => (i.metalType||i.metal) === filterMetal);
  
  const rows = list.map(i => [
    i.sku||'',
    i.code||'',
    i.name||'',
    i.category||'',
    i.metalType||i.metal||'',
    String(i.purity||''),
    num(i.netWeight||i.weight).toFixed(3),
    num(calcItem.totalCost(i)).toFixed(2),
    num(i.sellingPrice).toFixed(2),
    num(i.marginPercent||0).toFixed(1)+'%',
    i.location||'-'
  ]);
  downloadCSV('stock-valuation-'+new Date().toISOString().slice(0,10)+'.csv',
    ['SKU','Code','Name','Category','Metal','Purity','Net Weight (g)','Cost','Selling Price','Margin %','Location'], rows);
}

function exportMetalBalancesCSV(){
  const txns = getFilteredData('metalbalances');
  const filterCategory = state.reportFilterCategory || 'all';
  let list = txns;
  if (filterCategory !== 'all') list = list.filter(t => t.type === filterCategory);
  const balances = getAllMetalBalances();
  
  const rows = [];
  Object.values(balances).forEach(b => {
    const inW = txns.filter(t=>t.metal===b.metal&&t.purity===b.purity&&['PURCHASE','RETURN','RECEIPT','OPENING_BALANCE'].includes(t.type)).reduce((s,t)=>s+num(t.weight),0);
    const outW = txns.filter(t=>t.metal===b.metal&&t.purity===b.purity&&['ISSUE','WASTAGE','SALE'].includes(t.type)).reduce((s,t)=>s+num(t.weight),0);
    const rate = b.metal==='Gold'?num(state.rates.gold):num(state.rates.silver);
    rows.push([
      b.metal, b.purity,
      b.opening.toFixed(3), inW.toFixed(3), outW.toFixed(3), b.balance.toFixed(3),
      num(rate).toFixed(2), num(rnd(b.balance*rate)).toFixed(2)
    ]);
  });
  downloadCSV('metal-balances-'+new Date().toISOString().slice(0,10)+'.csv',
    ['Metal','Purity','Opening','In Period','Out Period','Current Balance','Rate/g','Value'], rows);
}

function exportKarigarCSV(){
  const karigars = state.karigars.map(k => {
    const jobs = getKarigarJobs(k.id).map(j => { ensureJobShape(j); recalcJobFinancials(j); return j; });
    const issued = jobs.reduce((s, j) => s + getJobIssuedWeight(j), 0);
    const returned = jobs.reduce((s, j) => s + getJobReturnedWeight(j), 0);
    const net = rnd(Math.max(0, issued - returned));
    const wastage = jobs.reduce((s, j) => s + num(j.wastageActual || 0), 0);
    const labour = jobs.reduce((s, j) => s + num(j.labourCharges?.total || 0), 0);
    const advance = num(k.advance || 0);
    const balance = rnd(labour - advance);
    return {karigar: k, issued, returned, net, wastage, labour, advance, balance};
  });
  
  const rows = karigars.map(k => [
    k.karigar.name,
    (k.karigar.specialties||[]).join(', '),
    num(k.karigar.ratePerGram||0).toFixed(2),
    k.issued.toFixed(3),
    k.returned.toFixed(3),
    k.net.toFixed(3),
    k.wastage.toFixed(3),
    num(k.labour).toFixed(2),
    num(k.advance).toFixed(2),
    num(k.balance).toFixed(2)
  ]);
  downloadCSV('karigar-outstanding-'+new Date().toISOString().slice(0,10)+'.csv',
    ['Karigar','Specialties','Rate/g','Issued (g)','Returned (g)','Net (g)','Wastage (g)','Labour Earned','Advance','Outstanding'], rows);
}

function exportCustomersCSV(){
  const customers = state.customers.map(c => {
    const sales = state.sales.filter(s => s.customerId === c.id);
    const totalSales = sales.reduce((sum, s) => sum + num(s.total), 0);
    const totalPaid = sales.reduce((sum, s) => sum + (s.payments||[]).reduce((ps, p) => ps + num(p.amount), 0), 0);
    const balance = rnd(num(c.balance || 0) + totalSales - totalPaid);
    const creditLimit = num(c.creditLimit || 0);
    const utilization = creditLimit ? rnd(balance / creditLimit * 100) : 0;
    return {customer: c, totalSales, totalPaid, balance, creditLimit, utilization};
  }).filter(c => c.totalSales > 0 || num(c.customer.balance || 0) !== 0 || num(c.customer.creditLimit || 0) > 0);
  
  const rows = customers.map(c => [
    c.customer.name,
    c.customer.phone||'-',
    c.customer.email||'-',
    num(c.totalSales).toFixed(2),
    num(c.totalPaid).toFixed(2),
    num(c.balance).toFixed(2),
    num(c.creditLimit).toFixed(2),
    c.utilization.toFixed(1)+'%',
    c.balance>c.creditLimit&&c.creditLimit>0?'Over Limit':(c.balance<0?'Credit':'Active')
  ]);
  downloadCSV('customer-balances-'+new Date().toISOString().slice(0,10)+'.csv',
    ['Customer','Phone','Email','Total Sales','Total Paid','Balance','Credit Limit','Utilization %','Status'], rows);
}

function exportSuppliersCSV(){
  const suppliers = state.suppliers.map(s => {
    const purchases = state.metalManagement.transactions.filter(t => t.type === 'PURCHASE' && t.karigar === s.name);
    const totalPurchases = purchases.reduce((sum, t) => sum + num(t.value), 0);
    const totalWeight = purchases.reduce((sum, t) => sum + num(t.weight), 0);
    const balance = num(s.balance || 0);
    return {supplier: s, totalPurchases, totalWeight, balance};
  }).filter(s => s.totalPurchases > 0 || num(s.supplier.balance || 0) !== 0 || num(s.supplier.totalAmount || 0) > 0);
  
  const rows = suppliers.map(s => [
    s.supplier.name,
    s.supplier.contactPerson||'-',
    s.supplier.phone||'-',
    num(s.totalPurchases).toFixed(2),
    s.totalWeight.toFixed(3),
    num(s.balance).toFixed(2),
    s.supplier.paymentTerms||'-',
    s.balance>0?'Payable':(s.balance<0?'Advance':'Settled')
  ]);
  downloadCSV('supplier-balances-'+new Date().toISOString().slice(0,10)+'.csv',
    ['Supplier','Contact Person','Phone','Total Purchases','Weight (g)','Balance','Payment Terms','Status'], rows);
}

function exportExpensesCSV(){
  const data = getFilteredData('expenses');
  const filterCategory = state.reportFilterCategory || 'all';
  let expenses = data;
  if (filterCategory !== 'all') expenses = expenses.filter(e => e.category === filterCategory);
  
  const rows = expenses.map(e => [
    fmtDate(e.date),
    e.category,
    num(e.amount).toFixed(2),
    e.status,
    e.paymentMethod,
    e.reference||'-',
    e.notes||'-'
  ]);
  downloadCSV('expenses-report-'+new Date().toISOString().slice(0,10)+'.csv',
    ['Date','Category','Amount','Status','Payment Method','Reference','Notes'], rows);
}

function exportPNLCSV(){
  const {sales, expenses} = getFilteredData('pnl');
  
  const revenue = sales.reduce((sum, s) => sum + num(s.total), 0);
  const taxCollected = sales.reduce((sum, s) => sum + num(s.tax), 0);
  const discounts = sales.reduce((sum, s) => sum + num(s.discount), 0);
  const netRevenue = rnd(revenue - discounts);
  
  let cogs = 0;
  sales.forEach(s => {(s.items||[]).forEach(it => {const item = state.items.find(i => i.id === it.itemId); if(item) cogs += calcItem.totalCost(item) * num(it.qty);});});
  
  const grossProfit = rnd(netRevenue - cogs);
  const grossMargin = netRevenue ? rnd(grossProfit / netRevenue * 100) : 0;
  
  const opExpenses = expenses.reduce((sum, e) => sum + num(e.amount), 0);
  
  const labourCost = state.jobs
    .filter(j => {
      const d = j.completedAt || j.updatedAt || j.createdAt;
      const startDate = state.reportStartDate || '';
      const endDate = state.reportEndDate || '';
      if (startDate && new Date(d) < new Date(startDate)) return false;
      if (endDate && new Date(d) > new Date(endDate + 'T23:59:59')) return false;
      return true;
    })
    .reduce((sum, j) => sum + num(j.labourCharges?.total || 0), 0);
  
  const wastageCost = state.metalManagement.transactions
    .filter(t => {
      if (!state.reportStartDate && !state.reportEndDate) return t.type === 'WASTAGE';
      const d = t.date;
      if (state.reportStartDate && new Date(d) < new Date(state.reportStartDate)) return false;
      if (state.reportEndDate && new Date(d) > new Date(state.reportEndDate + 'T23:59:59')) return false;
      return t.type === 'WASTAGE';
    })
    .reduce((sum, t) => sum + num(t.value), 0);
  
  const directCosts = rnd(labourCost + wastageCost);
  const netProfit = rnd(grossProfit - opExpenses - directCosts);
  const netMargin = netRevenue ? rnd(netProfit / netRevenue * 100) : 0;
  
  const rows = [
    ['REVENUE',''],
    ['Gross Sales', money(revenue)],
    ['Less: Discounts', money(discounts)],
    ['Net Revenue', money(netRevenue)],
    ['Tax Collected ('+state.settings.taxLabel+')', money(taxCollected)],
    ['',''],
    ['COST OF GOODS SOLD',''],
    ['Cost of Items Sold', money(cogs)],
    ['',''],
    ['GROSS PROFIT',''],
    ['Net Revenue', money(netRevenue)],
    ['Less: COGS', money(cogs)],
    ['Gross Profit', money(grossProfit)],
    ['Gross Margin', grossMargin+'%'],
    ['',''],
    ['OPERATING EXPENSES',''],
    ...Object.entries(expenses.reduce((acc,e)=>{acc[e.category]=(acc[e.category]||0)+num(e.amount);return acc;},{})).map(([c,v])=>[c, money(v)]),
    ['Total Operating Expenses', money(opExpenses)],
    ['',''],
    ['DIRECT COSTS',''],
    ['Karigar Labour', money(labourCost)],
    ['Metal Wastage', money(wastageCost)],
    ['Total Direct Costs', money(directCosts)],
    ['',''],
    ['NET PROFIT',''],
    ['Gross Profit', money(grossProfit)],
    ['Less: Operating Expenses', money(opExpenses)],
    ['Less: Direct Costs', money(directCosts)],
    ['Net Profit / (Loss)', money(netProfit)],
    ['Net Margin', netMargin+'%']
  ];
  downloadCSV('profit-loss-'+new Date().toISOString().slice(0,10)+'.csv',
    ['Item','Amount'], rows);
}

function exportCashCSV(){
  const {sales, expenses} = getFilteredData('cash');
  
  const cashInflows = [];
  sales.forEach(s => {(s.payments||[]).forEach(p => {if (['Cash','Card','UPI','Wallet'].includes(p.method)) {cashInflows.push({date:s.date,type:'Sale',ref:s.invoice,party:s.customerName||s.customer||'Walk-in',method:p.method,amount:num(p.amount)});} });});
  
  const cashOutflows = expenses
    .filter(e => ['Cash','Card','UPI','Wallet','Bank Transfer','Cheque'].includes(e.paymentMethod))
    .map(e => ({date:e.date,type:'Expense',ref:e.reference||'EXP',party:e.category,method:e.paymentMethod,amount:num(e.amount)}));
  
  const supplierPayments = state.metalManagement.transactions
    .filter(t => t.type === 'PURCHASE')
    .map(t => ({date:t.date,type:'Purchase',ref:t.reference,party:t.karigar||'Supplier',method:'Bank Transfer',amount:num(t.value)}));
  
  const karigarPayments = state.karigars
    .filter(k => num(k.advance || 0) > 0)
    .map(k => ({date:k.updatedAt||k.createdAt,type:'Labour Advance',ref:'ADV',party:k.name,method:'Cash',amount:num(k.advance)}));
  
  const allInflows = [...cashInflows];
  const allOutflows = [...cashOutflows, ...supplierPayments, ...karigarPayments];
  
  const rows = [
    ...allInflows.sort((a,b)=>new Date(b.date)-new Date(a.date)).map(x=>[fmtDate(x.date),x.type,x.ref,x.party,x.method,num(x.amount).toFixed(2)]),
    ['','','','','',''],
    ...allOutflows.sort((a,b)=>new Date(b.date)-new Date(a.date)).map(x=>[fmtDate(x.date),x.type,x.ref,x.party,x.method,num(x.amount).toFixed(2)])
  ];
  downloadCSV('cash-report-'+new Date().toISOString().slice(0,10)+'.csv',
    ['Date','Type','Reference','Party','Method','Amount'], rows);
}

function exportSalesPDF(){
  const data = getFilteredData('sales');
  const filterCustomer = state.reportFilterCustomer || 'all';
  let sales = data;
  if (filterCustomer !== 'all') sales = sales.filter(s => s.customerId === filterCustomer);
  
  const totalSales = sales.reduce((sum, s) => sum + num(s.total), 0);
  const totalTax = sales.reduce((sum, s) => sum + num(s.tax), 0);
  const totalDiscount = sales.reduce((sum, s) => sum + num(s.discount), 0);
  const totalItems = sales.reduce((sum, s) => sum + (s.items||[]).reduce((si, it) => si + num(it.qty), 0), 0);
  
  const detailRows = sales.map(s=>`<tr><td class="mono">${fmtDate(s.date)}</td><td><code class="mono">${esc(s.invoice)}</code></td><td>${esc(s.customerName||s.customer||'Walk-in')}</td><td class="mono align-right">${(s.items||[]).reduce((sum,it)=>sum+num(it.qty),0)}</td><td class="mono align-right">${money(s.subtotal)}</td><td class="mono align-right">${money(s.discount)}</td><td class="mono align-right">${money(s.tax)}</td><td class="mono align-right"><strong>${money(s.total)}</strong></td><td>${(s.payments||[]).map(p=>`${esc(p.method)} ${money(p.amount)}`).join('<br>')}</td></tr>`).join('');
  
  const html = generatePDFContent('Sales Report', `Period: ${state.reportStartDate||'Start'} to ${state.reportEndDate||'End'}`, [
    {title: 'Summary', html: `<table><tr><th>Metric</th><th class="align-right mono">Value</th></tr><tr><td>Total Sales</td><td class="align-right mono">${money(totalSales)}</td></tr><tr><td>Invoices</td><td class="align-right mono">${sales.length}</td></tr><tr><td>Items Sold</td><td class="align-right mono">${totalItems}</td></tr><tr><td>Total Discount</td><td class="align-right mono">${money(totalDiscount)}</td></tr><tr><td>Total Tax</td><td class="align-right mono">${money(totalTax)}</td></tr></table>`},
    {title: 'Sales Detail', html: `<table><thead><tr><th>Date</th><th>Invoice</th><th>Customer</th><th class="align-right mono">Items</th><th class="align-right mono">Subtotal</th><th class="align-right mono">Discount</th><th class="align-right mono">Tax</th><th class="align-right mono">Total</th><th>Payments</th></tr></thead><tbody>${detailRows||'<tr><td colspan="9" class="align-center">No sales</td></tr>'}</tbody></table>`}
  ]);
  download('sales-report-'+new Date().toISOString().slice(0,10)+'.html', html, 'text/html');
}

function exportPurchasesPDF(){
  const data = getFilteredData('purchases');
  const filterSupplier = state.reportFilterSupplier || 'all';
  let purchases = data;
  if (filterSupplier !== 'all') purchases = purchases.filter(t => t.karigar === filterSupplier);
  
  const totalValue = purchases.reduce((sum, t) => sum + num(t.value), 0);
  const totalWeight = purchases.reduce((sum, t) => sum + num(t.weight), 0);
  
  const detailRows = purchases.map(t=>`<tr><td class="mono">${esc(t.date||'')}</td><td>${esc(lt(typeInfo.label||t.type))}</td><td>${esc(t.metal)}</td><td class="mono">${esc(t.purity)}</td><td class="mono align-right">${num(t.weight).toFixed(3)}</td><td class="mono align-right">${money(t.rate)}</td><td class="mono align-right">${money(t.value)}</td><td>${esc(t.karigar||'-')}</td><td><code class="mono">${esc(t.reference||'-')}</code></td><td>${esc(t.notes||'-')}</td></tr>`).join('');
  
  const html = generatePDFContent('Purchase Report', `Period: ${state.reportStartDate||'Start'} to ${state.reportEndDate||'End'}`, [
    {title: 'Summary', html: `<table><tr><th>Metric</th><th class="align-right mono">Value</th></tr><tr><td>Total Purchases</td><td class="align-right mono">${money(totalValue)}</td></tr><tr><td>Transactions</td><td class="align-right mono">${purchases.length}</td></tr><tr><td>Total Weight</td><td class="align-right mono">${totalWeight.toFixed(3)} g</td></tr><tr><td>Avg Rate/g</td><td class="align-right mono">${totalWeight?money(rnd(totalValue/totalWeight)):'-'}</td></tr></table>`},
    {title: 'Purchase Detail', html: `<table><thead><tr><th>Date</th><th>Type</th><th>Metal</th><th>Purity</th><th class="align-right mono">Weight (g)</th><th class="align-right mono">Rate/g</th><th class="align-right mono">Value</th><th>Supplier</th><th>Reference</th><th>Notes</th></tr></thead><tbody>${detailRows||'<tr><td colspan="10" class="align-center">No purchases</td></tr>'}</tbody></table>`}
  ]);
  download('purchase-report-'+new Date().toISOString().slice(0,10)+'.html', html, 'text/html');
}

function exportStockPDF(){
  const items = getFilteredData('stock');
  const filterCategory = state.reportFilterCategory || 'all';
  const filterMetal = state.reportFilterMetal || 'all';
  let list = items;
  if (filterCategory !== 'all') list = list.filter(i => i.category === filterCategory);
  if (filterMetal !== 'all') list = list.filter(i => (i.metalType||i.metal) === filterMetal);
  
  const totalItems = list.length;
  const totalWeight = list.reduce((sum, i) => sum + num(i.netWeight || i.weight), 0);
  const totalCost = list.reduce((sum, i) => sum + num(calcItem.totalCost(i)), 0);
  const totalSelling = list.reduce((sum, i) => sum + num(i.sellingPrice), 0);
  
  const detailRows = list.map(i=>`<tr><td><code class="mono">${esc(i.sku)}</code></td><td>${esc(i.name)}</td><td>${esc(i.category)}</td><td>${esc(lt(i.metalType||i.metal))}</td><td class="mono">${esc(i.purity)}</td><td class="mono align-right">${num(i.netWeight||i.weight).toFixed(3)}</td><td class="mono align-right">${money(calcItem.totalCost(i))}</td><td class="mono align-right">${money(i.sellingPrice)}</td><td class="mono align-right">${num(i.marginPercent||0).toFixed(1)}%</td><td>${esc(i.location||'-')}</td></tr>`).join('');
  
  const html = generatePDFContent('Stock Valuation Report', `As of ${fmtDate()}`, [
    {title: 'Summary', html: `<table><tr><th>Metric</th><th class="align-right mono">Value</th></tr><tr><td>Total Items</td><td class="align-right mono">${totalItems} pcs</td></tr><tr><td>Total Weight</td><td class="align-right mono">${totalWeight.toFixed(3)} g</td></tr><tr><td>Stock at Cost</td><td class="align-right mono">${money(totalCost)}</td></tr><tr><td>Stock at Selling</td><td class="align-right mono">${money(totalSelling)}</td></tr><tr><td>Potential Profit</td><td class="align-right mono">${money(rnd(totalSelling-totalCost))}</td></tr></table>`},
    {title: 'Stock Detail', html: `<table><thead><tr><th>SKU</th><th>Name</th><th>Category</th><th>Metal</th><th>Purity</th><th class="align-right mono">Net (g)</th><th class="align-right mono">Cost</th><th class="align-right mono">Selling</th><th class="align-right mono">Margin %</th><th>Location</th></tr></thead><tbody>${detailRows||'<tr><td colspan="10" class="align-center">No stock</td></tr>'}</tbody></table>`}
  ]);
  download('stock-valuation-'+new Date().toISOString().slice(0,10)+'.html', html, 'text/html');
}

function exportMetalBalancesPDF(){
  const txns = getFilteredData('metalbalances');
  const filterCategory = state.reportFilterCategory || 'all';
  let list = txns;
  if (filterCategory !== 'all') list = list.filter(t => t.type === filterCategory);
  const balances = getAllMetalBalances();
  
  const goldBalances = Object.values(balances).filter(b => b.metal === 'Gold');
  const silverBalances = Object.values(balances).filter(b => b.metal === 'Silver');
  const totalGold = goldBalances.reduce((s, b) => s + b.balance, 0);
  const totalSilver = silverBalances.reduce((s, b) => s + b.balance, 0);
  const goldValue = rnd(totalGold * num(state.rates.gold));
  const silverValue = rnd(totalSilver * num(state.rates.silver));
  
  const goldRows = goldBalances.map(b=>{
    const inW = txns.filter(t=>t.metal==='Gold'&&t.purity===b.purity&&['PURCHASE','RETURN','RECEIPT','OPENING_BALANCE'].includes(t.type)).reduce((s,t)=>s+num(t.weight),0);
    const outW = txns.filter(t=>t.metal==='Gold'&&t.purity===b.purity&&['ISSUE','WASTAGE','SALE'].includes(t.type)).reduce((s,t)=>s+num(t.weight),0);
    return `<tr><td class="mono">${esc(b.purity)}</td><td class="mono align-right">${b.opening.toFixed(3)}</td><td class="mono align-right text-success">+${inW.toFixed(3)}</td><td class="mono align-right text-danger">-${outW.toFixed(3)}</td><td class="mono align-right"><strong>${b.balance.toFixed(3)}</strong></td><td class="mono align-right">${money(num(state.rates.gold))}</td><td class="mono align-right">${money(rnd(b.balance*num(state.rates.gold)))}</td></tr>`;
  }).join('');
  
  const silverRows = silverBalances.map(b=>{
    const inW = txns.filter(t=>t.metal==='Silver'&&t.purity===b.purity&&['PURCHASE','RETURN','RECEIPT','OPENING_BALANCE'].includes(t.type)).reduce((s,t)=>s+num(t.weight),0);
    const outW = txns.filter(t=>t.metal==='Silver'&&t.purity===b.purity&&['ISSUE','WASTAGE','SALE'].includes(t.type)).reduce((s,t)=>s+num(t.weight),0);
    return `<tr><td class="mono">${esc(b.purity)}</td><td class="mono align-right">${b.opening.toFixed(3)}</td><td class="mono align-right text-success">+${inW.toFixed(3)}</td><td class="mono align-right text-danger">-${outW.toFixed(3)}</td><td class="mono align-right"><strong>${b.balance.toFixed(3)}</strong></td><td class="mono align-right">${money(num(state.rates.silver))}</td><td class="mono align-right">${money(rnd(b.balance*num(state.rates.silver)))}</td></tr>`;
  }).join('');
  
  const html = generatePDFContent('Gold/Silver Balances Report', `Period: ${state.reportStartDate||'Start'} to ${state.reportEndDate||'End'}`, [
    {title: 'Summary', html: `<table><tr><th>Metal</th><th class="align-right mono">Balance (g)</th><th class="align-right mono">Rate/g</th><th class="align-right mono">Value</th></tr><tr><td>Gold</td><td class="align-right mono">${totalGold.toFixed(3)}</td><td class="align-right mono">${money(num(state.rates.gold))}</td><td class="align-right mono">${money(goldValue)}</td></tr><tr><td>Silver</td><td class="align-right mono">${totalSilver.toFixed(3)}</td><td class="align-right mono">${money(num(state.rates.silver))}</td><td class="align-right mono">${money(silverValue)}</td></tr><tr><td><strong>Combined</strong></td><td></td><td></td><td class="align-right mono"><strong>${money(goldValue+silverValue)}</strong></td></tr></table>`},
    {title: 'Gold Balance by Purity', html: `<table><thead><tr><th>Purity</th><th class="align-right mono">Opening</th><th class="align-right mono">In</th><th class="align-right mono">Out</th><th class="align-right mono">Current</th><th class="align-right mono">Rate/g</th><th class="align-right mono">Value</th></tr></thead><tbody>${goldRows||'<tr><td colspan="7" class="align-center">No gold balances</td></tr>'}</tbody></table>`},
    {title: 'Silver Balance by Purity', html: `<table><thead><tr><th>Purity</th><th class="align-right mono">Opening</th><th class="align-right mono">In</th><th class="align-right mono">Out</th><th class="align-right mono">Current</th><th class="align-right mono">Rate/g</th><th class="align-right mono">Value</th></tr></thead><tbody>${silverRows||'<tr><td colspan="7" class="align-center">No silver balances</td></tr>'}</tbody></table>`}
  ]);
  download('metal-balances-'+new Date().toISOString().slice(0,10)+'.html', html, 'text/html');
}

function exportKarigarPDF(){
  const karigars = state.karigars.map(k => {
    const jobs = getKarigarJobs(k.id).map(j => { ensureJobShape(j); recalcJobFinancials(j); return j; });
    const issued = jobs.reduce((s, j) => s + getJobIssuedWeight(j), 0);
    const returned = jobs.reduce((s, j) => s + getJobReturnedWeight(j), 0);
    const net = rnd(Math.max(0, issued - returned));
    const wastage = jobs.reduce((s, j) => s + num(j.wastageActual || 0), 0);
    const labour = jobs.reduce((s, j) => s + num(j.labourCharges?.total || 0), 0);
    const advance = num(k.advance || 0);
    const balance = rnd(labour - advance);
    return {karigar: k, jobs, issued, returned, net, wastage, labour, advance, balance};
  });
  
  const totalIssued = karigars.reduce((s, k) => s + k.issued, 0);
  const totalReturned = karigars.reduce((s, k) => s + k.returned, 0);
  const totalNet = karigars.reduce((s, k) => s + k.net, 0);
  const totalWastage = karigars.reduce((s, k) => s + k.wastage, 0);
  const totalLabour = karigars.reduce((s, k) => s + k.labour, 0);
  const totalAdvance = karigars.reduce((s, k) => s + k.advance, 0);
  const totalOutstanding = karigars.reduce((s, k) => s + k.balance, 0);
  
  const rows = karigars.map(k=>`<tr><td><strong>${esc(k.karigar.name)}</strong></td><td>${esc((k.karigar.specialties||[]).join(', ')||'-')}</td><td class="mono align-right">${money(num(k.karigar.ratePerGram))}</td><td class="mono align-right">${k.issued.toFixed(3)}</td><td class="mono align-right">${k.returned.toFixed(3)}</td><td class="mono align-right"><strong>${k.net.toFixed(3)}</strong></td><td class="mono align-right">${k.wastage.toFixed(3)}</td><td class="mono align-right">${money(k.labour)}</td><td class="mono align-right">${money(k.advance)}</td><td class="mono align-right ${k.balance<0?'text-danger':''}"><strong>${money(k.balance)}</strong></td></tr>`).join('');
  
  const html = generatePDFContent('Karigar Outstanding Report', `Period: ${state.reportStartDate||'Start'} to ${state.reportEndDate||'End'}`, [
    {title: 'Summary', html: `<table><tr><th>Metric</th><th class="align-right mono">Value</th></tr><tr><td>Total Metal Issued</td><td class="align-right mono">${totalIssued.toFixed(3)} g</td></tr><tr><td>Total Returned</td><td class="align-right mono">${totalReturned.toFixed(3)} g</td></tr><tr><td>Net Outstanding</td><td class="align-right mono">${totalNet.toFixed(3)} g</td></tr><tr><td>Total Wastage</td><td class="align-right mono">${totalWastage.toFixed(3)} g</td></tr><tr><td>Total Labour Earned</td><td class="align-right mono">${money(totalLabour)}</td></tr><tr><td>Total Advances</td><td class="align-right mono">${money(totalAdvance)}</td></tr><tr><td>Labour Outstanding</td><td class="align-right mono">${money(totalOutstanding)}</td></tr></table>`},
    {title: 'Karigar Detail', html: `<table><thead><tr><th>Karigar</th><th>Specialties</th><th class="align-right mono">Rate/g</th><th class="align-right mono">Issued (g)</th><th class="align-right mono">Returned (g)</th><th class="align-right mono">Net (g)</th><th class="align-right mono">Wastage (g)</th><th class="align-right mono">Labour Earned</th><th class="align-right mono">Advance</th><th class="align-right mono">Outstanding</th></tr></thead><tbody>${rows||'<tr><td colspan="11" class="align-center">No karigars</td></tr>'}</tbody></table>`}
  ]);
  download('karigar-outstanding-'+new Date().toISOString().slice(0,10)+'.html', html, 'text/html');
}

function exportCustomersPDF(){
  const customers = state.customers.map(c => {
    const sales = state.sales.filter(s => s.customerId === c.id);
    const totalSales = sales.reduce((sum, s) => sum + num(s.total), 0);
    const totalPaid = sales.reduce((sum, s) => sum + (s.payments||[]).reduce((ps, p) => ps + num(p.amount), 0), 0);
    const balance = rnd(num(c.balance || 0) + totalSales - totalPaid);
    const creditLimit = num(c.creditLimit || 0);
    const utilization = creditLimit ? rnd(balance / creditLimit * 100) : 0;
    return {customer: c, totalSales, totalPaid, balance, creditLimit, utilization};
  }).filter(c => c.totalSales > 0 || num(c.customer.balance || 0) !== 0 || num(c.customer.creditLimit || 0) > 0);
  
  const totalReceivable = customers.reduce((s, c) => s + Math.max(0, c.balance), 0);
  const totalCreditLimit = customers.reduce((s, c) => s + c.creditLimit, 0);
  const overdueCustomers = customers.filter(c => c.balance > c.creditLimit && c.creditLimit > 0).length;
  
  const rows = customers.map(c=>`<tr><td><strong>${esc(c.customer.name)}</strong></td><td>${esc(c.customer.phone||'-')}</td><td class="mono align-right">${money(c.totalSales)}</td><td class="mono align-right">${money(c.totalPaid)}</td><td class="mono align-right ${c.balance<0?'text-success':(c.balance>c.creditLimit&&c.creditLimit>0?'text-danger':'')}"><strong>${money(c.balance)}</strong></td><td class="mono align-right">${money(c.creditLimit)}</td><td class="mono align-right">${c.utilization.toFixed(1)}%</td><td>${c.balance>c.creditLimit&&c.creditLimit>0?'Over Limit':c.balance<0?'Credit':'Active'}</td></tr>`).join('');
  
  const html = generatePDFContent('Customer Balances Report', `Period: ${state.reportStartDate||'Start'} to ${state.reportEndDate||'End'}`, [
    {title: 'Summary', html: `<table><tr><th>Metric</th><th class="align-right mono">Value</th></tr><tr><td>Total Receivables</td><td class="align-right mono">${money(totalReceivable)}</td></tr><tr><td>Total Credit Limits</td><td class="align-right mono">${money(totalCreditLimit)}</td></tr><tr><td>Overdue Accounts</td><td class="align-right mono">${overdueCustomers}</td></tr><tr><td>Customers with Activity</td><td class="align-right mono">${customers.length}</td></tr></table>`},
    {title: 'Customer Detail', html: `<table><thead><tr><th>Customer</th><th>Phone</th><th class="align-right mono">Sales</th><th class="align-right mono">Paid</th><th class="align-right mono">Balance</th><th class="align-right mono">Credit Limit</th><th class="align-right mono">Utilization %</th><th>Status</th></tr></thead><tbody>${rows||'<tr><td colspan="8" class="align-center">No customer activity</td></tr>'}</tbody></table>`}
  ]);
  download('customer-balances-'+new Date().toISOString().slice(0,10)+'.html', html, 'text/html');
}

function exportSuppliersPDF(){
  const suppliers = state.suppliers.map(s => {
    const purchases = state.metalManagement.transactions.filter(t => t.type === 'PURCHASE' && t.karigar === s.name);
    const totalPurchases = purchases.reduce((sum, t) => sum + num(t.value), 0);
    const totalWeight = purchases.reduce((sum, t) => sum + num(t.weight), 0);
    const balance = num(s.balance || 0);
    return {supplier: s, totalPurchases, totalWeight, balance};
  }).filter(s => s.totalPurchases > 0 || num(s.supplier.balance || 0) !== 0 || num(s.supplier.totalAmount || 0) > 0);
  
  const totalPayable = suppliers.reduce((s, sup) => s + Math.max(0, sup.balance), 0);
  const totalPurchaseValue = suppliers.reduce((s, sup) => s + sup.totalPurchases, 0);
  
  const rows = suppliers.map(s=>`<tr><td><strong>${esc(s.supplier.name)}</strong></td><td>${esc(s.supplier.contactPerson||'-')}</td><td class="mono align-right">${money(s.totalPurchases)}</td><td class="mono align-right">${s.totalWeight.toFixed(3)}</td><td class="mono align-right ${s.balance>0?'text-danger':s.balance<0?'text-success':''}"><strong>${money(s.balance)}</strong></td><td>${esc(s.supplier.paymentTerms||'-')}</td><td>${s.balance>0?'Payable':s.balance<0?'Advance':'Settled'}</td></tr>`).join('');
  
  const html = generatePDFContent('Supplier Balances Report', `Period: ${state.reportStartDate||'Start'} to ${state.reportEndDate||'End'}`, [
    {title: 'Summary', html: `<table><tr><th>Metric</th><th class="align-right mono">Value</th></tr><tr><td>Total Payables</td><td class="align-right mono">${money(totalPayable)}</td></tr><tr><td>Period Purchases</td><td class="align-right mono">${money(totalPurchaseValue)}</td></tr><tr><td>Suppliers with Balance</td><td class="align-right mono">${suppliers.filter(s=>s.balance!==0).length}</td></tr></table>`},
    {title: 'Supplier Detail', html: `<table><thead><tr><th>Supplier</th><th>Contact</th><th class="align-right mono">Purchases</th><th class="align-right mono">Weight (g)</th><th class="align-right mono">Balance</th><th>Payment Terms</th><th>Status</th></tr></thead><tbody>${rows||'<tr><td colspan="7" class="align-center">No supplier activity</td></tr>'}</tbody></table>`}
  ]);
  download('supplier-balances-'+new Date().toISOString().slice(0,10)+'.html', html, 'text/html');
}

function exportARAgingPDF(){
  const asOf = state.reportEndDate || new Date().toISOString().slice(0, 10);
  const customers = state.customers || [];
  const buckets = [
    { label: t('Current (0-30)'), min: 0, max: 30, total: 0, count: 0 },
    { label: t('31-60 days'), min: 31, max: 60, total: 0, count: 0 },
    { label: t('61-90 days'), min: 61, max: 90, total: 0, count: 0 },
    { label: t('90+ days'), min: 91, max: 999999, total: 0, count: 0 }
  ];
  const rows = [];
  let grandTotal = 0;
  for (const c of customers) {
    const balance = num(c.balance || 0);
    if (balance <= 0) continue;
    grandTotal += balance;
    const daysOld = Math.max(0, Math.floor((new Date(asOf) - new Date(c.createdAt || asOf)) / (1000 * 60 * 60 * 24)));
    let bucketIdx = 3;
    if (daysOld <= 30) bucketIdx = 0;
    else if (daysOld <= 60) bucketIdx = 1;
    else if (daysOld <= 90) bucketIdx = 2;
    buckets[bucketIdx].total += balance;
    buckets[bucketIdx].count += 1;
    rows.push({ customer: c.name, phone: c.phone || '-', balance, daysOld, bucket: buckets[bucketIdx].label });
  }
  const bucketRows = buckets.map(b => '<tr><td>' + esc(b.label) + '</td><td class="mono align-right">' + b.count + '</td><td class="mono align-right">' + money(b.total) + '</td></tr>').join('');
  const customerRows = rows.map(r => '<tr><td><strong>' + esc(r.customer) + '</strong></td><td>' + esc(r.phone) + '</td><td class="mono align-right">' + r.daysOld + '</td><td>' + esc(r.bucket) + '</td><td class="mono align-right">' + money(r.balance) + '</td></tr>').join('');
  const html = generatePDFContent('AR Aging Report', `As of ${fmtDate(asOf)}`, [
    {title: 'Summary', html: `<table><tr><th>Metric</th><th class="align-right mono">Value</th></tr><tr><td>Total Receivables</td><td class="align-right mono">${money(grandTotal)}</td></tr><tr><td>Current (0-30 days)</td><td class="align-right mono">${money(buckets[0].total)}</td></tr><tr><td>31-60 days</td><td class="align-right mono">${money(buckets[1].total)}</td></tr><tr><td>61-90 days</td><td class="align-right mono">${money(buckets[2].total)}</td></tr><tr><td>90+ days</td><td class="align-right mono">${money(buckets[3].total)}</td></tr></table>`},
    {title: 'Aging Buckets', html: `<table><thead><tr><th>Bucket</th><th class="align-right mono">Accounts</th><th class="align-right mono">Amount</th></tr></thead><tbody>${bucketRows}</tbody></table>`},
    {title: 'Customer Detail', html: `<table><thead><tr><th>Customer</th><th>Phone</th><th class="align-right mono">Days Old</th><th>Bucket</th><th class="align-right mono">Balance</th></tr></thead><tbody>${customerRows||'<tr><td colspan="5" class="align-center">No receivables</td></tr>'}</tbody></table>`}
  ]);
  download('ar-aging-'+new Date().toISOString().slice(0,10)+'.html', html, 'text/html');
}

function exportAPAgingPDF(){
  const asOf = state.reportEndDate || new Date().toISOString().slice(0, 10);
  const suppliers = state.suppliers || [];
  const buckets = [
    { label: t('Current (0-30)'), min: 0, max: 30, total: 0, count: 0 },
    { label: t('31-60 days'), min: 31, max: 60, total: 0, count: 0 },
    { label: t('61-90 days'), min: 61, max: 90, total: 0, count: 0 },
    { label: t('90+ days'), min: 91, max: 999999, total: 0, count: 0 }
  ];
  const rows = [];
  let grandTotal = 0;
  for (const s of suppliers) {
    const balance = num(s.balance || 0);
    if (balance <= 0) continue;
    grandTotal += balance;
    const daysOld = Math.max(0, Math.floor((new Date(asOf) - new Date(s.createdAt || asOf)) / (1000 * 60 * 60 * 24)));
    let bucketIdx = 3;
    if (daysOld <= 30) bucketIdx = 0;
    else if (daysOld <= 60) bucketIdx = 1;
    else if (daysOld <= 90) bucketIdx = 2;
    buckets[bucketIdx].total += balance;
    buckets[bucketIdx].count += 1;
    rows.push({ supplier: s.name, contact: s.contactPerson || '-', balance, daysOld, bucket: buckets[bucketIdx].label });
  }
  const bucketRows = buckets.map(b => '<tr><td>' + esc(b.label) + '</td><td class="mono align-right">' + b.count + '</td><td class="mono align-right">' + money(b.total) + '</td></tr>').join('');
  const supplierRows = rows.map(r => '<tr><td><strong>' + esc(r.supplier) + '</strong></td><td>' + esc(r.contact) + '</td><td class="mono align-right">' + r.daysOld + '</td><td>' + esc(r.bucket) + '</td><td class="mono align-right">' + money(r.balance) + '</td></tr>').join('');
  const html = generatePDFContent('AP Aging Report', `As of ${fmtDate(asOf)}`, [
    {title: 'Summary', html: `<table><tr><th>Metric</th><th class="align-right mono">Value</th></tr><tr><td>Total Payables</td><td class="align-right mono">${money(grandTotal)}</td></tr><tr><td>Current (0-30 days)</td><td class="align-right mono">${money(buckets[0].total)}</td></tr><tr><td>31-60 days</td><td class="align-right mono">${money(buckets[1].total)}</td></tr><tr><td>61-90 days</td><td class="align-right mono">${money(buckets[2].total)}</td></tr><tr><td>90+ days</td><td class="align-right mono">${money(buckets[3].total)}</td></tr></table>`},
    {title: 'Aging Buckets', html: `<table><thead><tr><th>Bucket</th><th class="align-right mono">Accounts</th><th class="align-right mono">Amount</th></tr></thead><tbody>${bucketRows}</tbody></table>`},
    {title: 'Supplier Detail', html: `<table><thead><tr><th>Supplier</th><th>Contact</th><th class="align-right mono">Days Old</th><th>Bucket</th><th class="align-right mono">Balance</th></tr></thead><tbody>${supplierRows||'<tr><td colspan="5" class="align-center">No payables</td></tr>'}</tbody></table>`}
  ]);
  download('ap-aging-'+new Date().toISOString().slice(0,10)+'.html', html, 'text/html');
}

function exportExpensesPDF(){
  const data = getFilteredData('expenses');
  const filterCategory = state.reportFilterCategory || 'all';
  let expenses = data;
  if (filterCategory !== 'all') expenses = expenses.filter(e => e.category === filterCategory);
  
  const totals = getExpenseTotals(state.reportStartDate, state.reportEndDate);
  const byStatus = {paid: 0, pending: 0, overdue: 0};
  expenses.forEach(e => { if (byStatus[e.status] !== undefined) byStatus[e.status] += num(e.amount); });
  
  const byCatRows = Object.entries(totals.byCat).sort((a,b)=>b[1]-a[1]).map(([c,v])=>`<tr><td>${esc(c)}</td><td class="mono align-right">${money(v)}</td><td class="mono align-right">${totals.total?rnd(v/totals.total*100):0}%</td><td class="mono align-right">${expenses.filter(e=>e.category===c).length}</td></tr>`).join('');
  
  const detailRows = expenses.map(e=>`<tr><td class="mono">${fmtDate(e.date)}</td><td>${esc(e.category)}</td><td class="mono align-right">${money(e.amount)}</td><td>${e.status==='paid'?'Paid':e.status==='pending'?'Pending':'Overdue'}</td><td>${esc(e.paymentMethod)}</td><td><code class="mono">${esc(e.reference||'-')}</code></td><td>${esc(e.notes||'-')}</td></tr>`).join('');
  
  const html = generatePDFContent('Expenses Report', `Period: ${state.reportStartDate||'Start'} to ${state.reportEndDate||'End'}`, [
    {title: 'Summary', html: `<table><tr><th>Metric</th><th class="align-right mono">Value</th></tr><tr><td>Total Expenses</td><td class="align-right mono">${money(totals.total)}</td></tr><tr><td>Paid</td><td class="align-right mono">${money(byStatus.paid)}</td></tr><tr><td>Pending</td><td class="align-right mono">${money(byStatus.pending)}</td></tr><tr><td>Overdue</td><td class="align-right mono">${money(byStatus.overdue)}</td></tr></table>`},
    {title: 'By Category', html: `<table><thead><tr><th>Category</th><th class="align-right mono">Amount</th><th class="align-right mono">%</th><th class="align-right mono">Count</th></tr></thead><tbody>${byCatRows||'<tr><td colspan="4" class="align-center">No expenses</td></tr>'}</tbody></table>`},
    {title: 'Expense Detail', html: `<table><thead><tr><th>Date</th><th>Category</th><th class="align-right mono">Amount</th><th>Status</th><th>Payment Method</th><th>Reference</th><th>Notes</th></tr></thead><tbody>${detailRows||'<tr><td colspan="7" class="align-center">No expenses</td></tr>'}</tbody></table>`}
  ]);
  download('expenses-report-'+new Date().toISOString().slice(0,10)+'.html', html, 'text/html');
}

function exportPnlPDF(){
  const {sales, expenses} = getFilteredData('pnl');
  
  const revenue = sales.reduce((sum, s) => sum + num(s.total), 0);
  const taxCollected = sales.reduce((sum, s) => sum + num(s.tax), 0);
  const discounts = sales.reduce((sum, s) => sum + num(s.discount), 0);
  const netRevenue = rnd(revenue - discounts);
  
  let cogs = 0;
  sales.forEach(s => {(s.items||[]).forEach(it => {const item = state.items.find(i => i.id === it.itemId); if(item) cogs += calcItem.totalCost(item) * num(it.qty);});});
  
  const grossProfit = rnd(netRevenue - cogs);
  const grossMargin = netRevenue ? rnd(grossProfit / netRevenue * 100) : 0;
  
  const opExpenses = expenses.reduce((sum, e) => sum + num(e.amount), 0);
  const expensesByCat = {};
  expenses.forEach(e => { expensesByCat[e.category] = (expensesByCat[e.category] || 0) + num(e.amount); });
  
  const labourCost = state.jobs
    .filter(j => {
      const d = j.completedAt || j.updatedAt || j.createdAt;
      const startDate = state.reportStartDate || '';
      const endDate = state.reportEndDate || '';
      if (startDate && new Date(d) < new Date(startDate)) return false;
      if (endDate && new Date(d) > new Date(endDate + 'T23:59:59')) return false;
      return true;
    })
    .reduce((sum, j) => sum + num(j.labourCharges?.total || 0), 0);
  
  const wastageCost = state.metalManagement.transactions
    .filter(t => {
      if (!state.reportStartDate && !state.reportEndDate) return t.type === 'WASTAGE';
      const d = t.date;
      if (state.reportStartDate && new Date(d) < new Date(state.reportStartDate)) return false;
      if (state.reportEndDate && new Date(d) > new Date(state.reportEndDate + 'T23:59:59')) return false;
      return t.type === 'WASTAGE';
    })
    .reduce((sum, t) => sum + num(t.value), 0);
  
  const directCosts = rnd(labourCost + wastageCost);
  const netProfit = rnd(grossProfit - opExpenses - directCosts);
  const netMargin = netRevenue ? rnd(netProfit / netRevenue * 100) : 0;
  
  const catRows = Object.entries(expensesByCat).map(([c,v])=>`<tr><td>${esc(c)}</td><td class="mono align-right">${money(v)}</td></tr>`).join('');
  
  const html = generatePDFContent('Profit & Loss Statement', `Period: ${state.reportStartDate||'Start'} to ${state.reportEndDate||'End'}`, [
    {title: 'Revenue', html: `<table><tr><th>Item</th><th class="align-right mono">Amount</th></tr><tr><td>Gross Sales</td><td class="align-right mono">${money(revenue)}</td></tr><tr><td>Less: Discounts</td><td class="align-right mono">${money(discounts)}</td></tr><tr><td><strong>Net Revenue</strong></td><td class="align-right mono"><strong>${money(netRevenue)}</strong></td></tr><tr><td>Tax Collected (${state.settings.taxLabel})</td><td class="align-right mono">${money(taxCollected)}</td></tr></table>`},
    {title: 'Cost of Goods Sold', html: `<table><tr><th>Item</th><th class="align-right mono">Amount</th></tr><tr><td>Cost of Items Sold</td><td class="align-right mono">${money(cogs)}</td></tr></table>`},
    {title: 'Gross Profit', html: `<table><tr><th>Item</th><th class="align-right mono">Amount</th></tr><tr><td>Net Revenue</td><td class="align-right mono">${money(netRevenue)}</td></tr><tr><td>Less: COGS</td><td class="align-right mono">${money(cogs)}</td></tr><tr><td><strong>Gross Profit</strong></td><td class="align-right mono"><strong>${money(grossProfit)}</strong></td></tr><tr><td>Gross Margin</td><td class="align-right mono">${grossMargin}%</td></tr></table>`},
    {title: 'Operating Expenses', html: `<table><tr><th>Category</th><th class="align-right mono">Amount</th></tr>${catRows}<tr style="border-top:2px solid #333"><td><strong>Total Operating Expenses</strong></td><td class="align-right mono"><strong>${money(opExpenses)}</strong></td></tr></table>`},
    {title: 'Direct Costs', html: `<table><tr><th>Item</th><th class="align-right mono">Amount</th></tr><tr><td>Karigar Labour</td><td class="align-right mono">${money(labourCost)}</td></tr><tr><td>Metal Wastage</td><td class="align-right mono">${money(wastageCost)}</td></tr><tr style="border-top:2px solid #333"><td><strong>Total Direct Costs</strong></td><td class="align-right mono"><strong>${money(directCosts)}</strong></td></tr></table>`},
    {title: 'Net Profit', html: `<table><tr><th>Item</th><th class="align-right mono">Amount</th></tr><tr><td>Gross Profit</td><td class="align-right mono">${money(grossProfit)}</td></tr><tr><td>Less: Operating Expenses</td><td class="align-right mono">${money(opExpenses)}</td></tr><tr><td>Less: Direct Costs</td><td class="align-right mono">${money(directCosts)}</td></tr><tr style="border-top:2px solid #333"><td><strong>Net Profit / (Loss)</strong></td><td class="align-right mono ${netProfit>=0?'':'text-danger'}"><strong>${money(netProfit)}</strong></td></tr><tr><td>Net Margin</td><td class="align-right mono">${netMargin}%</td></tr></table>`}
  ]);
  download('profit-loss-'+new Date().toISOString().slice(0,10)+'.html', html, 'text/html');
}

function exportCashPDF(){
  const {sales, expenses} = getFilteredData('cash');
  
  const cashInflows = [];
  sales.forEach(s => {(s.payments||[]).forEach(p => {if (['Cash','Card','UPI','Wallet'].includes(p.method)) {cashInflows.push({date:s.date,type:'Sale',ref:s.invoice,party:s.customerName||s.customer||'Walk-in',method:p.method,amount:num(p.amount)});} });});
  
  const cashOutflows = expenses
    .filter(e => ['Cash','Card','UPI','Wallet','Bank Transfer','Cheque'].includes(e.paymentMethod))
    .map(e => ({date:e.date,type:'Expense',ref:e.reference||'EXP',party:e.category,method:e.paymentMethod,amount:num(e.amount)}));
  
  const supplierPayments = state.metalManagement.transactions
    .filter(t => t.type === 'PURCHASE')
    .map(t => ({date:t.date,type:'Purchase',ref:t.reference,party:t.karigar||'Supplier',method:'Bank Transfer',amount:num(t.value)}));
  
  const karigarPayments = state.karigars
    .filter(k => num(k.advance || 0) > 0)
    .map(k => ({date:k.updatedAt||k.createdAt,type:'Labour Advance',ref:'ADV',party:k.name,method:'Cash',amount:num(k.advance)}));
  
  const allInflows = [...cashInflows];
  const allOutflows = [...cashOutflows, ...supplierPayments, ...karigarPayments];
  
  const totalIn = allInflows.reduce((s, x) => s + x.amount, 0);
  const totalOut = allOutflows.reduce((s, x) => s + x.amount, 0);
  const netCash = rnd(totalIn - totalOut);
  
  const inRows = allInflows.sort((a,b)=>new Date(b.date)-new Date(a.date)).map(x=>`<tr><td class="mono">${fmtDate(x.date)}</td><td>${esc(x.type)}</td><td><code class="mono">${esc(x.ref)}</code></td><td>${esc(x.party)}</td><td>${esc(x.method)}</td><td class="mono align-right">${money(x.amount)}</td></tr>`).join('');
  const outRows = allOutflows.sort((a,b)=>new Date(b.date)-new Date(a.date)).map(x=>`<tr><td class="mono">${fmtDate(x.date)}</td><td>${esc(x.type)}</td><td><code class="mono">${esc(x.ref)}</code></td><td>${esc(x.party)}</td><td>${esc(x.method)}</td><td class="mono align-right">${money(x.amount)}</td></tr>`).join('');
  
  const html = generatePDFContent('Daily Cash Report', `Period: ${state.reportStartDate||'Start'} to ${state.reportEndDate||'End'}`, [
    {title: 'Summary', html: `<table><tr><th>Metric</th><th class="align-right mono">Value</th></tr><tr><td>Total Inflows</td><td class="align-right mono">${money(totalIn)}</td></tr><tr><td>Total Outflows</td><td class="align-right mono">${money(totalOut)}</td></tr><tr><td><strong>Net Cash Flow</strong></td><td class="align-right mono ${netCash>=0?'':'text-danger'}"><strong>${money(netCash)}</strong></td></tr></table>`},
    {title: 'Cash Inflows', html: `<table><thead><tr><th>Date</th><th>Type</th><th>Reference</th><th>Party</th><th>Method</th><th class="align-right mono">Amount</th></tr></thead><tbody>${inRows||'<tr><td colspan="6" class="align-center">No inflows</td></tr>'}</tbody></table>`},
    {title: 'Cash Outflows', html: `<table><thead><tr><th>Date</th><th>Type</th><th>Reference</th><th>Party</th><th>Method</th><th class="align-right mono">Amount</th></tr></thead><tbody>${outRows||'<tr><td colspan="6" class="align-center">No outflows</td></tr>'}</tbody></table>`}
  ]);
  download('cash-report-'+new Date().toISOString().slice(0,10)+'.html', html, 'text/html');
}

function exportTrialBalancePDF(){
  const accounts = (state.accounting?.chartOfAccounts || []).slice();
  const debitTotal = rnd(accounts.filter(a => a.type === 'asset' || a.type === 'expense').reduce((s, a) => s + num(a.balance), 0));
  const creditTotal = rnd(accounts.filter(a => a.type === 'liability' || a.type === 'equity' || a.type === 'income').reduce((s, a) => s + num(a.balance), 0));
  const rows = accounts.map(a => {
    const isDebit = a.type === 'asset' || a.type === 'expense';
    return '<tr><td class="mono">' + esc(a.code) + '</td><td>' + esc(a.name) + '</td><td>' + t(a.type) + '</td><td class="mono align-right ' + (isDebit ? '' : '') + '">' + (isDebit ? money(num(a.balance)) : '-') + '</td><td class="mono align-right">' + (!isDebit ? money(num(a.balance)) : '-') + '</td></tr>';
  }).join('');
  const html = generatePDFContent('Trial Balance', `As of ${fmtDate()}`, [
    {title: 'Summary', html: `<table><tr><th>Metric</th><th class="align-right mono">Value</th></tr><tr><td>Total Debits</td><td class="align-right mono">${money(debitTotal)}</td></tr><tr><td>Total Credits</td><td class="align-right mono">${money(creditTotal)}</td></tr><tr><td><strong>Difference</strong></td><td class="align-right mono ${debitTotal===creditTotal?'':'text-danger'}"><strong>${money(Math.abs(debitTotal-creditTotal))}</strong></td></tr></table>`},
    {title: 'Trial Balance', html: `<table><thead><tr><th>Code</th><th>Account</th><th>Type</th><th class="align-right mono">Debit</th><th class="align-right mono">Credit</th></tr></thead><tbody>${rows||'<tr><td colspan="5" class="align-center">No accounts</td></tr>'}<tr style="border-top:2px solid #333"><td colspan="3"><strong>Totals</strong></td><td class="align-right mono"><strong>${money(debitTotal)}</strong></td><td class="align-right mono"><strong>${money(creditTotal)}</strong></td></tr></tbody></table>`}
  ]);
  download('trial-balance-'+new Date().toISOString().slice(0,10)+'.html', html, 'text/html');
}

function exportBalanceSheetPDF(){
  const accounts = (state.accounting?.chartOfAccounts || []).slice();
  const assets = accounts.filter(a => a.type === 'asset');
  const liabilities = accounts.filter(a => a.type === 'liability');
  const equity = accounts.filter(a => a.type === 'equity');
  const totalAssets = rnd(assets.reduce((s, a) => s + num(a.balance), 0));
  const totalLiabilities = rnd(liabilities.reduce((s, a) => s + num(a.balance), 0));
  const totalEquity = rnd(equity.reduce((s, a) => s + num(a.balance), 0));
  const totalLiabEquity = rnd(totalLiabilities + totalEquity);
  const assetRows = assets.map(a => '<tr><td>' + esc(a.code) + '</td><td>' + esc(a.name) + '</td><td class="mono align-right">' + money(num(a.balance)) + '</td></tr>').join('');
  const liabilityRows = liabilities.map(a => '<tr><td>' + esc(a.code) + '</td><td>' + esc(a.name) + '</td><td class="mono align-right">' + money(num(a.balance)) + '</td></tr>').join('');
  const equityRows = equity.map(a => '<tr><td>' + esc(a.code) + '</td><td>' + esc(a.name) + '</td><td class="mono align-right">' + money(num(a.balance)) + '</td></tr>').join('');
  const html = generatePDFContent('Balance Sheet', `As of ${fmtDate()}`, [
    {title: 'Assets', html: `<table><thead><tr><th>Code</th><th>Account</th><th class="align-right mono">Amount</th></tr></thead><tbody>${assetRows||'<tr><td colspan="3" class="align-center">No assets</td></tr>'}<tr style="border-top:2px solid #333"><td colspan="2"><strong>Total Assets</strong></td><td class="align-right mono"><strong>${money(totalAssets)}</strong></td></tr></tbody></table>`},
    {title: 'Liabilities', html: `<table><thead><tr><th>Code</th><th>Account</th><th class="align-right mono">Amount</th></tr></thead><tbody>${liabilityRows||'<tr><td colspan="3" class="align-center">No liabilities</td></tr>'}<tr style="border-top:2px solid #333"><td colspan="2"><strong>Total Liabilities</strong></td><td class="align-right mono"><strong>${money(totalLiabilities)}</strong></td></tr></tbody></table>`},
    {title: 'Equity', html: `<table><thead><tr><th>Code</th><th>Account</th><th class="align-right mono">Amount</th></tr></thead><tbody>${equityRows||'<tr><td colspan="3" class="align-center">No equity</td></tr>'}<tr style="border-top:2px solid #333"><td colspan="2"><strong>Total Equity</strong></td><td class="align-right mono"><strong>${money(totalEquity)}</strong></td></tr></tbody></table>`},
    {title: 'Balance Check', html: `<table><tr><th>Metric</th><th class="align-right mono">Value</th></tr><tr><td>Total Liabilities + Equity</td><td class="align-right mono">${money(totalLiabEquity)}</td></tr><tr><td><strong>Assets - (Liab + Equity)</strong></td><td class="align-right mono ${totalAssets===totalLiabEquity?'':'text-danger'}"><strong>${money(totalAssets-totalLiabEquity)}</strong></td></tr></table>`}
  ]);
  download('balance-sheet-'+new Date().toISOString().slice(0,10)+'.html', html, 'text/html');
}

function rateSyncCard(){
  const cfg=rateSyncSettings();
  return `<div class="card section" id="rateSyncCard"><div class="card-header"><h2 class="card-title">${t('Daily Rate Sync')}</h2></div><div class="card-body">
<form id="rateSyncForm" class="form">
${select('rateSyncEnabled','Auto Sync',[{value:'yes',label:t('Yes')},{value:'no',label:t('No')}],cfg.enabled?'yes':'no')}
${input('rateSyncUrl','Rate Source URL (JSON)','url',cfg.url,'placeholder="https://example.com/rates.json"')}
${input('rateSyncGoldPath','Gold Field Path','text',cfg.goldPath)}
${input('rateSyncSilverPath','Silver Field Path','text',cfg.silverPath)}
${select('rateSyncUnit','Source Unit',[{value:'tola',label:'Per Tola'},{value:'gram',label:'Per Gram'},{value:'10gram',label:'Per 10 Gram'}],cfg.unit)}
<div class="field-full" style="display:flex;gap:var(--space-2);flex-wrap:wrap"><button class="btn btn-champagne" type="submit">${t('Save')}</button><button class="btn btn-secondary" type="button" data-rate-sync>${icon('refresh')}<span>${t('Sync Now')}</span></button></div>
</form>
<p class="small muted" style="margin-top:var(--space-2)">${cfg.lastSync?`${t('Last sync')}: ${fmtDateTime(cfg.lastSync)} · ${esc(cfg.lastMessage||'')}`:t('No rate source configured. Enter a JSON endpoint you are licensed to use.')}</p>
</div></div>`;
}

function regionalProfileCard(){
  return `<div class="card section" id="regionalProfile"><div class="card-header"><h2 class="card-title">${t('Regional Profile')}</h2></div><div class="card-body"><div class="detail-grid">
<div><span class="muted">${t('Country')}</span><div><strong>${esc(t(countryProfile().name))}</strong></div></div>
<div><span class="muted">${t('Currency')}</span><div class="mono">${money(1234567.89)}</div></div>
<div><span class="muted">${t('Tax')}</span><div>${esc(t(state.settings.taxLabel))} ${num(state.settings.taxRate)}% ${state.settings.taxInclusive?`(${t('inclusive')})`:`(${t('exclusive')})`}</div></div>
<div><span class="muted">${t('Date Format')}</span><div class="mono">${esc(countryProfile().dateFormat)} · ${fmtDate(new Date())}</div></div>
<div><span class="muted">${t('Calendar')}</span><div>${state.settings.calendar==='bs'?t('Bikram Sambat (BS)'):state.settings.calendar==='both'?t('BS + AD'):t('Gregorian (AD)')}</div></div>
<div><span class="muted">${t('VAT / PAN Number')}</span><div class="mono">${esc(state.settings.vatNumber||'-')}</div></div>
<div><span class="muted">${t('Weight Unit')}</span><div>${esc(t(state.settings.weightUnit||countryProfile().weightUnit))}</div></div>
<div><span class="muted">${t('Fiscal Year')}</span><div>${esc(t(countryProfile().fiscalYearStart))}</div></div>
<div><span class="muted">${t('Dial Code')}</span><div class="mono">${esc(state.settings.dial||countryProfile().dial)}</div></div>
<div><span class="muted">${t('Language')}</span><div>${esc(LOCALES[getLanguage()]?.native||getLanguage())}</div></div>
</div></div></div>`;
}

function settings(){
  const isAdmin = window.RatnaOS?.auth?.hasPermission('settings:backup');
  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.settings[0]}</h1><p class="page-subtitle">${PAGE_TITLES.settings[1]}</p></div></div></div>
<div class="layout"><div><div class="card"><div class="card-header"><h2 class="card-title">${t('Shop Settings')}</h2></div><div class="card-body"><form id="settings" class="form">${input('shop',t('Shop Name'),'text',state.settings.shop)}${select('language',t('Language'),LANGUAGE_OPTIONS,state.settings.language||getLanguage())}${select('country',t('Country'),COUNTRY_OPTIONS,state.settings.country||getCountry())}${input('currency',t('Currency Code'),'text',state.settings.currency)}${input('taxRate',t('Tax Rate %'),'number',state.settings.taxRate,'min="0" step="0.01"')}${input('taxLabel',t('Tax Label'),'text',state.settings.taxLabel||'VAT')}${select('weightUnit',t('Weight Unit'),[{value:'gram',label:t('Gram (g)')},{value:'tola',label:t('Tola')},{value:'suki',label:t('Suki')},{value:'aana',label:t('Aana')},{value:'lal',label:t('Lal')},{value:'ratti',label:t('Ratti')}],state.settings.weightUnit||'gram')}${input('invoicePrefix',t('Invoice Prefix'),'text',state.settings.invoicePrefix||'INV')}<div class="field"><label class="field-label" for="taxInclusive">${t('Tax Inclusive Pricing')}</label><select class="field-select" id="taxInclusive" name="taxInclusive"><option value="yes" ${state.settings.taxInclusive?'selected':''}>${t('Yes')}</option><option value="no" ${state.settings.taxInclusive?'':'selected'}>${t('No')}</option></select></div>${input('dial',t('Country Dial Code'),'text',state.settings.dial||countryProfile().dial)}${input('vatNumber',t('VAT / PAN Number'),'text',state.settings.vatNumber||'')}${select('numeralStyle',t('Digits'),[{value:'devanagari',label:t('Devanagari (१२३)')},{value:'latin',label:t('Latin (123)')}],state.settings.numeralStyle||'devanagari')}${select('calendar',t('Calendar'),[{value:'bs',label:t('Bikram Sambat (BS)')},{value:'ad',label:t('Gregorian (AD)')},{value:'both',label:t('BS + AD')}],state.settings.calendar||countryProfile().calendar||'ad')}${input('helpEmail',t('Help Desk Email'),'email',state.settings.helpEmail||'')}${input('helpPhone',t('Help Desk Phone'),'tel',state.settings.helpPhone||'')}<div class="field-full"><button class="btn btn-champagne" type="submit">${t('Save Settings')}</button></div></form></div></div>
${regionalProfileCard()}
${rateSyncCard()}
${confirmationCard()}

${isAdmin ? `
<div class="card section"><div class="card-header"><h2 class="card-title">${t('Backup & Restore')}</h2></div><div class="card-body">
<div class="detail-grid">
<div><span class="muted">${t('Auto-Backup')}</span><div><span class="badge badge-completed">${t('Enabled (hourly)')}</span></div></div>
<div><span class="muted">${t('Max Backups')}</span><div class="mono">50</div></div>
<div><span class="muted">${t('Last Backup')}</span><div id="lastBackupTime" class="mono">${t('Checking...')}</div></div>
</div>
<div style="margin-top:16px;display:flex;gap:8px;flex-wrap:wrap">
<button class="btn btn-champagne" data-backup-create>${t('Create Backup Now')}</button>
<button class="btn btn-secondary" data-backup-list>${t('View Backups')}</button>
<button class="btn btn-outline-champagne" data-backup-export>${t('Export All Backups')}</button>
</div>
<div id="backupListModal" style="display:none;margin-top:16px"></div>
</div></div>
` : ''}
<div><div class="card"><div class="card-header"><h2 class="card-title">${t('About')}</h2></div><div class="card-body"><p style="font-family:'Playfair Display',serif;font-size:1.4rem;color:var(--gold-primary);margin:0 0 8px">RatnaOS</p><p class="muted">${t('Data stored securely in PostgreSQL. Changes are saved automatically to the backend.')}</p></div></div></div></div>`;
}

// Backup Management Functions
function showBackupList() {
  const container = document.getElementById('backupListModal');
  if (!container) return;
  const backups = window.RatnaOS.backup.list();
  if (!backups.length) {
    container.style.display = 'block';
    container.innerHTML = '<p class="muted">No backups found</p>';
    return;
  }
  container.style.display = 'block';
  container.innerHTML = `
    <h4 style="margin-bottom:12px">Available Backups (${backups.length})</h4>
    <div style="max-height:300px;overflow:auto">
      ${backups.map(b => `
        <div class="card" style="margin-bottom:8px;padding:12px;display:flex;justify-content:space-between;align-items:center">
          <div>
            <div class="mono">${esc(b.id)}</div>
            <div class="small muted">${fmtDateTime(b.timestamp)} · ${esc(b.type)} · ${(b.size/1024).toFixed(1)} KB</div>
          </div>
          <div style="display:flex;gap:4px">
            <button class="btn btn-secondary btn-sm" data-backup-restore="${esc(b.id)}">Restore</button>
            <button class="btn btn-ghost btn-sm" data-backup-delete="${esc(b.id)}">Delete</button>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

function exportAllBackups() {
  const backups = window.RatnaOS.backup.list();
  if (!backups.length) return window.RatnaOS.showNotification('No backups to export', 'warning');
  const data = JSON.stringify(backups, null, 2);
  download('ratnaos-all-backups-'+new Date().toISOString().slice(0,10)+'.json', data, 'application/json');
  window.RatnaOS.showNotification('All backups exported', 'success');
}

const renderLoginPage = createLoginPage({
  t, esc, icon, getLanguage, LOCALES, localizeDom, api,
  showChangePasswordModal,
  rerender: () => render(),
  goOnboard: () => { tab = 'onboard'; render(); },
});

function showChangePasswordModal(username) {
  const modal = document.createElement('div');
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal" style="max-width:420px">
      <div class="modal-header">
        <h3 class="modal-title">Change Password Required</h3>
      </div>
      <div class="modal-body">
        <form id="changePassForm">
          <p class="small muted">Please change your default password. Enter your current password to verify.</p>
          <div class="field">
            <label class="field-label">Current Password</label>
            <input class="field-input" name="currentPassword" type="password" required placeholder="Your current password">
          </div>
          <div class="field">
            <label class="field-label">New Password</label>
            <input class="field-input" name="newPassword" type="password" required minlength="10" placeholder="At least 10 characters">
          </div>
          <div class="field">
            <label class="field-label">Confirm New Password</label>
            <input class="field-input" name="confirmPassword" type="password" required placeholder="Confirm new password">
          </div>
          <div id="changePassError" class="small text-danger" style="margin-bottom:12px;display:none"></div>
          <div class="field-full" style="display:flex;gap:8px;justify-content:flex-end">
            <button class="btn btn-champagne" type="submit">Update Password</button>
          </div>
        </form>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  modal.querySelector('#changePassForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const currentPass = form.currentPassword.value;
    const newPass = form.newPassword.value;
    const confirmPass = form.confirmPassword.value;
    const errorEl = modal.querySelector('#changePassError');

    if (newPass !== confirmPass) {
      errorEl.textContent = 'Passwords do not match';
      errorEl.style.display = 'block';
      return;
    }
    if (newPass.length < 10) {
      errorEl.textContent = 'Password must be at least 10 characters';
      errorEl.style.display = 'block';
      return;
    }

    const result = await window.RatnaOS.auth.changePassword(username, currentPass, newPass);
    if (result.success) {
      modal.remove();
      window.RatnaOS.showNotification('Password updated successfully', 'success');
      render();;
    } else {
      errorEl.textContent = result.error || 'Failed to change password';
      errorEl.style.display = 'block';
    }
  });

  setTimeout(() => modal.querySelector('input[name="currentPassword"]')?.focus(), 100);
}


// ── Jewellery Knowledge Center ──────────────────────────────────────────────
const kcUI={tab:'catalogue',query:'',type:'mass',from:'tola',to:'gram',value:'1',ringSystem:'us',ringSize:'7'};
const kcLang=()=>{const l=getLanguage();return l==='ne'||l==='hi'?l:'en';};
const kcName=rec=>rec&&(rec[kcLang()]||rec.en)||'';
const kcDflt=type=>{
  if(type==='mass') return {from:'tola',to:'gram'};
  if(type==='stone-mass') return {from:'carat',to:'point'};
  if(type==='length') return {from:'inch',to:'millimeter'};
  if(type==='purity') return {from:'karat',to:'fineness'};
  if(type==='count') return {from:'piece',to:'piece'};
  return {from:'tola',to:'gram'};
};
function kcBadge(text,variant=''){return `<span class="badge ${variant}">${esc(text)}</span>`;}
function kcUnitOptions(type){
  return KC_UNITS.filter(u=>u.type===type).map(u=>`<option value="${esc(u.id)}" ${u.id===kcUI.from?'selected':''}>${esc(kcName(u))} (${esc(u.abbr)})</option>`).join('');
}
function kcUnitOptionsTo(type){
  return KC_UNITS.filter(u=>u.type===type).map(u=>`<option value="${esc(u.id)}" ${u.id===kcUI.to?'selected':''}>${esc(kcName(u))} (${esc(u.abbr)})</option>`).join('');
}
function kcConvertResult(){
  const res=convertRounded(kcUI.value,kcUI.from,kcUI.to);
  if(!res.ok){
    const msg=res.error==='type-mismatch'?t('Cannot convert between different measurement types'):res.error==='unknown-unit'?t('Unknown unit'):t('Enter a valid number');
    return `<span class="muted">${esc(msg)}</span>`;
  }
  const from=UNIT_BY_ID[kcUI.from], to=res.unit;
  const digits=new Intl.NumberFormat(kcLang()==='ne'?'ne-NP':kcLang()==='hi'?'hi-IN':'en-US',{maximumFractionDigits:Math.min(res.precision||2,6)}).format(res.value);
  return `<span class="mono" style="font-size:var(--fs-lg);font-weight:600">${esc(String(kcUI.value))} ${esc(kcName(from))}</span> <span class="muted">=</span> <strong class="mono" style="font-size:var(--fs-xl);color:var(--text-accent)">${esc(digits)} ${esc(kcName(to))}</strong>`;
}
function kcSearchResults(q){
  const results=searchKnowledge(q,kcLang());
  if(!results.length) return `<div class="empty" style="padding:24px"><p class="empty-title">${esc(t('No results'))}</p><p class="empty-message">${esc(t('Search categories, units, metals and terms'))}</p></div>`;
  const head=`<div class="small muted" style="margin-bottom:8px">${esc(t('Results'))}: ${results.length}</div>`;
  return head+results.map(r=>`
    <div class="card" style="margin-bottom:10px;padding:12px 14px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
        <div><div style="font-weight:600">${esc(r.title)}</div><div class="small muted">${esc(r.subtitle)}</div>${r.note?`<div class="small" style="color:var(--text-warning,#b45309);margin-top:4px">${esc(r.note)}</div>`:''}</div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">${kcBadge(t(r.meta)||r.meta)}${r.region?kcBadge(r.region,'badge-info') : ''}${r.needsVerification?kcBadge(t('Needs Verification'),'badge-warn') : ''}</div>
      </div>
    </div>`).join('');
}

const acctUI={tab:'overview',account:'1000',book:'day',voucherQuery:'',fyId:''};
function acctCanPost(){return !!(window.RatnaOS?.auth?.hasPermission?.('accounting:post'));}
function acctMoney(minor){return money(fromMinor(Number(minor)||0));}
function acctTabs(){
  const tabs=[['overview','Overview'],['vouchers','Vouchers'],['books','Books'],['coa','Chart of Accounts'],['trial','Trial Balance'],['journal','Journal'],['ledger','Ledger'],['opening','Opening Balances'],['years','Year Close'],['jewellery','Jewellery Accounting']];
  return tabs.map(([key,label])=>`<button class="tab ${acctUI.tab===key?'active':''}" data-acct-tab="${key}">${esc(t(label))}</button>`).join('');
}
function accountingOverview(){
  const summary=accountingSummary(state);
  const unposted={
    sales:(state.sales||[]).filter(s=>!state.accounting.journals.some(j=>j.sourceType==='sale'&&j.sourceId===s.id)).length,
    expenses:(state.expenses||[]).filter(e=>e.status!=='cancelled'&&!state.accounting.journals.some(j=>j.sourceType==='expense'&&j.sourceId===e.id)).length,
    metal:(state.metalManagement?.transactions||[]).filter(x=>x.posted!==false&&num(x.value)>0&&!state.accounting.journals.some(j=>j.sourceType==='metal'&&j.sourceId===x.id)).length
  };
  const recent=[...state.accounting.journals].sort((a,b)=>(b.postedAt||'').localeCompare(a.postedAt||'')).slice(0,8);
  return `<div class="metric-grid">
    ${card(t('Posted Journals'), summary.journals, t('Double-entry'),'reports')}
    ${card(t('Total Debits'), acctMoney(summary.debit), t('Minor units exact'),'scale')}
    ${card(t('Total Credits'), acctMoney(summary.credit), t('Must match debits'),'scale')}
    ${card(t('Ledger Difference'), acctMoney(summary.difference), summary.balanced?t('Balanced'):t('Unbalanced'),'check')}
  </div>
  <div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Accounting Posting'))}</h2>${summary.balanced?kcBadge(t('Balanced'),'badge-completed'):kcBadge(t('Unbalanced'),'badge-warn')}</div><div class="card-body">
    <p class="small muted">${esc(t('Existing sales, paid expenses and valued metal transactions are posted once. Duplicate sources are skipped.'))}</p>
    <div class="detail-grid" style="margin-top:10px">
      <div><span class="muted">${esc(t('Unposted sales'))}</span><div class="mono">${unposted.sales}</div></div>
      <div><span class="muted">${esc(t('Unposted expenses'))}</span><div class="mono">${unposted.expenses}</div></div>
      <div><span class="muted">${esc(t('Unposted metal'))}</span><div class="mono">${unposted.metal}</div></div>
      <div><span class="muted">${esc(t('Reversed journals'))}</span><div class="mono">${summary.reversed}</div></div>
    </div>
    ${acctCanPost()?`<div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn btn-champagne" data-acct-backfill>${icon('refresh')}<span>${esc(t('Post existing transactions'))}</span></button></div>`:''}
  </div></div>
  <div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Recent Journals'))}</h2></div><div class="card-body" style="padding:0">${rows(['Number','Date','Source','Memo','Debit','Credit','Status'],recent.map(j=>`<tr><td class="mono">${esc(j.no)}</td><td class="mono">${esc(j.date)}</td><td>${esc(t(j.sourceType))}</td><td class="small">${esc(j.memo||'')}</td><td class="mono align-right">${acctMoney(j.debit)}</td><td class="mono align-right">${acctMoney(j.credit)}</td><td>${j.status==='reversed'?kcBadge(t('Reversed'),'badge-warn'):kcBadge(t('Posted'),'badge-completed')}</td></tr>`).join(''))}</div></div>
  <p class="note">${esc(t('Every posted journal is balanced in integer paisa. Corrections must use reversal entries; posted journals are never silently edited.'))}</p>`;
}
function accountingTrial(){
  const tb=trialBalance(state);
  const body=tb.rows.map(r=>{const acct=state.accounting.accounts.find(a=>a.code===r.account); return `<tr><td class="mono">${esc(r.account)}</td><td>${esc(t(acct?.name||r.account))}</td><td class="mono align-right">${r.balance>0?acctMoney(r.balance):''}</td><td class="mono align-right">${r.balance<0?acctMoney(-r.balance):''}</td></tr>`;}).join('');
  return `<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Trial Balance'))}</h2>${tb.balanced?kcBadge(t('Balanced'),'badge-completed'):kcBadge(t('Unbalanced'),'badge-warn')}</div><div class="card-body" style="padding:0">${rows(['Code','Account','Debit','Credit'],body)}</div>
  <div class="card-body" style="border-top:1px solid var(--border-subtle);display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><span class="small muted">${esc(t('Totals'))}</span><span class="mono">${acctMoney(tb.debit)} / ${acctMoney(tb.credit)}</span></div></div>
  <p class="note ${tb.balanced?'':'note-caution'}">${esc(t('Trial balance is calculated from posted lines only. Difference must be zero.'))}</p>`;
}
function accountingJournal(){
  const journals=[...state.accounting.journals].sort((a,b)=>b.date.localeCompare(a.date)||b.no.localeCompare(a.no)).slice(0,200);
  const body=journals.map(j=>`<tr><td class="mono">${esc(j.no)}</td><td class="mono">${esc(j.date)}</td><td>${esc(t(j.sourceType))}</td><td class="small">${esc(j.memo||'')}</td><td class="mono align-right">${acctMoney(j.debit)}</td><td>${j.status==='reversed'?kcBadge(t('Reversed'),'badge-warn'):kcBadge(t('Posted'),'badge-completed')}</td><td class="align-right">${acctCanPost()&&j.status!=='reversed'?`<button type="button" class="btn btn-ghost btn-sm" data-acct-reverse="${esc(j.id)}">${esc(t('Reverse'))}</button>`:''}</td></tr>`).join('');
  return `<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Journal Register'))}</h2><span class="badge">${journals.length}</span></div><div class="card-body" style="padding:0">${rows(['Number','Date','Source','Memo','Amount','Status',''],body)}</div></div>`;
}
function accountingLedgerView(){
  const options=state.accounting.accounts.map(a=>`<option value="${esc(a.code)}" ${a.code===acctUI.account?'selected':''}>${esc(a.code)} — ${esc(t(a.name))}</option>`).join('');
  const led=accountLedger(state,acctUI.account);
  const body=led.map(r=>`<tr><td class="mono">${esc(r.date)}</td><td class="mono">${esc(r.no)}</td><td class="small">${esc(r.memo||'')}</td><td class="mono align-right">${r.debit?acctMoney(r.debit):''}</td><td class="mono align-right">${r.credit?acctMoney(r.credit):''}</td><td class="mono align-right">${acctMoney(r.balance)}</td></tr>`).join('');
  return `<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('General Ledger'))}</h2></div><div class="card-body"><div class="field" style="max-width:420px"><label class="field-label" for="acctLedgerSelect">${esc(t('Account'))}</label><select class="field-select" id="acctLedgerSelect">${options}</select></div></div><div class="card-body" style="padding:0">${rows(['Date','Journal','Memo','Debit','Credit','Balance'],body)}</div></div>`;
}
function acctAccountOptions(selected){
  return accountsForEntry(state).sort((a,b)=>a.code.localeCompare(b.code)).map(a=>`<option value="${esc(a.code)}" ${a.code===selected?'selected':''}>${esc(a.code)} — ${esc(t(a.name))}</option>`).join('');
}
function openVoucherModal(){
  const modal=document.createElement('div'); modal.className='modal-overlay';
  const line=(d='',c='')=>`<div class="vch-line" style="display:grid;grid-template-columns:minmax(150px,2fr) minmax(80px,1fr) minmax(80px,1fr) minmax(110px,1.5fr) auto;gap:6px;margin-bottom:6px"><select class="field-select" name="vchAccount">${acctAccountOptions()}</select><input class="field-input" name="vchDebit" type="number" min="0" step="0.01" value="${d}" placeholder="${t('Debit')}"><input class="field-input" name="vchCredit" type="number" min="0" step="0.01" value="${c}" placeholder="${t('Credit')}"><input class="field-input" name="vchLineMemo" placeholder="${t('Line memo')}"><button type="button" class="btn btn-ghost btn-sm" data-vch-del>×</button></div>`;
  modal.innerHTML=`<div class="modal" style="max-width:820px"><div class="modal-header"><h3 class="modal-title">${esc(t('New Voucher'))}</h3><button class="modal-close" data-close-modal>×</button></div><div class="modal-body">
    <div class="form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px">
      <div class="field"><label class="field-label" for="vchType">${esc(t('Voucher type'))}</label><select class="field-select" id="vchType">${['Receipt','Payment','Journal','Contra'].map(x=>`<option value="${x}">${esc(t(x))}</option>`).join('')}</select></div>
      <div class="field"><label class="field-label" for="vchDate">${esc(t('Date'))}</label><input class="field-input" id="vchDate" type="date" value="${new Date().toISOString().slice(0,10)}"></div>
      <div class="field"><label class="field-label" for="vchRef">${esc(t('Reference'))}</label><input class="field-input" id="vchRef" placeholder="${esc(t('Voucher / cheque no.'))}"></div>
      <div class="field"><label class="field-label" for="vchMemo">${esc(t('Memo'))}</label><input class="field-input" id="vchMemo" placeholder="${esc(t('Description'))}"></div>
    </div>
    <div style="margin-top:12px" id="vchLines">${line()}${line()}</div>
    <button type="button" class="btn btn-secondary btn-sm" data-vch-add>${icon('plus')}<span>${esc(t('Add line'))}</span></button>
    <p class="small muted" style="margin-top:10px">${esc(t('Debit and credit totals must match. Unbalanced vouchers are rejected.'))}</p>
  </div><div class="modal-footer"><button type="button" class="btn btn-champagne" data-acct-save-voucher>${esc(t('Post voucher'))}</button><button type="button" class="btn btn-ghost" data-close-modal>${esc(t('Cancel'))}</button></div></div>`;
  document.body.appendChild(modal);
  modal.querySelectorAll('[data-close-modal]').forEach(b=>b.addEventListener('click',()=>modal.remove()));
  modal.addEventListener('click',ev=>{
    if(ev.target===modal){modal.remove();return;}
    if(ev.target.closest('[data-vch-add]')){document.getElementById('vchLines')?.insertAdjacentHTML('beforeend',line());}
    if(ev.target.closest('[data-vch-del]')){if(document.querySelectorAll('.vch-line').length>2) ev.target.closest('.vch-line').remove();}
  });
}
function accountingVouchers(){
  const q=(acctUI.voucherQuery||'').toLowerCase();
  const list=voucherRegister(state).filter(j=>!q||[j.no,j.reference,j.memo,j.voucherType].join(' ').toLowerCase().includes(q));
  const body=list.map(j=>`<tr><td class="mono">${esc(j.no)}</td><td>${esc(t(j.voucherType||'Journal'))}</td><td class="mono">${esc(j.date)}</td><td>${esc(j.reference||'')}</td><td class="small">${esc(j.memo||'')}</td><td class="mono align-right">${acctMoney(j.debit)}</td><td>${j.status==='reversed'?kcBadge(t('Reversed'),'badge-warn'):kcBadge(t('Posted'),'badge-completed')}</td><td class="align-right">${acctCanPost()&&j.status!=='reversed'?`<button type="button" class="btn btn-ghost btn-sm" data-acct-reverse="${esc(j.id)}">${esc(t('Reverse'))}</button>`:''}</td></tr>`).join('');
  return `<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Voucher Register'))}</h2><div style="display:flex;gap:8px;flex-wrap:wrap"><input class="field-input" id="acctVoucherSearch" type="search" placeholder="${esc(t('Search vouchers'))}" value="${esc(acctUI.voucherQuery||'')}" style="max-width:220px">${acctCanPost()?`<button type="button" class="btn btn-champagne btn-sm" data-acct-new-voucher>${icon('plus')}<span>${esc(t('New Voucher'))}</span></button>`:''}</div></div><div class="card-body" style="padding:0">${rows(['Number','Type','Date','Reference','Memo','Amount','Status',''],body)}</div></div>
  <p class="note">${esc(t('Voucher corrections must use reversal entries; posted vouchers are never edited.'))}</p>`;
}
function accountingBooks(){
  const book=acctUI.book||'day';
  const range=state.accounting.currentRange||null;
  const tab=(key,label)=>`<button class="tab ${book===key?'active':''}" data-acct-book="${key}">${esc(t(label))}</button>`;
  let body='';
  if(book==='day'){
    const list=[...state.accounting.journals].sort((a,b)=>b.date.localeCompare(a.date)||b.no.localeCompare(a.no));
    body=`<div class="card-body" style="padding:0">${rows(['Date','Journal','Source','Memo','Debit','Credit'],list.map(j=>`<tr><td class="mono">${esc(j.date)}</td><td class="mono">${esc(j.no)}</td><td>${esc(t(j.sourceType))}${j.voucherType?' / '+esc(t(j.voucherType)):''}</td><td class="small">${esc(j.memo||'')}</td><td class="mono align-right">${acctMoney(j.debit)}</td><td class="mono align-right">${acctMoney(j.credit)}</td></tr>`).join(''))}</div>`;
  } else {
    const code=book==='cash'?'1000':'1010';
    const rowsBook=cashBook(state,code,range);
    const totalIn=rowsBook.reduce((s,r)=>s+r.debit,0);
    const totalOut=rowsBook.reduce((s,r)=>s+r.credit,0);
    body=`<div class="card-body" style="padding:0">${rows(['Date','Journal','Memo','Receipt','Payment','Balance'],rowsBook.map(r=>`<tr><td class="mono">${esc(r.date)}</td><td class="mono">${esc(r.no)}</td><td class="small">${esc(r.memo||'')}</td><td class="mono align-right">${r.debit?acctMoney(r.debit):''}</td><td class="mono align-right">${r.credit?acctMoney(r.credit):''}</td><td class="mono align-right">${acctMoney(r.balance)}</td></tr>`).join(''))}</div><div class="card-body" style="border-top:1px solid var(--border-subtle);display:flex;gap:18px;flex-wrap:wrap;justify-content:flex-end"><span class="small muted">${esc(t('Total in'))}: <strong class="mono">${acctMoney(totalIn)}</strong></span><span class="small muted">${esc(t('Total out'))}: <strong class="mono">${acctMoney(totalOut)}</strong></span><span class="small muted">${esc(t('Closing balance'))}: <strong class="mono">${acctMoney(totalIn-totalOut)}</strong></span></div>`;
  }
  return `<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Books'))}</h2></div><div class="card-body"><div class="tabs" style="margin:0 0 12px">${tab('day','Day Book')}${tab('cash','Cash Book')}${tab('bank','Bank Book')}</div></div>${body}</div>`;
}
function accountingOpening(){
  const accounts=accountsForEntry(state).filter(a=>['asset','liability','equity'].includes(a.type)&&!a.archived);
  const posted=state.accounting.journals.filter(j=>j.sourceType==='opening');
  const fy=acctUI.fyId?fiscalYearById(state,acctUI.fyId):state.accounting.fiscalYears[0];
  const date=fy?fy.start:new Date().toISOString().slice(0,10);
  const fyOpts=state.accounting.fiscalYears.map(f=>`<option value="${esc(f.id)}" ${fy&&fy.id===f.id?'selected':''}>${esc(f.label)} (${esc(f.start)} → ${esc(f.end)})</option>`).join('');
  const body=accounts.map(a=>`<tr><td class="mono">${esc(a.code)}</td><td>${esc(t(a.name))}</td><td>${kcBadge(t(a.type),'badge-info')}</td><td><input class="field-input ob-input" data-code="${esc(a.code)}" data-side="debit" type="number" step="0.01" min="0" placeholder="0.00" style="max-width:140px"></td><td><input class="field-input ob-input" data-code="${esc(a.code)}" data-side="credit" type="number" step="0.01" min="0" placeholder="0.00" style="max-width:140px"></td></tr>`).join('');
  return `<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Opening Balances'))}</h2>${posted.length?kcBadge(t('Posted'),'badge-completed'):kcBadge(t('Not posted'),'badge-warn')}</div><div class="card-body">
    <div class="form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:12px">
      <div class="field"><label class="field-label" for="obDate">${esc(t('Opening date'))}</label><input class="field-input" id="obDate" type="date" value="${esc(date)}"></div>
      <div class="field"><label class="field-label" for="obFy">${esc(t('Fiscal year'))}</label><select class="field-select" id="obFy">${fyOpts||`<option value="">${esc(t('Create a fiscal year first'))}</option>`}</select></div>
    </div>
    <div class="table-wrap"><table class="table"><thead><tr><th>${esc(t('Code'))}</th><th>${esc(t('Account'))}</th><th>${esc(t('Type'))}</th><th>${esc(t('Debit'))}</th><th>${esc(t('Credit'))}</th></tr></thead><tbody>${body}</tbody></table></div>
    <p class="small muted" style="margin-top:10px">${esc(t('The difference is posted to Opening Balance Equity automatically.'))}</p>
    ${acctCanPost()?`<button type="button" class="btn btn-champagne" data-acct-opening-save style="margin-top:10px">${icon('check')}<span>${esc(t('Post opening balances'))}</span></button>`:''}
  </div></div>
  ${posted.length?`<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Opening Journals'))}</h2></div><div class="card-body" style="padding:0">${rows(['Date','Journal','Memo','Amount'],posted.map(j=>`<tr><td class="mono">${esc(j.date)}</td><td class="mono">${esc(j.no)}</td><td>${esc(j.memo||'')}</td><td class="mono align-right">${acctMoney(j.debit)}</td></tr>`).join(''))}</div></div>`:''}`;
}
function accountingYears(){
  const years=[...state.accounting.fiscalYears].sort((a,b)=>b.start.localeCompare(a.start));
  const body=years.map(f=>`<tr><td><strong>${esc(f.label)}</strong></td><td class="mono">${esc(f.start)}</td><td class="mono">${esc(f.end)}</td><td>${f.status==='closed'?kcBadge(t('Closed'),'badge-warn'):kcBadge(t('Open'),'badge-completed')}</td><td class="mono align-right">${f.netResult!=null?acctMoney(f.netResult):''}</td><td class="align-right">${acctCanPost()?(f.status==='open'?`<button type="button" class="btn btn-ghost btn-sm" data-acct-close-fy="${esc(f.id)}">${esc(t('Close year'))}</button>`:`<button type="button" class="btn btn-ghost btn-sm" data-acct-reopen-fy="${esc(f.id)}">${esc(t('Reopen'))}</button>`):''}</td></tr>`).join('');
  return `<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Fiscal Years'))}</h2></div><div class="card-body">
    <div class="form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px">
      <div class="field"><label class="field-label" for="fyLabel">${esc(t('Label'))}</label><input class="field-input" id="fyLabel" placeholder="FY 2083/84"></div>
      <div class="field"><label class="field-label" for="fyStart">${esc(t('Start date'))}</label><input class="field-input" id="fyStart" type="date"></div>
      <div class="field"><label class="field-label" for="fyEnd">${esc(t('End date'))}</label><input class="field-input" id="fyEnd" type="date"></div>
      <div class="field" style="align-self:end">${acctCanPost()?`<button type="button" class="btn btn-secondary" data-acct-add-fy>${icon('plus')}<span>${esc(t('Add fiscal year'))}</span></button>`:''}</div>
    </div>
  </div><div class="card-body" style="padding:0">${rows(['Fiscal Year','Start','End','Status','Net result',''],body)}</div></div>
  <p class="note note-caution">${esc(t('Closing transfers income and expense balances to Retained Earnings and locks the period. Reopen creates a reversal and is audited.'))}</p>`;
}
function accountingCoa(){
  const body=[...state.accounting.accounts].sort((a,b)=>a.code.localeCompare(b.code)).map(a=>`<tr><td class="mono">${esc(a.code)}</td><td>${esc(t(a.name))}${a.archived?' '+kcBadge(t('Archived'),'badge-warn'):''}</td><td>${kcBadge(t(a.type),'badge-info')}</td><td class="small muted">${esc(t(a.normal==='debit'?'Debit':'Credit'))}</td><td class="align-right">${acctCanPost()&&!a.system?`<button type="button" class="btn btn-ghost btn-sm" data-acct-rename="${esc(a.code)}">${esc(t('Edit'))}</button><button type="button" class="btn btn-ghost btn-sm" data-acct-archive="${esc(a.code)}">${a.archived?esc(t('Restore')):esc(t('Archive'))}</button>`:''}</td></tr>`).join('');
  return `<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Chart of Accounts'))}</h2><span class="badge">${state.accounting.accounts.length}</span></div><div class="card-body" style="padding:0">${rows(['Code','Account','Type','Normal balance',''],body)}</div></div>
  ${acctCanPost()?`<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Add Account'))}</h2></div><div class="card-body"><div class="form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px">
    <div class="field"><label class="field-label" for="coaCode">${esc(t('Code'))}</label><input class="field-input" id="coaCode" placeholder="1999"></div>
    <div class="field"><label class="field-label" for="coaName">${esc(t('Name'))}</label><input class="field-input" id="coaName" placeholder="${esc(t('Account name'))}"></div>
    <div class="field"><label class="field-label" for="coaType">${esc(t('Type'))}</label><select class="field-select" id="coaType">${['asset','liability','equity','income','expense'].map(x=>`<option value="${x}">${esc(t(x))}</option>`).join('')}</select></div>
    <div class="field" style="align-self:end"><button type="button" class="btn btn-secondary" data-acct-add-account>${icon('plus')}<span>${esc(t('Add Account'))}</span></button></div>
  </div></div></div>`:''}`;
}
function accountingJewellery(){
  return `<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Jewellery Accounting'))}</h2></div><div class="card-body">
    <p class="note">${esc(t('Metal ledger, inventory valuation and making charges are reflected via accounting hooks. Use Trial Balance and Ledger to verify.'))}</p>
    <ul class="small">
      <li>${esc(t('Gold/Silver/Diamond purchase accounting'))}</li>
      <li>${esc(t('Old gold purchase and exchange'))}</li>
      <li>${esc(t('Karigar labour and wastage'))}</li>
      <li>${esc(t('Making charge income'))}</li>
      <li>${esc(t('Stock reconciliation'))}</li>
    </ul>
  </div></div>`;
}
function accounting(){
  const panel=acctUI.tab==='trial'?accountingTrial():acctUI.tab==='journal'?accountingJournal():acctUI.tab==='coa'?accountingCoa():acctUI.tab==='ledger'?accountingLedgerView():acctUI.tab==='vouchers'?accountingVouchers():acctUI.tab==='books'?accountingBooks():acctUI.tab==='opening'?accountingOpening():acctUI.tab==='years'?accountingYears():acctUI.tab==='jewellery'?accountingJewellery():accountingOverview();
  const summary=accountingSummary(state);
  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.accounting[0]}</h1><p class="page-subtitle">${PAGE_TITLES.accounting[1]}</p></div><div class="page-header-actions">${summary.balanced?kcBadge(t('Ledger balanced'),'badge-completed'):kcBadge(t('Ledger unbalanced'),'badge-warn')}</div></div></div>
<div class="tabs" style="margin:8px 0 16px;flex-wrap:wrap">${acctTabs()}</div>${panel}
<p class="small muted" style="margin-top:10px">${esc(t('Accounting engine'))} v${state.accounting.meta.version} · ${esc(t('Amounts stored as integer paisa'))}</p>`;
}

const taxUI={tab:'overview',regFrom:'',regTo:'',periodId:''};
function taxCanPost(){return !!(window.RatnaOS?.auth?.hasPermission?.('tax:post'));}
function taxCanConfigure(){return !!(window.RatnaOS?.auth?.hasPermission?.('tax:configure'));}
function taxToday(){return new Date().toISOString().slice(0,10);}
function taxMoney(minor){return acctMoney(minor);}
function taxRuleBadge(rule){
  if(rule.verified) return kcBadge(t('Verified'),'badge-completed');
  return kcBadge(t('Needs Verification'),'badge-warn');
}
function taxTabs(){
  const tabs=[['overview','Overview'],['purchases','VAT Purchases'],['registers','VAT Registers'],['periods','VAT Periods'],['tds','TDS'],['reports','IRD Reports'],['calendar','Tax Calendar'],['workspace','CA Workspace'],['auditor','Auditor'],['rules','Tax Rules']];
  return tabs.map(([key,label])=>`<button class="tab ${taxUI.tab===key?'active':''}" data-tax-tab="${key}">${esc(t(label))}</button>`).join('');
}
function taxAccountOptions(types,selected){
  return accountsForEntry(state).filter(a=>types.includes(a.type)).sort((a,b)=>a.code.localeCompare(b.code)).map(a=>`<option value="${esc(a.code)}" ${a.code===selected?'selected':''}>${esc(a.code)} — ${esc(t(a.name))}</option>`).join('');
}
function taxOverview(){
  const summary=taxSummary(state);
  const payable=(accountLedger(state,'2110').slice(-1)[0]?.balance)||0;
  const liability=vatLiability(state,'','');
  const unverified=state.tax.rules.filter(r=>!r.verified);
  const openPeriods=state.tax.vatPeriods.filter(p=>p.status!=='paid');
  return `<div class="metric-grid">
    ${card(t('VAT Payable'),taxMoney(payable),t('Unpaid balance'),'reports')}
    ${card(t('TDS Outstanding'),taxMoney(summary.tdsOutstanding),t('Not yet deposited'),'scale')}
    ${card(t('Unverified Rules'),summary.unverified,t('Needs verification'),'alert')}
    ${card(t('Output VAT'),taxMoney(liability.output),t('All posted output VAT'),'reports')}
  </div>
  <div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Compliance Status'))}</h2><span class="badge">v${state.tax.meta.version}</span></div><div class="card-body">
    <div class="detail-grid">
      <div><span class="muted">${esc(t('Tax rules'))}</span><div class="mono">${summary.rules}</div></div>
      <div><span class="muted">${esc(t('VAT purchases'))}</span><div class="mono">${summary.purchases}</div></div>
      <div><span class="muted">${esc(t('VAT periods'))}</span><div class="mono">${summary.periods}</div></div>
      <div><span class="muted">${esc(t('Open periods'))}</span><div class="mono">${openPeriods.length}</div></div>
      <div><span class="muted">${esc(t('TDS entries'))}</span><div class="mono">${summary.tdsEntries}</div></div>
      <div><span class="muted">${esc(t('Input VAT'))}</span><div class="mono">${taxMoney(liability.input)}</div></div>
    </div>
    ${unverified.length?`<div style="margin-top:14px">${unverified.map(r=>`<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:8px 0;border-top:1px solid var(--border-subtle)"><span>${esc(r.taxType)} · ${esc(r.category)} · ${esc(String(r.rate))}%</span>${taxRuleBadge(r)}</div>`).join('')}</div>`:''}
  </div></div>
  <p class="note note-caution">${esc(t('Tax rates, deadlines and return formats must be confirmed against IRD notices. Unverified rules are never presented as official.'))}</p>`;
}
function taxPurchases(){
  const list=[...state.tax.vatPurchases].sort((a,b)=>b.date.localeCompare(a.date));
  const body=list.map(p=>`<tr><td class="mono">${esc(p.date)}</td><td>${esc(p.supplier)}</td><td class="mono">${esc(p.pan||'')}</td><td class="mono">${esc(p.invoice||'')}</td><td class="mono align-right">${taxMoney(p.taxable)}</td><td class="mono align-right">${taxMoney(p.vat)}</td><td class="mono align-right">${taxMoney(p.total)}</td><td class="mono">${esc(p.journalId||'')}</td></tr>`).join('');
  const form=taxCanPost()?`<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Record VAT Purchase'))}</h2></div><div class="card-body"><div class="form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px">
    <div class="field"><label class="field-label" for="taxPurDate">${esc(t('Date'))}</label><input class="field-input" id="taxPurDate" type="date" value="${taxToday()}"></div>
    <div class="field"><label class="field-label" for="taxPurSupplier">${esc(t('Supplier'))}</label><input class="field-input" id="taxPurSupplier"></div>
    <div class="field"><label class="field-label" for="taxPurPan">${esc(t('Supplier PAN'))}</label><input class="field-input" id="taxPurPan" placeholder="PAN / VAT no."></div>
    <div class="field"><label class="field-label" for="taxPurInvoice">${esc(t('Invoice'))}</label><input class="field-input" id="taxPurInvoice"></div>
    <div class="field"><label class="field-label" for="taxPurTaxable">${esc(t('Taxable amount'))}</label><input class="field-input" id="taxPurTaxable" type="number" min="0" step="0.01"></div>
    <div class="field"><label class="field-label" for="taxPurVat">${esc(t('VAT amount'))}</label><input class="field-input" id="taxPurVat" type="number" min="0" step="0.01"></div>
    <div class="field"><label class="field-label" for="taxPurAccount">${esc(t('Purchase account'))}</label><select class="field-select" id="taxPurAccount">${taxAccountOptions(['asset','expense'],'1200')}</select></div>
    <div class="field" style="align-self:end"><button type="button" class="btn btn-champagne" data-tax-purchase-save>${icon('plus')}<span>${esc(t('Post purchase'))}</span></button></div>
  </div><p class="small muted" style="margin-top:8px">${esc(t('Posts inventory or expense, input VAT and supplier payable in one balanced journal.'))}</p></div></div>`:'';
  return `${form}<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Purchase VAT Register'))}</h2><span class="badge">${list.length}</span></div><div class="card-body" style="padding:0">${rows(['Date','Supplier','PAN','Invoice','Taxable','VAT','Total','Journal'],body)}</div></div>`;
}
function taxRegisters(){
  const from=taxUI.regFrom||'', to=taxUI.regTo||'';
  const reg=vatRegisters(state,from,to);
  const salesBody=reg.sales.map(r=>`<tr><td class="mono">${esc(r.date)}</td><td class="mono">${esc(r.invoice)}</td><td>${esc(r.customer)}</td><td class="mono">${esc(r.pan||'')}</td><td class="mono align-right">${taxMoney(r.taxable)}</td><td class="mono align-right">${taxMoney(r.vat)}</td><td class="mono align-right">${taxMoney(r.total)}</td></tr>`).join('');
  const purBody=reg.purchases.map(r=>`<tr><td class="mono">${esc(r.date)}</td><td class="mono">${esc(r.invoice||'')}</td><td>${esc(r.supplier)}</td><td class="mono">${esc(r.pan||'')}</td><td class="mono align-right">${taxMoney(r.taxable)}</td><td class="mono align-right">${taxMoney(r.vat)}</td><td class="mono align-right">${taxMoney(r.total)}</td></tr>`).join('');
  return `<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('VAT Registers'))}</h2></div><div class="card-body"><div class="form" style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">
    <div class="field"><label class="field-label" for="taxRegFrom">${esc(t('From'))}</label><input class="field-input" id="taxRegFrom" type="date" value="${esc(from)}"></div>
    <div class="field"><label class="field-label" for="taxRegTo">${esc(t('To'))}</label><input class="field-input" id="taxRegTo" type="date" value="${esc(to)}"></div>
    <button type="button" class="btn btn-secondary" data-tax-reg-refresh>${icon('refresh')}<span>${esc(t('Apply'))}</span></button>
  </div></div></div>
  <div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Sales Register'))}</h2><span class="badge">${reg.sales.length}</span></div><div class="card-body" style="padding:0">${rows(['Date','Invoice','Customer','PAN','Taxable','VAT','Total'],salesBody)}</div><div class="card-body" style="border-top:1px solid var(--border-subtle);display:flex;gap:18px;flex-wrap:wrap;justify-content:flex-end"><span class="small muted">${esc(t('Taxable'))}: <strong class="mono">${taxMoney(reg.salesTotals.taxable)}</strong></span><span class="small muted">${esc(t('VAT'))}: <strong class="mono">${taxMoney(reg.salesTotals.vat)}</strong></span><span class="small muted">${esc(t('Total'))}: <strong class="mono">${taxMoney(reg.salesTotals.total)}</strong></span></div></div>
  <div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Purchase Register'))}</h2><span class="badge">${reg.purchases.length}</span></div><div class="card-body" style="padding:0">${rows(['Date','Invoice','Supplier','PAN','Taxable','VAT','Total'],purBody)}</div><div class="card-body" style="border-top:1px solid var(--border-subtle);display:flex;gap:18px;flex-wrap:wrap;justify-content:flex-end"><span class="small muted">${esc(t('Taxable'))}: <strong class="mono">${taxMoney(reg.purchaseTotals.taxable)}</strong></span><span class="small muted">${esc(t('VAT'))}: <strong class="mono">${taxMoney(reg.purchaseTotals.vat)}</strong></span><span class="small muted">${esc(t('Total'))}: <strong class="mono">${taxMoney(reg.purchaseTotals.total)}</strong></span></div></div>
  <p class="note">${esc(t('Sales rows come from recorded bills. Confirm buyer PAN and invoice details before filing.'))}</p>`;
}
function taxPeriods(){
  const list=[...state.tax.vatPeriods].sort((a,b)=>b.from.localeCompare(a.from));
  const body=list.map(p=>{const s=vatPeriodSummary(state,p.id); const net=s?s.liability.net:0; const status=p.status==='paid'?kcBadge(t('Paid'),'badge-completed'):p.status==='prepared'?kcBadge(t('Prepared'),'badge-info'):kcBadge(t('Draft'),'badge-warn'); const action=p.status==='draft'?`<button type="button" class="btn btn-ghost btn-sm" data-tax-period-prepare="${esc(p.id)}">${esc(t('Prepare return'))}</button>`:(p.status==='prepared'?`<button type="button" class="btn btn-ghost btn-sm" data-tax-period-pay="${esc(p.id)}">${esc(t('Record payment'))}</button>`:''); return `<tr><td><strong>${esc(p.label)}</strong></td><td class="mono">${esc(p.from)}</td><td class="mono">${esc(p.to)}</td><td>${status}</td><td class="mono align-right">${taxMoney(net)}</td><td class="mono align-right">${taxMoney(p.paidAmount||0)}</td><td class="align-right">${taxCanPost()?action:''}</td></tr>`;}).join('');
  const form=taxCanPost()?`<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Add VAT Period'))}</h2></div><div class="card-body"><div class="form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px">
    <div class="field"><label class="field-label" for="taxPeriodLabel">${esc(t('Label'))}</label><input class="field-input" id="taxPeriodLabel" placeholder="2083-01 (Poush)"></div>
    <div class="field"><label class="field-label" for="taxPeriodFrom">${esc(t('From'))}</label><input class="field-input" id="taxPeriodFrom" type="date"></div>
    <div class="field"><label class="field-label" for="taxPeriodTo">${esc(t('To'))}</label><input class="field-input" id="taxPeriodTo" type="date"></div>
    <div class="field" style="align-self:end"><button type="button" class="btn btn-secondary" data-tax-period-add>${icon('plus')}<span>${esc(t('Add period'))}</span></button></div>
  </div></div></div>`:'';
  return `${form}<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('VAT Periods'))}</h2><span class="badge">${list.length}</span></div><div class="card-body" style="padding:0">${rows(['Period','From','To','Status','Net liability','Paid',''],body)}</div></div>
  <p class="note note-caution">${esc(t('Preparing a return clears output and input VAT into VAT Payable. Payments must match the IRD challan reference you record.'))}</p>`;
}
function taxTds(){
  const cats=tdsCategories(state);
  const list=[...state.tax.tdsEntries].sort((a,b)=>b.date.localeCompare(a.date));
  const body=list.map(e=>`<tr><td class="mono">${esc(e.date)}</td><td>${esc(e.category)}</td><td>${esc(e.recipient)}</td><td class="mono">${esc(e.pan||'')}</td><td class="mono align-right">${taxMoney(e.taxable)}</td><td class="mono align-right">${esc(String(e.rate))}%</td><td class="mono align-right">${taxMoney(e.tds)}</td><td>${e.status==='deposited'?kcBadge(t('Deposited'),'badge-completed'):kcBadge(t('Deducted'),'badge-warn')}</td><td class="align-right">${taxCanPost()&&e.status!=='deposited'?`<button type="button" class="btn btn-ghost btn-sm" data-tax-tds-deposit="${esc(e.id)}">${esc(t('Deposit'))}</button>`:''}</td></tr>`).join('');
  const form=(taxCanPost()&&cats.length)?`<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Record TDS Deduction'))}</h2></div><div class="card-body"><div class="form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px">
    <div class="field"><label class="field-label" for="taxTdsDate">${esc(t('Date'))}</label><input class="field-input" id="taxTdsDate" type="date" value="${taxToday()}"></div>
    <div class="field"><label class="field-label" for="taxTdsCategory">${esc(t('Category'))}</label><select class="field-select" id="taxTdsCategory">${cats.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select></div>
    <div class="field"><label class="field-label" for="taxTdsRecipient">${esc(t('Recipient'))}</label><input class="field-input" id="taxTdsRecipient"></div>
    <div class="field"><label class="field-label" for="taxTdsPan">${esc(t('Recipient PAN'))}</label><input class="field-input" id="taxTdsPan"></div>
    <div class="field"><label class="field-label" for="taxTdsTaxable">${esc(t('Taxable amount'))}</label><input class="field-input" id="taxTdsTaxable" type="number" min="0" step="0.01"></div>
    <div class="field"><label class="field-label" for="taxTdsAmount">${esc(t('TDS amount'))}</label><input class="field-input" id="taxTdsAmount" type="number" min="0" step="0.01" placeholder="${esc(t('Auto from rule'))}"></div>
    <div class="field"><label class="field-label" for="taxTdsMethod">${esc(t('Payment method'))}</label><select class="field-select" id="taxTdsMethod">${['Cash','Bank Transfer','Cheque'].map(m=>`<option value="${m}">${esc(t(m))}</option>`).join('')}</select></div>
    <div class="field"><label class="field-label" for="taxTdsExpense">${esc(t('Expense account'))}</label><select class="field-select" id="taxTdsExpense">${taxAccountOptions(['expense'],'6900')}</select></div>
    <div class="field" style="align-self:end"><button type="button" class="btn btn-champagne" data-tax-tds-save>${icon('plus')}<span>${esc(t('Post TDS entry'))}</span></button></div>
  </div><p class="small muted" style="margin-top:8px">${esc(t('The rule rate for the selected category and date is applied unless you enter an amount.'))}</p></div></div>`:`<p class="note note-caution">${esc(t('Add a verified TDS rule before recording deductions.'))}</p>`;
  return `<div class="metric-grid">${card(t('TDS Outstanding'),taxMoney(tdsOutstanding(state)),t('Not yet deposited'),'scale')}${card(t('TDS Entries'),list.length,t('Recorded deductions'),'reports')}</div>
  ${form}<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('TDS Register'))}</h2><span class="badge">${list.length}</span></div><div class="card-body" style="padding:0">${rows(['Date','Category','Recipient','PAN','Taxable','Rate','TDS','Status',''],body)}</div></div>
  <p class="note note-caution">${esc(t('Deposit deadlines and thresholds depend on current law. Confirm each category against IRD guidance.'))}</p>`;
}
function taxRules(){
  const rules=[...state.tax.rules].sort((a,b)=>a.taxType.localeCompare(b.taxType)||a.category.localeCompare(b.category)||b.effectiveFrom.localeCompare(a.effectiveFrom));
  const body=rules.map(r=>`<tr><td>${esc(r.taxType)}</td><td>${esc(r.category)}</td><td class="mono align-right">${esc(String(r.rate))}%</td><td class="mono">${esc(r.effectiveFrom)}</td><td class="mono">${esc(r.effectiveTo||'—')}</td><td>${taxRuleBadge(r)}</td><td class="small">${r.sourceUrl?`<a href="${esc(r.sourceUrl)}" target="_blank" rel="noopener">${esc(t('Source'))}</a>`:''}</td><td class="align-right">${taxCanConfigure()?`${!r.verified?`<button type="button" class="btn btn-ghost btn-sm" data-tax-rule-verify="${esc(r.id)}">${esc(t('Verify'))}</button>`:''}${!r.effectiveTo?`<button type="button" class="btn btn-ghost btn-sm" data-tax-rule-end="${esc(r.id)}">${esc(t('End rule'))}</button>`:''}`:''}</td></tr>`).join('');
  const form=taxCanConfigure()?`<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Add Tax Rule'))}</h2></div><div class="card-body"><div class="form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px">
    <div class="field"><label class="field-label" for="taxRuleType">${esc(t('Tax type'))}</label><select class="field-select" id="taxRuleType"><option value="VAT">VAT</option><option value="TDS">TDS</option></select></div>
    <div class="field"><label class="field-label" for="taxRuleCategory">${esc(t('Category'))}</label><input class="field-input" id="taxRuleCategory" list="taxRuleCategories" placeholder="standard / rent / service"><datalist id="taxRuleCategories">${tdsCategories(state).map(c=>`<option value="${esc(c)}"></option>`).join('')}</datalist></div>
    <div class="field"><label class="field-label" for="taxRuleRate">${esc(t('Rate (%)'))}</label><input class="field-input" id="taxRuleRate" type="number" min="0" max="100" step="0.01"></div>
    <div class="field"><label class="field-label" for="taxRuleFrom">${esc(t('Effective from'))}</label><input class="field-input" id="taxRuleFrom" type="date"></div>
    <div class="field"><label class="field-label" for="taxRuleTo">${esc(t('Effective to'))}</label><input class="field-input" id="taxRuleTo" type="date"></div>
    <div class="field"><label class="field-label" for="taxRuleSource">${esc(t('Official source URL'))}</label><input class="field-input" id="taxRuleSource" placeholder="https://"></div>
    <div class="field" style="align-self:end"><button type="button" class="btn btn-secondary" data-tax-rule-add>${icon('plus')}<span>${esc(t('Add rule'))}</span></button></div>
  </div><p class="small muted" style="margin-top:8px">${esc(t('Rules are saved unverified. Add an official source and verify before filing.'))}</p></div></div>`:'';
  return `${form}<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Tax Rules'))}</h2><span class="badge">${rules.length}</span></div><div class="card-body" style="padding:0">${rows(['Type','Category','Rate','From','To','Status','Source',''],body)}</div></div>
  <p class="note note-caution">${esc(t('No rate is asserted by RatnaOS. Every rule must carry an official source before it is shown as verified.'))}</p>`;
}
function taxReports(){
  const from=taxUI.regFrom||'', to=taxUI.regTo||'';
  const reg=vatRegisters(state,from,to);
  const tds=[...state.tax.tdsEntries].sort((a,b)=>a.date.localeCompare(b.date));
  const exportCsv=(name,rows)=>{
    const csv=rows.map(r=>r.map(c=>`"${String(c??'').replace(/"/g,'""')}"`).join(',')).join('\\n');
    const blob=new Blob([csv],{type:'text/csv'});
    const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=name; a.click(); URL.revokeObjectURL(url);
  };
  const printReport=(title,html)=>{
    const w=window.open('','_blank'); if(!w) return;
    w.document.write(`<!doctype html><html><head><title>${title}</title><style>body{font-family:Arial,sans-serif;padding:24px;color:#111}h1{font-size:18px}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #999;padding:6px;font-size:12px}th{background:#eee}.right{text-align:right}.meta{margin:6px 0;font-size:12px}</style></head><body>${html}<script>window.print()</script></body></html>`); w.document.close();
  };
  const vatSalesHtml=`<h1>VAT Sales Register</h1><div class="meta">Period: ${from||'all'} to ${to||'all'}</div><table><tr><th>Date</th><th>Invoice</th><th>Customer</th><th>PAN</th><th class="right">Taxable</th><th class="right">VAT</th><th class="right">Total</th></tr>${reg.sales.map(r=>`<tr><td>${r.date}</td><td>${r.invoice}</td><td>${r.customer}</td><td>${r.pan||''}</td><td class="right">${taxMoney(r.taxable)}</td><td class="right">${taxMoney(r.vat)}</td><td class="right">${taxMoney(r.total)}</td></tr>`).join('')}<tr><td colspan="4"><strong>Total</strong></td><td class="right"><strong>${taxMoney(reg.salesTotals.taxable)}</strong></td><td class="right"><strong>${taxMoney(reg.salesTotals.vat)}</strong></td><td class="right"><strong>${taxMoney(reg.salesTotals.total)}</strong></td></tr></table>`;
  const vatPurHtml=`<h1>VAT Purchase Register</h1><div class="meta">Period: ${from||'all'} to ${to||'all'}</div><table><tr><th>Date</th><th>Invoice</th><th>Supplier</th><th>PAN</th><th class="right">Taxable</th><th class="right">VAT</th><th class="right">Total</th></tr>${reg.purchases.map(r=>`<tr><td>${r.date}</td><td>${r.invoice||''}</td><td>${r.supplier}</td><td>${r.pan||''}</td><td class="right">${taxMoney(r.taxable)}</td><td class="right">${taxMoney(r.vat)}</td><td class="right">${taxMoney(r.total)}</td></tr>`).join('')}<tr><td colspan="4"><strong>Total</strong></td><td class="right"><strong>${taxMoney(reg.purchaseTotals.taxable)}</strong></td><td class="right"><strong>${taxMoney(reg.purchaseTotals.vat)}</strong></td><td class="right"><strong>${taxMoney(reg.purchaseTotals.total)}</strong></td></tr></table>`;
  const tdsHtml=`<h1>TDS Deduction Report</h1><table><tr><th>Date</th><th>Category</th><th>Recipient</th><th>PAN</th><th class="right">Taxable</th><th class="right">Rate</th><th class="right">TDS</th><th>Status</th></tr>${tds.map(e=>`<tr><td>${e.date}</td><td>${e.category}</td><td>${e.recipient}</td><td>${e.pan||''}</td><td class="right">${taxMoney(e.taxable)}</td><td class="right">${e.rate}%</td><td class="right">${taxMoney(e.tds)}</td><td>${e.status}</td></tr>`).join('')}</table>`;
  return `<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('IRD Report Center'))}</h2></div><div class="card-body">
    <p class="note">${esc(t('Reports are generated from recorded transactions. Verify against current IRD forms before filing.'))}</p>
    <div class="detail-grid" style="margin-top:12px">
      <div class="card" style="padding:12px"><h3 class="card-title">VAT Sales Register</h3><div style="display:flex;gap:8px;margin-top:8px"><button class="btn btn-secondary btn-sm" data-tax-print="vatSales">${esc(t('Print/PDF'))}</button><button class="btn btn-ghost btn-sm" data-tax-csv="vatSales">${esc(t('CSV'))}</button></div></div>
      <div class="card" style="padding:12px"><h3 class="card-title">VAT Purchase Register</h3><div style="display:flex;gap:8px;margin-top:8px"><button class="btn btn-secondary btn-sm" data-tax-print="vatPur">${esc(t('Print/PDF'))}</button><button class="btn btn-ghost btn-sm" data-tax-csv="vatPur">${esc(t('CSV'))}</button></div></div>
      <div class="card" style="padding:12px"><h3 class="card-title">TDS Report</h3><div style="display:flex;gap:8px;margin-top:8px"><button class="btn btn-secondary btn-sm" data-tax-print="tds">${esc(t('Print/PDF'))}</button><button class="btn btn-ghost btn-sm" data-tax-csv="tds">${esc(t('CSV'))}</button></div></div>
    </div>
  </div></div>
  <script>window.__taxReports={vatSalesHtml:${JSON.stringify(vatSalesHtml)},vatPurHtml:${JSON.stringify(vatPurHtml)},tdsHtml:${JSON.stringify(tdsHtml)},reg:${JSON.stringify({sales:reg.sales,purchases:reg.purchases,tds})}};</script>`;
}
function taxCalendar(){
  ensureTax(state);
  const list=[...state.tax.calendar].sort((a,b)=>(a.filingDeadline||'').localeCompare(b.filingDeadline||''));
  const body=list.map(e=>{
    const today=new Date().toISOString().slice(0,10);
    const status=e.status||'upcoming';
    const badge=status==='paid'?kcBadge(t('Paid'),'badge-completed'):status==='overdue'?kcBadge(t('Overdue'),'badge-danger'):kcBadge(t(status),'badge-warn');
    return `<tr><td>${esc(e.taxName)}</td><td class="mono">${esc(e.period)}</td><td class="mono">${esc(e.filingDeadline)}</td><td class="mono">${esc(e.paymentDeadline)}</td><td class="mono align-right">${taxMoney(e.payable||0)}</td><td class="mono align-right">${taxMoney(e.paid||0)}</td><td>${badge}</td></tr>`;
  }).join('');
  const form=taxCanPost()?`<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Add Tax Calendar Event'))}</h2></div><div class="card-body"><div class="form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px">
    <div class="field"><label class="field-label">${esc(t('Tax name'))}</label><input class="field-input" id="tcName"></div>
    <div class="field"><label class="field-label">${esc(t('Period'))}</label><input class="field-input" id="tcPeriod"></div>
    <div class="field"><label class="field-label">${esc(t('Filing deadline'))}</label><input class="field-input" id="tcFiling" type="date"></div>
    <div class="field"><label class="field-label">${esc(t('Payment deadline'))}</label><input class="field-input" id="tcPayment" type="date"></div>
    <div class="field"><label class="field-label">${esc(t('Payable'))}</label><input class="field-input" id="tcPayable" type="number" min="0" step="0.01"></div>
    <div class="field"><label class="field-label">${esc(t('Paid'))}</label><input class="field-input" id="tcPaid" type="number" min="0" step="0.01"></div>
    <div class="field"><label class="field-label">${esc(t('Status'))}</label><select class="field-select" id="tcStatus"><option>upcoming</option><option>due soon</option><option>overdue</option><option>prepared</option><option>submitted</option><option>paid</option><option>verified</option></select></div>
    <div class="field" style="align-self:end"><button type="button" class="btn btn-secondary" data-tax-cal-add>${icon('plus')}<span>${esc(t('Add'))}</span></button></div>
  </div></div></div>`:'';
  return `${form}<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Tax Calendar'))}</h2><span class="badge">${list.length}</span></div><div class="card-body" style="padding:0">${rows(['Tax','Period','Filing deadline','Payment deadline','Payable','Paid','Status'],body)}</div></div>
  <p class="note note-caution">${esc(t('Deadlines must be verified against official IRD notices before relying on them.'))}</p>`;
}
function taxWorkspace(){
  ensureTax(state);
  const openPeriods=state.tax.vatPeriods.filter(p=>p.status!=='paid');
  const unverified=state.tax.rules.filter(r=>!r.verified);
  const tdsOpen=state.tax.tdsEntries.filter(e=>e.status!=='deposited');
  const overdue=state.tax.calendar.filter(e=>e.status==='overdue');
  return `<div class="metric-grid">
    ${card(t('Open VAT Periods'),openPeriods.length,t('Pending filing'),'reports')}
    ${card(t('Unverified Rules'),unverified.length,t('Needs verification'),'alert')}
    ${card(t('Open TDS'),tdsOpen.length,t('Not deposited'),'scale')}
    ${card(t('Overdue Filings'),overdue.length,t('Calendar'),'calendar')}
  </div>
  <div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('CA Review Checklist'))}</h2></div><div class="card-body">
    <ul class="small">
      <li>${esc(t('Review journal entries and trial balance'))}</li>
      <li>${esc(t('Reconcile VAT periods and deposits'))}</li>
      <li>${esc(t('Verify TDS categories and deposits'))}</li>
      <li>${esc(t('Prepare financial statements'))}</li>
      <li>${esc(t('Confirm tax calendar deadlines'))}</li>
    </ul>
  </div></div>
  <p class="note">${esc(t('Multi-client isolation requires backend; this workspace summarizes the active company.'))}</p>`;
}
function taxAuditor(){
  return `<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Auditor Workspace'))}</h2></div><div class="card-body">
    <p class="note">${esc(t('Auditors may add observations without modifying original transactions.'))}</p>
    <ul class="small">
      <li>${esc(t('Voucher verification'))}</li>
      <li>${esc(t('Bank reconciliation review'))}</li>
      <li>${esc(t('Inventory and metal reconciliation'))}</li>
      <li>${esc(t('Tax compliance review'))}</li>
      <li>${esc(t('Financial statement review'))}</li>
    </ul>
  </div></div>`;
}
function tax(){
  const panel=taxUI.tab==='purchases'?taxPurchases():taxUI.tab==='registers'?taxRegisters():taxUI.tab==='periods'?taxPeriods():taxUI.tab==='tds'?taxTds():taxUI.tab==='reports'?taxReports():taxUI.tab==='calendar'?taxCalendar():taxUI.tab==='workspace'?taxWorkspace():taxUI.tab==='auditor'?taxAuditor():taxUI.tab==='rules'?taxRules():taxOverview();
  return `
<div class="page-header"><div class="page-header-top"><div><h1 class="page-title">${PAGE_TITLES.tax[0]}</h1><p class="page-subtitle">${PAGE_TITLES.tax[1]}</p></div><div class="page-header-actions">${taxSummary(state).unverified?kcBadge(t('Needs Verification'),'badge-warn'):kcBadge(t('Rules verified'),'badge-completed')}</div></div></div>
<div class="tabs" style="margin:8px 0 16px;flex-wrap:wrap">${taxTabs()}</div>${panel}
<p class="small muted" style="margin-top:10px">${esc(t('Tax engine'))} v${state.tax.meta.version} · ${esc(t('Amounts stored as integer paisa'))}</p>`;
}

const KC_DATASETS={
  gems:{base:GEMSTONES,label:'Gemstones'},
  processes:{base:PROCESSES,label:'Processes & Designs'},
  currencies:{base:CURRENCIES,label:'Currencies'},
  standards:{base:INTERNATIONAL_STANDARDS,label:'International Standards'},
  terms:{base:REGIONAL_TERMS,label:'Regional Terminology'},
  units:{base:KC_UNITS,label:'Units'},
  metals:{base:METALS,label:'Metals'},
  gold:{base:KC_GOLD_PURITIES,label:'Gold Purity'},
  silver:{base:KC_SILVER_PURITIES,label:'Silver Purity'},
  tools:{base:TOOLS,label:'Tools'}
};
function kcCanEdit(){return !!(window.RatnaOS?.auth?.hasPermission?.('knowledge:write'));}
function kcOverrides(name){return state.kcOverrides?.[name]||{};}
function kcData(name,base){
  const ov=kcOverrides(name);
  return base.filter(r=>!ov[r.id]?.__deleted).map(r=>ov[r.id]?{...r,...ov[r.id]}:r)
    .concat(Object.entries(ov).filter(([id,o])=>o.__new&&!o.__deleted).map(([id,o])=>({...o,id})));
}
function kcEditBtns(name,id){
  if(!kcCanEdit()) return '';
  return `<div style="display:flex;gap:4px;justify-content:flex-end"><button type="button" class="btn btn-ghost btn-sm" data-kc-edit="${esc(name)}:${esc(id)}" title="${esc(t('Edit'))}">${icon('edit')}</button><button type="button" class="btn btn-ghost btn-sm" data-kc-del="${esc(name)}:${esc(id)}" title="${esc(t('Delete'))}">${icon('trash')}</button></div>`;
}
function kcAdminBar(name,label){
  if(!kcCanEdit()) return '';
  return `<div class="card section" style="padding:10px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><span class="small muted">${esc(t('Admin editing'))}: ${esc(t(label))}</span><button type="button" class="btn btn-secondary btn-sm" data-kc-new="${esc(name)}">${icon('plus')}<span>${esc(t('Add record'))}</span></button></div>`;
}
function kcStatus(r){
  if(r.needsVerification) return kcBadge(t('Needs Verification'),'badge-warn');
  if(r.status) return kcBadge(t(r.status),r.status==='Verified'?'badge-completed':'badge-info');
  return kcBadge(t('Reference'),'badge-info');
}
function kcGems(){
  const list=kcData('gems',GEMSTONES);
  const body=list.map(r=>`<tr><td><strong>${esc(kcName(r))}</strong> ${kcLang()==='en'?`<span class="muted small">${esc(r.en)}</span>`:''}</td><td>${esc(t(r.kind))}</td><td class="mono">${esc(r.mohs)}</td><td class="small muted">${esc(t(r.note)||r.note||'')}</td><td>${kcStatus(r)}</td>${kcCanEdit()?`<td>${kcEditBtns('gems',r.id)}</td>`:''}</tr>`).join('');
  return kcAdminBar('gems','Gemstones')+`<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Gemstones'))}</h2></div><div class="card-body" style="padding:0">${rows(kcCanEdit()?['Gemstone','Type','Mohs','Note','Status','']:['Gemstone','Type','Mohs','Note','Status'],body)}</div></div>
  <p class="note">${esc(t('Hardness and treatment notes are reference values. Always disclose synthetic, treated or lab-grown stones.'))}</p>`;
}
function kcProcesses(){
  const list=kcData('processes',PROCESSES);
  const body=list.map(r=>`<tr><td><strong>${esc(kcName(r))}</strong> ${kcLang()==='en'?`<span class="muted small">${esc(r.en)}</span>`:''}</td><td>${esc(t(r.group))}</td><td class="small muted">${esc(t(r.note)||r.note||'')}</td><td>${kcStatus(r)}</td>${kcCanEdit()?`<td>${kcEditBtns('processes',r.id)}</td>`:''}</tr>`).join('');
  return kcAdminBar('processes','Processes & Designs')+`<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Processes & Designs'))}</h2></div><div class="card-body" style="padding:0">${rows(kcCanEdit()?['Process','Group','Note','Status','']:['Process','Group','Note','Status'],body)}</div></div>`;
}
function kcCurrencies(){
  const list=kcData('currencies',CURRENCIES);
  const body=list.map(r=>`<tr><td class="mono"><strong>${esc(r.id)}</strong></td><td>${esc(kcName(r))}</td><td class="mono">${esc(r.symbol)}</td><td>${esc(r.countries)}</td><td class="mono align-right">${r.decimals}</td>${kcCanEdit()?`<td>${kcEditBtns('currencies',r.id)}</td>`:''}</tr>`).join('');
  return kcAdminBar('currencies','Currencies')+`<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Currencies'))}</h2></div><div class="card-body" style="padding:0">${rows(kcCanEdit()?['Code','Name','Symbol','Countries','Decimals','']:['Code','Name','Symbol','Countries','Decimals'],body)}</div></div>
  <p class="note note-caution">${esc(t('No exchange rates are stored. Invoice values always use your shop currency; convert using a rate you can document.'))}</p>`;
}
function kcStandards(){
  const list=kcData('standards',INTERNATIONAL_STANDARDS);
  const body=list.map(r=>`<tr><td><strong>${esc(kcName(r))}</strong> ${kcLang()==='en'?`<span class="muted small">${esc(r.en)}</span>`:''}</td><td class="mono">${esc(r.body)}</td><td>${esc(t(r.scope))}</td><td>${kcStatus(r)}</td>${kcCanEdit()?`<td>${kcEditBtns('standards',r.id)}</td>`:''}</tr>`).join('');
  return kcAdminBar('standards','International Standards')+`<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('International Standards'))}</h2></div><div class="card-body" style="padding:0">${rows(kcCanEdit()?['Standard','Body','Scope','Status','']:['Standard','Body','Scope','Status'],body)}</div></div>
  <p class="note">${esc(t('Standards are listed for reference. Verify the current edition and your local legal requirements before printing claims.'))}</p>`;
}
function kcMasters(){
  if(!kcCanEdit()) return `<p class="note note-caution">${esc(t('Only an administrator or manager can edit master data.'))}</p>`;
  return Object.entries(KC_DATASETS).map(([name,cfg])=>{
    const list=kcData(name,cfg.base);
    const body=list.map(r=>`<tr><td class="mono">${esc(r.id)}</td><td>${esc(kcName(r))}</td><td class="small muted">${esc((r.note||r.source||r.countries||r.scope||r.body||'').toString().slice(0,60))}</td><td>${kcStatus(r)}</td><td>${kcEditBtns(name,r.id)}</td></tr>`).join('');
    return `<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t(cfg.label))} <span class="badge">${list.length}</span></h2><button type="button" class="btn btn-secondary btn-sm" data-kc-new="${esc(name)}">${icon('plus')}<span>${esc(t('Add'))}</span></button></div><div class="card-body" style="padding:0">${rows(['ID','Name','Details','Status',''],body)}</div></div>`;
  }).join('');
}
function kcRingResultHTML(){
  const system=kcUI.ringSystem||'us';
  const size=kcUI.ringSize??'7';
  const mm=ringSizeToCircumference(size,system);
  const row=ringSizeNearest(mm);
  if(!row) return `<span class="muted">${esc(t('Enter a valid ring size'))}</span>`;
  return `<div class="small muted">${esc(t('Nearest circumference'))}</div><div class="mono" style="font-size:var(--fs-lg);font-weight:600">${row.circ.toFixed(1)} mm</div>
  <div class="small" style="margin-top:4px">${t('US')} ${esc(row.us)} · ${t('UK')} ${esc(row.uk)} · ${t('EU')} ${esc(row.eu)} · ${t('JP')} ${esc(row.jp)} · ${t('IN')} ${esc(row.india)}</div>
  <div class="small" style="color:var(--warning,#b45309);margin-top:6px">${esc(t('Reference only — confirm with a physical ring sizer.'))}</div>`;
}
function kcRingTools(){
  const sysOpts=[['us','US'],['uk','UK'],['india','IN'],['japan','JP'],['eu','EU']].map(([v,l])=>`<option value="${v}" ${((kcUI.ringSystem||'us')===v)?'selected':''}>${t(l)}</option>`).join('');
  const body=RING_SIZE_TABLE.map(r=>`<tr><td class="mono">${r.circ.toFixed(1)}</td><td class="mono">${esc(r.us)}</td><td class="mono">${esc(r.uk)}</td><td class="mono">${esc(r.eu)}</td><td class="mono">${esc(r.jp)}</td><td class="mono">${esc(r.india)}</td></tr>`).join('');
  return `<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Ring Size Finder'))}</h2><span class="badge badge-warn">${esc(t('Needs Verification'))}</span></div><div class="card-body">
    <div class="form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px">
      <div class="field"><label class="field-label" for="kcRingSystem">${esc(t('Ring system'))}</label><select class="field-select" id="kcRingSystem">${sysOpts}</select></div>
      <div class="field"><label class="field-label" for="kcRingSize">${esc(t('Ring size'))}</label><input class="field-input" id="kcRingSize" type="text" value="${esc(kcUI.ringSize??'7')}"></div>
    </div>
    <div id="kcRingResult" style="margin-top:14px;padding:14px 16px;background:var(--bg-surface);border:1px solid var(--border-subtle);border-radius:var(--radius-md)">${kcRingResultHTML()}</div>
  </div></div>
  <div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Ring Size Table'))}</h2></div><div class="card-body" style="padding:0">${rows(['Circumference (mm)','US','UK','EU','JP','IN'],body)}</div></div>
  <p class="note note-caution">${esc(t('Ring sizes differ by standard and finger shape. Measure circumference and confirm with a physical sizer before manufacturing.'))}</p>`;
}
function confirmationCard(){
  const items=CONFIRMATION_ITEMS;
  const done=state.settings.confirmations||{};
  const canConfirm=window.RatnaOS?.auth?.hasPermission?.('settings:backup');
  const body=items.map(it=>`<tr><td>${esc(kcName(it))}</td><td class="small muted">${esc(t(it.use))}</td><td>${done[it.id]?kcBadge(t('Confirmed'),'badge-completed'):kcBadge(t('Unconfirmed'),'badge-warn')}</td><td class="align-right">${canConfirm?`<button type="button" class="btn btn-ghost btn-sm" data-confirm-toggle="${esc(it.id)}">${done[it.id]?esc(t('Revoke')):esc(t('Confirm'))}</button>`:''}</td></tr>`).join('');
  return `<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Local Confirmation'))}</h2>${pendingConfirmations().length?kcBadge(t('Action needed'),'badge-warn'):kcBadge(t('Confirmed'),'badge-completed')}</div><div class="card-body" style="padding:0">${rows(['Item','Used for','Status',''],body)}</div><div class="card-body"><p class="small muted" style="margin:0">${esc(t('Confirm weight factors, hallmarking and tax details with your local authority or accountant before using them on invoices.'))}</p></div></div>`;
}
function pendingConfirmations(){
  const done=state.settings.confirmations||{};
  return CONFIRMATION_ITEMS.filter(it=>!done[it.id]);
}
function kcCatalogue(){
  const catCards=JEWELLERY_CATALOGUE.map(cat=>`
    <div class="card" style="padding:16px 18px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px">
        <div><div style="font-weight:600;font-size:var(--fs-md)">${esc(kcName(cat))}</div>${kcLang()==='en'?`<div class="small muted">${esc(cat.en)}</div>`:''}</div>
        ${kcBadge(`${cat.types.length} ${t('Types')}`)}
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:6px">${cat.types.map(ty=>`<span class="badge" title="${esc(ty.en)}">${esc(kcName(ty))}${ty.needsVerification?' *':''}</span>`).join('')}</div>
    </div>`).join('');
  const collCards=REGIONAL_COLLECTIONS.map(c=>`
    <div class="card" style="padding:14px 16px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><div style="font-weight:600">${esc(kcName(c))}</div>${c.needsVerification?kcBadge(t('Needs Verification'),'badge-warn'):kcBadge(t(c.id))}</div>
      <div class="small muted" style="margin-top:6px">${(kcLang()==='ne'&&c.itemsNe?c.itemsNe:c.items).map(esc).join(' · ')}</div>
    </div>`).join('');
  return `
    <div class="section"><div class="section-title">${esc(t('Categories'))}</div><div class="card-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:14px">${catCards}</div></div>
    <div class="section"><div class="section-title">${esc(t('Regional Collections'))}</div><div class="card-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:14px">${collCards}</div></div>
    <p class="note">* ${esc(t('Items marked with an asterisk need local verification before use in an invoice or catalogue.'))}</p>`;
}
function kcMetals(){
  const metalRows=METALS.map(m=>`<tr><td><strong>${esc(kcName(m))}</strong> ${kcLang()==='en'?`<span class="muted small">${esc(m.en)}</span>`:''}</td><td class="mono">${esc(m.symbol)}</td><td class="mono align-right">${m.density.toFixed(2)}</td></tr>`).join('');
  const goldRows=KC_GOLD_PURITIES.map(p=>`<tr><td class="mono">${esc(p.label)}</td><td class="mono align-right">${p.fineness}</td><td>${esc(kcLang()==='en'?p.label:p.karat+'K')}</td><td class="small muted">${esc(t(p.note||''))}</td></tr>`).join('');
  const silverRows=KC_SILVER_PURITIES.map(p=>`<tr><td class="mono">${esc(t(p.label))}</td><td class="mono align-right">${p.fineness}</td><td>${p.needsVerification?kcBadge(t('Needs Verification'),'badge-warn'):kcBadge(t('Verified'))}</td></tr>`).join('');
  return `
    <div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Metals'))}</h2></div><div class="card-body" style="padding:0">${rows(['Metal','Symbol','Density (g/cm³)'],metalRows)}</div></div>
    <div class="layout-2col section" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px">
      <div class="card"><div class="card-header"><h2 class="card-title">${esc(t('Gold Purity'))}</h2></div><div class="card-body" style="padding:0">${rows(['Karat','Fineness (‰)','Label','Notes'],goldRows)}</div></div>
      <div class="card"><div class="card-header"><h2 class="card-title">${esc(t('Silver Purity'))}</h2></div><div class="card-body" style="padding:0">${rows(['Standard','Fineness (‰)','Status'],silverRows)}</div></div>
    </div>
    <p class="note note-caution">${esc(t('Karat measures gold purity; carat measures gemstone mass. They are never interchangeable.'))}</p>`;
}
function kcMeasurements(){
  return MEASUREMENT_TYPES.map(mt=>{
    const units=KC_UNITS.filter(u=>u.type===mt.id);
    if(!units.length) return '';
    const body=units.map(u=>`<tr><td><strong>${esc(kcName(u))}</strong> ${kcLang()==='en'?`<span class="muted small">${esc(u.en)}</span>`:''}</td><td class="mono">${esc(u.abbr)}</td><td class="mono align-right">${u.toBase}</td><td>${u.scope.length?esc(u.scope.join(', ')):esc(t('International'))}</td><td class="small muted">${esc(t(u.source||''))}</td><td>${u.needsVerification?kcBadge(t('Needs Verification'),'badge-warn'):u.regional?kcBadge(t('Regional unit'),'badge-info'):kcBadge(t('Verified'))}</td></tr>`).join('');
    return `<div class="card section"><div class="card-header"><h2 class="card-title">${esc(kcName(mt))}</h2></div><div class="card-body" style="padding:0">${rows(['Unit','Abbr','Factor to base','Scope','Source','Status'],body)}</div></div>`;
  }).join('')+`<p class="note">${esc(t('Factors convert to each type’s base unit. Traditional units differ by region — confirm local definitions.'))}</p>`;
}
function kcConverter(){
  const types=MEASUREMENT_TYPES.filter(mt=>KC_UNITS.some(u=>u.type===mt.id));
  const ringRows=RING_SIZE_SYSTEMS.map(s=>`<tr><td>${esc(kcName(s))}</td><td>${s.verified?kcBadge(t('Verified'),'badge-completed'):kcBadge(t('Needs Verification'),'badge-warn')}</td><td class="small muted">${esc(t(s.note||''))}</td></tr>`).join('');
  return `
    <div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Unit Converter'))}</h2></div><div class="card-body">
      <form class="form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px" onsubmit="return false">
        <div class="field"><label class="field-label" for="kcConvType">${esc(t('Measurement Type'))}</label><select class="field-select" id="kcConvType" name="kcConvType">${types.map(mt=>`<option value="${esc(mt.id)}" ${mt.id===kcUI.type?'selected':''}>${esc(kcName(mt))}</option>`).join('')}</select></div>
        <div class="field"><label class="field-label" for="kcConvValue">${esc(t('Value'))}</label><input class="field-input" id="kcConvValue" name="kcConvValue" type="number" step="any" value="${esc(kcUI.value)}"></div>
        <div class="field"><label class="field-label" for="kcConvFrom">${esc(t('From'))}</label><select class="field-select" id="kcConvFrom" name="kcConvFrom">${kcUnitOptions(kcUI.type)}</select></div>
        <div class="field"><label class="field-label" for="kcConvTo">${esc(t('To'))}</label><select class="field-select" id="kcConvTo" name="kcConvTo">${kcUnitOptionsTo(kcUI.type)}</select></div>
      </form>
      <div id="kcConvResult" style="margin-top:16px;padding:14px 16px;background:var(--bg-surface);border:1px solid var(--border-subtle);border-radius:var(--radius-md);min-height:52px;display:flex;align-items:center">${kcConvertResult()}</div>
      <p class="small muted" style="margin-top:10px">${esc(t('Conversions stay within one measurement type. Karat (purity) and carat (mass) are separate types and cannot be converted into each other.'))}</p>
    </div></div>
    <div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Ring Size Systems'))}</h2></div><div class="card-body" style="padding:0">${rows(['System','Status','Notes'],ringRows)}</div></div>
    ${kcRingTools()}`;
}
function kcTools(){
  const body=TOOLS.map(tool=>`<tr><td><strong>${esc(kcName(tool))}</strong> ${kcLang()==='en'?`<span class="muted small">${esc(tool.en)}</span>`:''}</td><td class="small muted">${esc(t(tool.use))}</td></tr>`).join('');
  return `<div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Workshop Tools'))}</h2></div><div class="card-body" style="padding:0">${rows(['Tool','Use'],body)}</div></div>
  <p class="note">${esc(t('Tool names are transliterated where no settled local trade term exists. Confirm with your workshop before printing labels.'))}</p>`;
}
function kcRegional(){
  const regionCards=Object.values(REGIONS).map(r=>`
    <div class="card" style="padding:16px 18px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><div style="font-weight:600;font-size:var(--fs-md)">${esc(kcName({en:r.country,ne:r.countryNe,hi:r.countryHi}))}</div>${kcBadge(r.code,'badge-info')}</div>
      <div class="small muted" style="margin-top:8px;display:grid;gap:4px">
        <div><strong>${esc(t('Currency'))}:</strong> ${esc(r.currency)} (${esc(r.symbol)})</div>
        <div><strong>${esc(t('Tax'))}:</strong> ${esc(r.tax.label)} — ${esc(t(r.tax.status))}</div>
        <div><strong>${esc(t('Fiscal Year'))}:</strong> ${esc(t(r.fiscalYear))}</div>
        <div><strong>${esc(t('Trade Units'))}:</strong> ${esc(r.tradeUnits.map(u=>t(u)).join(', '))}</div>
        <div><strong>${esc(t('Hallmarking'))}:</strong> ${esc(r.hallmark.authority)} — ${esc(t(r.hallmark.status))}</div>
        <div><strong>${esc(t('Invoice Fields'))}:</strong> ${esc(r.invoice.fields.map(f=>t(f)).join(', '))}</div>
      </div>
      <div class="small muted" style="margin-top:8px">${r.notes.map(n=>`<div>• ${esc(t(n))}</div>`).join('')}</div>
    </div>`).join('');
  const termRows=REGIONAL_TERMS.map(term=>`<tr><td>${esc(kcName(term))}</td><td class="muted small">${esc(term.en)}</td><td>${kcBadge(term.region,'badge-info')}</td><td>${esc(t(term.kind)||term.kind)}</td><td class="small muted">${esc(term.note||'')}${term.needsVerification?' '+kcBadge(t('Needs Verification'),'badge-warn'):''}</td></tr>`).join('');
  return `
    <div class="section"><div class="section-title">${esc(t('Regional Config'))}</div><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:14px">${regionCards}</div></div>
    <div class="card section"><div class="card-header"><h2 class="card-title">${esc(t('Regional Terminology'))}</h2></div><div class="card-body" style="padding:0">${rows(['Term','English','Region','Kind','Notes'],termRows)}</div></div>
    <p class="note note-caution">${esc(t('Tax rates, hallmarks and certification details must be verified against current official sources before use on invoices.')).replace('Tax rates','Tax rates')}</p>`;
}
function openKcEditor(name,id){
  const cfg=KC_DATASETS[name]; if(!cfg) return;
  const rec=id?kcData(name,cfg.base).find(r=>r.id===id):{id:'',en:'',ne:'',hi:'',note:''};
  if(!rec) return;
  const modal=document.createElement('div'); modal.className='modal-overlay';
  modal.innerHTML=`<div class="modal" style="max-width:640px"><div class="modal-header"><h3 class="modal-title">${esc(t('Edit master record'))} — ${esc(t(cfg.label))}</h3><button class="modal-close" data-close-modal>×</button></div><div class="modal-body"><p class="small muted">${esc(t('Edit the JSON fields. Keep the structure valid.'))}</p><textarea class="field-textarea" id="kcEditJson" style="min-height:320px;font-family:var(--font-mono);font-size:var(--font-xs)">${esc(JSON.stringify(rec,null,2))}</textarea></div><div class="modal-footer"><button type="button" class="btn btn-champagne" data-kc-save="${esc(name)}:${esc(id)}">${esc(t('Save'))}</button><button type="button" class="btn btn-ghost" data-close-modal>${esc(t('Cancel'))}</button></div></div>`;
  document.body.appendChild(modal);
  modal.querySelectorAll('[data-close-modal]').forEach(b=>b.addEventListener('click',()=>modal.remove()));
  modal.addEventListener('click',ev=>{if(ev.target===modal)modal.remove();});
}

// Dynamic page module cache (populated by preloadPageModules at module level)
const pageModuleCache = {};

function loadPageModule(pageName) {
  return pageModules[pageName] || null;
}

function render() {
  // Preserve focus & caret across innerHTML rebuild
  const activeEl = document.activeElement;
  const focusId = activeEl && activeEl.id && document.getElementById(activeEl.id) === activeEl ? activeEl.id : null;
  let caretStart = null, caretEnd = null;
  if (focusId) { try { caretStart = activeEl.selectionStart; caretEnd = activeEl.selectionEnd; } catch (_) {} }
  const scrollTop = window.scrollY;

  ensureAccounting(state);
  ensureTax(state);
  // Check authentication
  if (!window.RatnaOS?.auth?.isAuthenticated()) {
    if (tab === 'onboard') {
      // Allow onboarding for unauthenticated users
    } else {
      renderLoginPage();
      return;
    }
  } else if (tab === 'onboard') {
    // Already authenticated — redirect to dashboard
    tab = 'dashboard';
  }
  const currentUser = window.RatnaOS.auth.getCurrentUser();
  const allowedTabs = getAllowedTabs();
  // Redirect to first allowed tab if current tab not allowed
  if (!allowedTabs.includes(tab)) {
    tab = allowedTabs[0] || 'dashboard';
  }

  // Restore POS draft into state once per POS entry
  if (tab === 'pos') {
    if (!render.__posDraftLoaded) { loadPOSDraftIntoState(); render.__posDraftLoaded = true; }
  } else {
    render.__posDraftLoaded = false;
  }

  // Load page module from pre-loaded cache (synchronous)
  let pageHtml = '';
  try {
    if (tab === 'accounting') {
      pageHtml = accounting();
    } else if (tab === 'tax') {
      pageHtml = tax();
    } else {
      const pageFn = loadPageModule(tab) || (() => `<div class="card"><div class="card-body">${t('Page not available')}</div></div>`);
      pageHtml = pageFn();
    }
  } catch (e) {
    console.error(`[render] Page module error for tab '${tab}':`, e);
    pageHtml = `<div class="card"><div class="card-body">${t('Page error')}: ${esc(String(e.message||e))}</div></div>`;
  }

  document.querySelector('#app').innerHTML=`
<div class="app">
  <div class="sidebar-backdrop ${sidebarOpen?'show':''}" id="sidebarBackdrop" aria-hidden="true"></div>
  <aside class="sidebar ${sidebarOpen?'open':''}" id="sidebar" role="navigation" aria-label="${esc(t('Main navigation'))}">
    <div class="sidebar-header"><div class="sidebar-logo">${icon('gem')}</div><span class="sidebar-title">RatnaOS</span><button class="sidebar-close" id="sidebarClose" aria-label="${esc(t('Close menu'))}">${icon('close')}</button></div>
    <nav class="sidebar-nav">
      ${renderSidebarNav(allowedTabs)}
    </nav>
    <div class="sidebar-footer"><div class="sidebar-version">v0.1.0</div></div>
  </aside>
  <header class="header" role="banner"><div class="header-left"><button class="sidebar-toggle" id="sidebarToggle" aria-label="${esc(t('Toggle sidebar'))}" aria-expanded="${sidebarOpen}">${icon('menu')}</button><div class="header-emblem" aria-hidden="true">${icon('gem')}</div></div><div class="header-right"><div class="header-actions"><div class="lang-switch" role="group" aria-label="${esc(t('Language'))}">${[['en','EN'],['ne','ने'],['hi','हि']].map(([code,label])=>`<button type="button" class="lang-btn ${getLanguage()===code?'active':''}" data-lang-set="${code}" title="${esc(LOCALES[code]?.native||label)}" aria-pressed="${getLanguage()===code?'true':'false'}">${label}</button>`).join('')}</div><button class="icon-btn tooltip" data-tab="inventory" data-tooltip="${esc(t('Search inventory'))}" aria-label="${esc(t('Search inventory'))}">${icon('search')}</button><button class="icon-btn tooltip" data-tab="production" data-tooltip="${esc(t('Notifications'))}" aria-label="${esc(t('Notifications'))}">${icon('bell')}</button></div><div class="user-info"><span class="small muted">${esc(currentUser?.name||'User')}</span><span class="badge" style="font-size:var(--fs-2xs)">${esc(t(currentUser?.role||''))}</span></div><button class="btn btn-ghost btn-sm" data-auth-logout>${icon('logout')}<span>${t('Logout')}</span></button></div></header>
  <main class="main" id="mainContent" role="main">

    ${pageHtml}
  </main>
</div>`;
  document.title=`${PAGE_TITLES[tab]?PAGE_TITLES[tab][0]:tab} · RatnaOS`;
  localizeDom(document.querySelector('#app'));
  bindDynamicUI();

  // Restore saved form drafts per view change
  const draftViewKey = [tab, state.productionView || '', state.productionViewId || '', state.karigarView || '', state.karigarEditId || '', state.karigarSelectedJobId || ''].join('|');
  if (render.__draftKey !== draftViewKey) { render.__draftKey = draftViewKey; restoreDraftsIn(document.getElementById('app')); }
  if (tab === 'pos') { restorePOSDraftDOM(); refreshPOSUI(); }
  if (tab === 'metals') { updateMetalTxnPreview(); updateExchangePreview(); }
  else if (tab === 'exchange') { updateExchangePreview(); }

  // Restore focus & caret to the same control after the rebuild.
  if (focusId) {
    const restored = document.getElementById(focusId);
    if (restored) {
      restored.focus({ preventScroll: true });
      if (caretStart != null) { try { restored.setSelectionRange(caretStart, caretEnd); } catch (_) {} }
    }
  }
  if (focusId && scrollTop) window.scrollTo(0, scrollTop);
}

window.RatnaOS.render = render;





function bindDynamicUI(){
  // populate select labels if needed; nothing heavy
  // Update last backup time on settings page
  const lastBackupEl = document.getElementById('lastBackupTime');
  if (lastBackupEl && window.RatnaOS?.backup) {
    const backups = window.RatnaOS.backup.list();
    if (backups.length > 0) {
      const last = backups[0];
      lastBackupEl.textContent = fmtDateTime(last.timestamp);
    } else {
      lastBackupEl.textContent = t('No backups yet');
    }
  }
}

function resetItemForm(){
  const form=document.getElementById('itemForm'); if(!form) return;
  form.reset(); form.dataset.editId=''; const btn=document.getElementById('submitBtnText'); if(btn) btn.textContent='Add to Inventory';
  const cancel=document.querySelector('[data-inv-cancel]'); if(cancel) cancel.style.display='none';
  const stone=document.getElementById('stoneDetailsRows'); if(stone) stone.innerHTML='';
  const prev=document.getElementById('imagePreview'); if(prev) prev.innerHTML='';
  ['sku','barcode','qrCode','netWeight','wastageWeight','costPrice','marginPercent'].forEach(id=>{const el=document.getElementById(id); if(el) el.setAttribute('readonly','true');});
  // Reset to gold category defaults
  document.getElementById('itemCategory').value='gold';
  document.querySelectorAll('#itemTypeTabs .tab').forEach(t=>t.classList.toggle('active',t.dataset.cat==='gold'));
  toggleStoneSection('gold');
  updateMetalTypeDropdown('gold');
  // Clear draft on successful submit/reset
  localStorage.removeItem('ratnaos_inventory_draft');
}

function saveItemDraft(){
  const form=document.getElementById('itemForm'); if(!form) return;
  const data = Object.fromEntries(new FormData(form).entries());
  // Also capture stone details
  const stoneDetails=[]; document.querySelectorAll('#stoneDetailsRows .stone-detail-row').forEach(row=>{const idx=row.dataset.idx; stoneDetails.push({idx, type: row.querySelector(`[name="stoneType_${idx}"]`)?.value, qty: row.querySelector(`[name="stoneQty_${idx}"]`)?.value, weight: row.querySelector(`[name="stoneWt_${idx}"]`)?.value, unit: row.querySelector(`[name="stoneUnit_${idx}"]`)?.value, rate: row.querySelector(`[name="stoneRate_${idx}"]`)?.value, setting: row.querySelector(`[name="stoneSetting_${idx}"]`)?.value});});
  data.stoneDetails = stoneDetails;
  data.editId = form.dataset.editId;
  data.category = document.getElementById('itemCategory')?.value;
  localStorage.setItem('ratnaos_inventory_draft', JSON.stringify(data));
}

function loadItemDraft(){
  const form=document.getElementById('itemForm'); if(!form) return;
  try {
    const draft = JSON.parse(localStorage.getItem('ratnaos_inventory_draft') || '{}');
    if(!draft || !draft.name) return;
    Object.entries(draft).forEach(([key, val]) => {
      if(key === 'stoneDetails') return;
      const el = document.getElementById(key) || form.querySelector(`[name="${key}"]`);
      if(el) el.value = val;
    });
    if(draft.stoneDetails && draft.stoneDetails.length){
      const wrap=document.getElementById('stoneDetailsRows'); if(wrap){wrap.innerHTML=''; draft.stoneDetails.forEach(st=>addStoneRow(st, st.idx));}
    }
    if(draft.category) document.getElementById('itemCategory').value = draft.category;
    if(draft.editId) form.dataset.editId = draft.editId;
    updateCalculatedFields();
    notify(t('Draft restored'), 'info');
  } catch(e) { console.warn('Draft load failed', e); }
}

// Auto-save draft on input/change
document.addEventListener('input', e => { if(e.target.closest('#itemForm')) saveItemDraft(); }, {passive: true});
document.addEventListener('change', e => { if(e.target.closest('#itemForm')) saveItemDraft(); }, {passive: true});

// ============================================================
// GENERIC FORM DRAFTS — auto-save + restore
// Covers metal txn, exchange, karigar profile, production job,
// and the job issue/return/QC modals.
// ============================================================
const DRAFT_FORMS = new Set(['metalTxnForm','exchange','karigarForm','jobForm','jobIssueModalForm','jobReturnModalForm','jobQCForm','jobUpdateForm','jobCreateForm','jobIssueForm','jobReturnForm']);
const DRAFT_PREFIX = 'ratnaos-draft:';
function draftKey(formId){ return DRAFT_PREFIX + formId; }
function saveFormDraft(form){
  if(!form || !form.id || !DRAFT_FORMS.has(form.id)) return;
  const values = {};
  try { new FormData(form).forEach((v,k)=>{ if(k) values[k]=v; }); } catch(_) { return; }
  try { localStorage.setItem(draftKey(form.id), JSON.stringify({ values, editId: form.dataset.editId || '', jobId: form.dataset.jobId || '', ts: Date.now() })); } catch(_) {}
}
function clearFormDraft(formId){ try { localStorage.removeItem(draftKey(formId)); } catch(_) {} }
function restoreFormDraft(form){
  if(!form || !form.id || !DRAFT_FORMS.has(form.id)) return;
  let d = null;
  try { d = JSON.parse(localStorage.getItem(draftKey(form.id)) || 'null'); } catch(_) { return; }
  if(!d || !d.values) return;
  let applied = false;
  Object.entries(d.values).forEach(([k,v]) => {
    let el = null;
    try { el = form.querySelector('[name="' + k.replace(/\\/g,'\\\\').replace(/"/g,'\\"') + '"]'); } catch(_) {}
    if(!el){ const byId = document.getElementById(k); if(byId && form.contains(byId)) el = byId; }
    if(el && typeof el.value === 'string'){ el.value = v; applied = true; }
  });
  if(d.editId && form.id === 'karigarForm'){
    const cur = form.dataset.editId || '';
    if(cur === (d.editId || '')) form.dataset.editId = d.editId;
    else return;
  }
  if(d.jobId && form.dataset.jobId !== undefined) form.dataset.jobId = d.jobId;
  if(applied) form.dataset.draftRestored = '1';
}
function restoreDraftsIn(scope){
  const root = scope || document;
  root.querySelectorAll('form[id]').forEach(f => { if(!f.dataset.draftRestored) restoreFormDraft(f); });
}
document.addEventListener('input', e => { const f = e.target.closest('form[id]'); if(f) saveFormDraft(f); }, {passive:true});
document.addEventListener('change', e => { const f = e.target.closest('form[id]'); if(f) saveFormDraft(f); }, {passive:true});

// ---- POS draft (cart + discount + customer + payments) ----
const POS_DRAFT_KEY = 'ratnaos-pos-draft';
function posPaymentsFromDOM(){
  const wrap = document.getElementById('posPaymentRows');
  if(!wrap) return [];
  return [...wrap.querySelectorAll('.payment-row')].map(r => ({ method: r.querySelector('[name="payMethod"]')?.value || 'Cash', amount: r.querySelector('[name="payAmount"]')?.value || '' }));
}
function savePOSDraft(){
  if(tab !== 'pos') return;
  const d = { cart: state.posCart || [], extraDiscount: num(document.getElementById('posExtraDiscount')?.value || 0), customerId: document.getElementById('posCustomerSelect')?.value || '', payments: posPaymentsFromDOM(), ts: Date.now() };
  try { localStorage.setItem(POS_DRAFT_KEY, JSON.stringify(d)); } catch(_) {}
}
function clearPOSDraft(){ try { localStorage.removeItem(POS_DRAFT_KEY); } catch(_) {} }
function loadPOSDraftIntoState(){
  let d = null;
  try { d = JSON.parse(localStorage.getItem(POS_DRAFT_KEY) || 'null'); } catch(_) {}
  if(!d || !Array.isArray(d.cart)) return;
  state.posCart = d.cart;
  state.posExtraDiscount = num(d.extraDiscount || 0);
  render.__posDraftPayments = Array.isArray(d.payments) ? d.payments : [];
  render.__posDraftCustomer = d.customerId || '';
}
function restorePOSDraftDOM(){
  const disc = document.getElementById('posExtraDiscount');
  if(disc && state.posExtraDiscount) disc.value = String(state.posExtraDiscount);
  const cust = document.getElementById('posCustomerSelect');
  if(cust && render.__posDraftCustomer) cust.value = render.__posDraftCustomer;
  const wrap = document.getElementById('posPaymentRows');
  if(wrap && Array.isArray(render.__posDraftPayments) && render.__posDraftPayments.length){
    wrap.innerHTML = render.__posDraftPayments.map(p => `<div class="payment-row" style="display:flex;gap:8px;margin-bottom:8px"><select class="field-select" name="payMethod" style="flex:1">${PAYMENT_METHODS.map(m => `<option value="${esc(m)}" ${p.method === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select><input class="field-input" name="payAmount" type="number" style="width:120px" min="0" step="0.01" value="${esc(p.amount)}"><button type="button" class="btn btn-ghost btn-sm" data-pos-remove-pay>×</button></div>`).join('');
  }
}
function refreshPOSUI(){
  const cart = state.posCart || [];
  const extra = Math.min(100, Math.max(0, num(document.getElementById('posExtraDiscount')?.value || 0)));
  state.posExtraDiscount = extra;
  cart.forEach((c, idx) => {
    const qty = Math.max(1, num(c.qty) || 1);
    c.qty = qty;
    const subtotal = roundCurrency2(num(c.basePrice) * qty);
    const discount = roundCurrency2(subtotal * extra / 100);
    const gross = roundCurrency2(subtotal - discount);
    const tax = calcTax(gross);
    const inclusive = state.settings.taxInclusive !== false;
    const taxable = inclusive ? roundCurrency2(gross - tax) : gross;
    const total = inclusive ? gross : roundCurrency2(gross + tax);
    Object.assign(c, { subtotal, discount, taxable, tax, total });
    const cell = document.querySelector('[data-pos-line-total="' + idx + '"]');
    if(cell) cell.textContent = money(total);
  });
  const totals = calcCartTotals(cart);
  const setSum = (k,v) => { const el = document.querySelector('[data-pos-sum="' + k + '"]'); if(el) el.textContent = money(v); };
  setSum('subtotal', totals.subtotal); setSum('discount', totals.discount); setSum('tax', totals.tax); setSum('total', totals.total);
  const cnt = document.getElementById('posCartCount'); if(cnt) cnt.textContent = String(cart.length);
  const rowsEls = document.querySelectorAll('#posPaymentRows .payment-row');
  if(rowsEls.length === 1){
    const amt = rowsEls[0].querySelector('[name="payAmount"]');
    if(amt && !amt.dataset.touched) amt.value = totals.total.toFixed(2);
  }
  updatePaymentSummary();
  savePOSDraft();
}
function updateMetalTxnPreview(){
  const f = document.getElementById('metalTxnForm'); if(!f) return;
  const weight = num(f.querySelector('[name="metalWeight"]')?.value);
  const unit = f.querySelector('[name="metalUnit"]')?.value || 'gram';
  const rate = num(f.querySelector('[name="metalRate"]')?.value);
  const grams = toGram(weight, unit);
  const value = rnd(grams * rate);
  const out = document.getElementById('metalTxnPreview');
  if(out) out.innerHTML = (grams > 0 && rate > 0)
    ? `${t('Total Value')}: <strong>${money(value)}</strong> <span class="muted">(${grams.toFixed(3)} g × ${money(rate)})</span>`
    : `<span class="muted">${t('Enter weight and rate to preview the value')}</span>`;
  const mv = f.querySelector('[name="metalValue"]');
  if(mv && !mv.value && grams > 0 && rate > 0) mv.value = value.toFixed(2);
}
function updateExchangePreview(){
  const f = document.getElementById('exchange'); if(!f) return;
  const weight = num(f.querySelector('[name="weight"]')?.value);
  const purity = num(f.querySelector('[name="purity"]')?.value) || 24;
  const rate = num(f.querySelector('[name="rate"]')?.value);
  const deduction = num(f.querySelector('[name="deduction"]')?.value);
  const value = rnd(weight * purity / 24 * rate - deduction);
  const out = document.getElementById('exchangePreview');
  if(out) out.innerHTML = weight > 0
    ? `${t('Estimated Value')}: <strong>${money(value)}</strong> <span class="muted">(${weight.toFixed(3)} g × ${purity}K × ${money(rate)}${deduction ? ' − ' + money(deduction) : ''})</span>`
    : `<span class="muted">${t('Enter weight and rate to preview the value')}</span>`;
}

// Load draft when inventory tab opens
function toggleStoneSection(category){
  const sec=document.getElementById('stoneDetailsSection');
  if(sec) sec.style.display=(category==='diamond'||category==='gemstone')?'block':'none';
}

function addStoneRow(stone={},index=null){
  const idx=index!==null?index:Date.now(); const wrap=document.getElementById('stoneDetailsRows'); if(!wrap) return;
  const stoneTypeOpts=STONE_TYPES.map(s=>`<option value="${esc(s)}" ${stone.type===s?'selected':''}>${esc(s)}</option>`).join('');
  const unitOpts=Object.keys(UNITS).map(u=>`<option value="${esc(u)}" ${(stone.unit||'carat')===u?'selected':''}>${esc(u)}</option>`).join('');
  wrap.insertAdjacentHTML('beforeend',`<div class="stone-detail-row" data-idx="${idx}" style="display:grid;grid-template-columns:1.4fr .7fr 1fr 1fr 1fr 1fr auto;gap:8px;margin-bottom:8px"><select class="field-select" name="stoneType_${idx}">${stoneTypeOpts}</select><input class="field-input" name="stoneQty_${idx}" type="number" value="${stone.qty||1}" min="1"><input class="field-input" name="stoneWt_${idx}" type="number" value="${stone.weight||''}" min="0" step="0.001"><select class="field-select" name="stoneUnit_${idx}">${unitOpts}</select><input class="field-input" name="stoneRate_${idx}" type="number" value="${stone.rate||''}" min="0" step="0.01"><input class="field-input" name="stoneSetting_${idx}" type="number" value="${stone.setting||0}" min="0" step="0.01"><button type="button" class="btn btn-ghost btn-sm" data-del-stone-row="${idx}">×</button></div>`);
}
function updateCalculatedFields(){
  const g=id=>document.getElementById(id);
  if(!g('grossWeight')) return;
  const gross=num(g('grossWeight').value), stone=num(g('stoneWeight').value), net=rnd(gross-stone);
  if(g('netWeight')) g('netWeight').value=net.toFixed(3);
  const purity=num(String(g('purity')?.value||'22').replace('K','').replace('PT',''));
  const makingCharge=num(g('makingCharge')?.value), wastagePercent=num(g('wastagePercent')?.value), sellingPrice=num(g('sellingPrice')?.value);
  const wastageWeight=rnd(net*wastagePercent/100); if(g('wastageWeight')) g('wastageWeight').value=wastageWeight.toFixed(3);
  const metalType=g('metalType')?.value||'Gold';
  const metalRate=metalType==='Silver'?num(state.rates.silver):num(state.rates.gold);
  const fineWeight=rnd(net*purity/24); const metalCost=rnd(fineWeight*metalRate); const wastageCost=rnd(metalCost*wastagePercent/100);
  let stoneCost=0; document.querySelectorAll('#stoneDetailsRows .stone-detail-row').forEach(row=>{const wt=num(row.querySelector('[name^="stoneWt_"]')?.value); const rate=num(row.querySelector('[name^="stoneRate_"]')?.value); const setting=num(row.querySelector('[name^="stoneSetting_"]')?.value); stoneCost+=rnd(wt*rate+setting);});
  const costPrice=rnd(metalCost+wastageCost+makingCharge+stoneCost); if(g('costPrice')) g('costPrice').value=costPrice.toFixed(2);
  if(sellingPrice>0 && g('marginPercent')) g('marginPercent').value=rnd((sellingPrice-costPrice)/sellingPrice*100).toFixed(1);
}
function updateMetalTypeDropdown(category){
  const select=document.getElementById('metalType');
  if(!select) return;
  const types=METAL_TYPES_BY_CATEGORY[category]||METAL_TYPES;
  const current=select.value;
  select.innerHTML=types.map(t=>`<option value="${esc(t)}" ${t===current?'selected':''}>${esc(t)}</option>`).join('');
  if(!types.includes(current)) select.value=types[0];
}

function populateItemForm(item){
  const form=document.getElementById('itemForm'); if(!form) return;
  form.dataset.editId=item.id; const btn=document.getElementById('submitBtnText'); if(btn) btn.textContent='Update Item';
  const cancel=document.querySelector('[data-inv-cancel]'); if(cancel) cancel.style.display='inline-flex';
  const set=(id,val)=>{const el=document.getElementById(id); if(el) el.value=val;};
  set('itemId',item.id); set('itemCategory',item.category||'gold'); set('code',item.code); set('sku',item.sku||''); set('name',item.name||'');
  set('metalType',item.metalType||item.metal||'Gold'); set('purity',String(item.purity).includes('K')?item.purity:(item.purity+'K'));
  set('grossWeight',num(item.grossWeight||item.weight).toFixed(3)); set('stoneWeight',num(item.stoneWeight).toFixed(3)); set('netWeight',num(item.netWeight||item.weight).toFixed(3));
  set('makingCharge',num(item.makingCharge||item.making).toFixed(2)); set('wastagePercent',num(item.wastagePercent).toFixed(1)); set('wastageWeight',num(item.wastageWeight).toFixed(3));
  set('costPrice',num(item.costPrice).toFixed(2)); set('sellingPrice',num(item.sellingPrice).toFixed(2)); set('marginPercent',num(item.marginPercent).toFixed(1));
  set('barcode',item.barcode||''); set('qrCode',item.qrCode||''); set('status',item.status||'stock'); set('location',item.location||'Showcase'); set('tags',(item.tags||[]).join(', '));
  document.querySelectorAll('#itemTypeTabs .tab').forEach(t=>t.classList.toggle('active',t.dataset.cat===(item.category||'gold')));
  toggleStoneSection(item.category||'gold');
  updateMetalTypeDropdown(item.category||'gold');
  const sw=document.getElementById('stoneDetailsRows'); if(sw){sw.innerHTML=''; (item.stoneDetails||[]).forEach((st,i)=>addStoneRow(st,i));}
  const ip=document.getElementById('imagePreview'); if(ip){ip.innerHTML=''; (item.images||[]).forEach((img,i)=>{const d=document.createElement('div'); d.style.position='relative'; d.innerHTML=`<img src="${img.data}" alt="${esc(img.alt||'')}" style="width:70px;height:70px;object-fit:cover;border-radius:6px"><button type="button" class="btn btn-ghost btn-sm" data-remove-image="${i}" style="position:absolute;top:-6px;right:-6px">×</button>`; ip.appendChild(d);});}
  updateCalculatedFields();
}
function exportInventoryCSV(){
  const headers=['ID','Code','SKU','Name','Category','Metal','Purity','Gross(g)','Net(g)','Stone(g)','Making','Wastage%','Cost','Selling','Status','Location','Tags'];
  const rowsCsv=state.items.map(i=>[i.id,i.code,i.sku,i.name,i.category,i.metalType||i.metal,i.purity,num(i.grossWeight).toFixed(3),num(i.netWeight||i.weight).toFixed(3),num(i.stoneWeight).toFixed(3),num(i.makingCharge||i.making).toFixed(2),num(i.wastagePercent).toFixed(1),money(calcItem.totalCost(i)),money(i.sellingPrice),i.status,i.location,(i.tags||[]).join(';')].map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(','));
  download('inventory-'+new Date().toISOString().slice(0,10)+'.csv',[headers.join(','),...rowsCsv].join('\n'),'text/csv');
}
function handleImageUpload(files){
  const form=document.getElementById('itemForm');
  const itemId=form?.dataset.editId;
  if(!itemId) return alert(t('Save item first, then upload images.'));
  const item=state.items.find(i=>i.id===itemId);
  if(!item) return;
  Array.from(files||[]).slice(0,5).forEach(async(file)=>{
    const r=new FileReader();
    r.onload=async e=>{
      item.images=item.images||[];
      item.images.push({data:e.target.result,alt:file.name});
      item.updatedAt=new Date().toISOString();
      try {
        await api.updateItem(itemId, item);
        populateItemForm(item);
        notify(t('Image uploaded'),'success');
      } catch(err) {
        item.images=item.images.filter(img=>img.alt!==file.name);
        notify(t('Image upload failed')+': '+(err&&err.message?err.message:String(err)),'error');
      }
    };
    r.readAsDataURL(file);
  });
}

// POS helpers
function updatePaymentSummary(){
  const wrap=document.getElementById('posPaymentRows'); const summary=document.getElementById('posPaymentSummary'); if(!wrap||!summary) return;
  const total=calcCartTotals(state.posCart||[]).total; let paid=0; const byMethod={};
  wrap.querySelectorAll('.payment-row').forEach(row=>{const m=row.querySelector('[name="payMethod"]')?.value; const a=num(row.querySelector('[name="payAmount"]')?.value); paid+=a; if(a>0) byMethod[m]=(byMethod[m]||0)+a;});
  const remaining=rnd(total-paid);
  summary.style.display=wrap.querySelectorAll('.payment-row').length?'block':'none';
  summary.innerHTML=`<div style="display:flex;justify-content:space-between"><span>${t('Total')}</span><strong>${money(total)}</strong></div><div style="display:flex;justify-content:space-between;color:${remaining>0?'var(--error)':'var(--success)'}"><span>${t('Paid')}</span><strong>${money(paid)}</strong></div><div style="display:flex;justify-content:space-between"><span>${t('Balance')}</span><strong>${money(remaining)}</strong></div>`;
}
function showCustomerModal(customer=null){
  const isEdit=!!customer; const modal=document.createElement('div'); modal.className='modal-overlay';
  modal.innerHTML=`<div class="modal" style="max-width:520px"><div class="modal-header"><h3 class="modal-title">${t(isEdit?'Edit Customer':'Add Customer')}</h3><button class="modal-close" data-close-modal>×</button></div><div class="modal-body"><form id="customerForm"><input type="hidden" name="customerId" value="${customer?.id||''}">${input('custName','Full Name','text',customer?.name||'')}${input('custPhone','Phone','text',customer?.phone||'')}${input('custEmail','Email','email',customer?.email||'')}${textarea('custAddress','Address',customer?.address||'')}${input('custGstin','GSTIN','text',customer?.gstin||'')}${input('custCreditLimit','Credit Limit','number',customer?.creditLimit||0,'min="0" step="0.01"')}</form></div><div class="modal-footer"><button class="btn btn-champagne" data-save-customer>Save</button><button class="btn btn-ghost" data-close-modal>Cancel</button></div></div>`;
  document.body.appendChild(modal); modal.querySelectorAll('[data-close-modal]').forEach(b=>b.addEventListener('click',()=>modal.remove())); modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
}
function saveCustomerFromModal(){
  const form=document.getElementById('customerForm'); if(!form) return; const d=data(form); const cid=d.customerId||id(); const isEdit=!!d.customerId;
  const customer={id:cid,name:(d.custName||'').trim(),phone:(d.custPhone||'').trim(),email:(d.custEmail||'').trim(),address:(d.custAddress||'').trim(),gstin:(d.custGstin||'').trim().toUpperCase(),creditLimit:num(d.custCreditLimit),totalPurchases:isEdit?num(getCustomer(cid)?.totalPurchases):0,totalSpent:isEdit?num(getCustomer(cid)?.totalSpent):0,balance:isEdit?num(getCustomer(cid)?.balance):0,createdAt:isEdit?getCustomer(cid)?.createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),schemaVersion:1};
  if(!customer.name) return alert(t('Customer name required'));
  if(isEdit){const idx=state.customers.findIndex(c=>c.id===cid); if(idx>=0) state.customers[idx]=customer;} else state.customers.unshift(customer);
  save(isEdit?'Customer updated':'Customer added',customer.name); form.closest('.modal-overlay')?.remove(); render();
}
function renderInvoiceHTML(sale){
  const itemsHtml=(sale.items||[]).map(it=>`<tr><td>${esc(it.itemName)}</td><td class="mono">${esc(it.itemSku||'')}</td><td class="mono align-right">${it.qty}</td><td class="mono align-right">${money(it.total)}</td></tr>`).join('');
  const payHtml=(sale.payments||[]).map(p=>`<div style="display:flex;justify-content:space-between"><span>${esc(p.method)}</span><span class="mono">${money(p.amount)}</span></div>`).join('');
  return `<div style="font-family:sans-serif;padding:20px"><h2 style="margin:0">${esc(state.settings.shop)}</h2><div class="muted">${t('Invoice')} ${esc(sale.invoice)}${state.settings.vatNumber?` · ${esc(state.settings.taxLabel||'VAT')} No: ${esc(state.settings.vatNumber)}`:''}</div><div style="margin:12px 0">${t('Date')}: ${fmtDateTime(sale.date)}<br>${t('Customer')}: ${esc(sale.customerName||sale.customer||t('Walk-in Customer'))}</div><table class="table"><thead><tr><th>Item</th><th>SKU</th><th>Qty</th><th class="align-right">Total</th></tr></thead><tbody>${itemsHtml||`<tr><td colspan="4">${t('No items')}</td></tr>`}</tbody></table><div style="margin-top:12px;text-align:right">${t('Subtotal:')} ${money(sale.subtotal)}<br>${t('Discount:')} ${money(sale.discount)}<br>${esc(state.settings.taxLabel||'VAT')}${state.settings.taxInclusive?' (incl.)':''}: ${money(sale.tax)}<br><strong>${t('Grand Total:')} ${money(sale.total)}</strong></div><div style="margin-top:12px"><strong>${t('Payments')}</strong>${payHtml||'<div>-</div>'}</div>${pendingConfirmations().length?`<div class="small" style="margin-top:12px;color:#b45309">${esc(t('Reference — local confirmation pending. Tax and hallmark fields must be verified.'))}</div>`:''}</div>`;
}
function showInvoiceModal(sale){const modal=document.createElement('div'); modal.className='modal-overlay'; modal.innerHTML=`<div class="modal" style="max-width:700px"><div class="modal-header"><h3 class="modal-title">Invoice ${esc(sale.invoice)}</h3><button class="modal-close" data-close-modal>×</button></div><div class="modal-body">${renderInvoiceHTML(sale)}</div><div class="modal-footer"><button class="btn btn-champagne" data-print-invoice="${esc(sale.id)}">Print</button><button class="btn btn-ghost" data-close-modal>Close</button></div></div>`; document.body.appendChild(modal); modal.querySelectorAll('[data-close-modal]').forEach(b=>b.addEventListener('click',()=>modal.remove())); modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});}
function printInvoice(saleId){const sale=state.sales.find(s=>s.id===saleId); if(!sale) return; const w=window.open('','_blank'); if(!w) return; w.document.write(`<html><head><title>${esc(sale.invoice)}</title><style>body{font-family:Arial;padding:20px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ddd;padding:8px}</style></head><body>${renderInvoiceHTML(sale)}<script>window.onload=()=>window.print()<\/script></body></html>`); w.document.close();}
async function completePOSale(){
  const cart=state.posCart||[]; if(!cart.length) return alert(t('Cart is empty'));
  const customerId=document.getElementById('posCustomerSelect')?.value; const customer=customerId?getCustomer(customerId):null;
  const wrap=document.getElementById('posPaymentRows'); const payments=[]; let totalPaid=0;
  wrap?.querySelectorAll('.payment-row').forEach(row=>{const method=row.querySelector('[name="payMethod"]')?.value; const amount=num(row.querySelector('[name="payAmount"]')?.value); if(amount>0){payments.push({method,amount}); totalPaid+=amount;}});
  const totals=calcCartTotals(cart); if(totalPaid+0.01<totals.total) return alert(t('Payment is less than total.'));
  const invoice=generateInvoiceNumber();
  const idempotencyKey=`pos_sale:${invoice}`;

  if(window.RatnaOS?.idempotencyHas?.(idempotencyKey)){
    alert(t('Sale already processed.'));
    return;
  }
  if(window.RatnaOS?.csrf?.validate?.(window.RatnaOS.csrf.token()) === false){
    alert(t('Session validation failed. Please refresh and try again.'));
    return;
  }

  // Read-only stock validation before committing to the server.
  const currentCart = state.posCart || [];
  const saleItems = [];
  for (const c of currentCart) {
    const item = state.items.find(i => i.id === c.itemId);
    if (!item) return alert(t('Item not found in inventory') + ': ' + c.itemId);
    if (item.status !== 'stock') return alert(t('Item no longer in stock') + ': ' + item.code);
    const available = num(item.netWeight ?? item.weight);
    const itemWeight = available * c.qty;
    if (itemWeight > available) return alert(t('Insufficient stock') + ': ' + item.code + ' (' + available.toFixed(3) + 'g available)');
    saleItems.push({
      itemId: c.itemId, itemCode: item.code, itemName: item.name, itemSku: c.item.sku,
      metalType: item.metalType || item.metal, purity: item.purity,
      netWeight: item.netWeight || item.weight, basePrice: c.basePrice, qty: c.qty,
      subtotal: c.subtotal, discount: c.discount, taxable: c.taxable, tax: c.tax, total: c.total
    });
  }

  notify(t('Completing sale...'),'info');
  try {
    const result = await window.RatnaOS.atomicOperation(idempotencyKey, async () => {
      const server = await api.createSale({
        customerName: customer?.name || t('Walk-in Customer'),
        customerId: customer?.id || '',
        items: saleItems,
        subtotalCents: toMinorUnits(totals.subtotal),
        discountCents: toMinorUnits(totals.discount),
        taxableCents: toMinorUnits(totals.taxable),
        taxCents: toMinorUnits(totals.tax),
        totalCents: toMinorUnits(totals.total),
        paymentMethod: payments.length ? payments[0].method : 'Cash',
        notes: '',
      });
      return server;
    });
    const serverSale = (result && result.sale) || result || {};
    const sale = {
      id: serverSale.id || id(),
      invoice: serverSale.invoiceNumber || invoice,
      date: serverSale.createdAt || new Date().toISOString(),
      customerId: customer?.id || null,
      customerName: serverSale.customerName || customer?.name || t('Walk-in Customer'),
      customerPhone: customer?.phone || '',
      items: saleItems, payments,
      subtotal: totals.subtotal, discount: totals.discount, taxable: totals.taxable, tax: totals.tax,
      taxRate: state.settings.taxRate, taxLabel: state.settings.taxLabel,
      total: totals.total, status: 'completed'
    };
    // The server accepted the sale: apply local stock deduction and state only now.
    currentCart.forEach(c => {
      const item = state.items.find(i => i.id === c.itemId);
      if (item) {
        if (item.status !== 'stock') throw new Error(t('Item no longer in stock') + ': ' + item.code);
        item.status = 'sold';
        item.updatedAt = new Date().toISOString();
        recordMovement(item.id, 'OUT', 'Sale', c.qty, num(item.netWeight ?? item.weight) * c.qty, invoice, 'POS Sale - ' + sale.customerName);
      }
    });
    state.sales.unshift(sale);
    if (customer) updateCustomerStats(customer.id, totals.total);
    state.posCart = [];
    postSale(state, sale, sale.items);
    notify(t('Sale completed') + ': ' + invoice, 'success');
    clearPOSDraft();
    state.posExtraDiscount = 0;
    render();
    showInvoiceModal(sale);
  } catch (err) {
    console.error('[completePOSale] Error:', err);
    alert(err.message || t('Sale failed'));
  }
}
function savePOSQuote(){const cart=state.posCart||[]; if(!cart.length) return alert(t('Cart is empty')); const customerId=document.getElementById('posCustomerSelect')?.value; const customer=customerId?getCustomer(customerId):null; const totals=calcCartTotals(cart); const quote={id:id(),quoteNo:'QUO-'+Date.now().toString(36).toUpperCase(),date:new Date().toISOString(),customerId:customer?.id||null,customerName:customer?.name||t('Walk-in Customer'),items:cart.map(c=>({itemId:c.itemId,qty:c.qty,basePrice:c.basePrice,subtotal:c.subtotal,total:c.total})),subtotal:totals.subtotal,discount:totals.discount,tax:totals.tax,total:totals.total,status:'quote'}; state.quotes.unshift(quote); save('Quote saved',quote.quoteNo); alert(t('Quote saved')+': '+quote.quoteNo); render();}

function showMetalTxnModal(txn=null){const modal=document.createElement('div'); modal.className='modal-overlay'; const typeOptions=METAL_TXN_TYPES.map(x=>`<option value="${x.value}" ${txn&&txn.type===x.value?'selected':''}>${t(x.label)}</option>`).join(''); const metal=txn?.metal||'Gold'; const purityOpts=(metal==='Gold'?GOLD_PURITIES:SILVER_PURITIES).map(p=>`<option value="${p}" ${txn&&txn.purity===p?'selected':''}>${p}</option>`).join(''); modal.innerHTML=`<div class="modal" style="max-width:560px"><div class="modal-header"><h3 class="modal-title">${t(txn?'Edit Metal Transaction':'New Metal Transaction')}</h3><button class="modal-close" data-close-modal>×</button></div><div class="modal-body"><form id="metalTxnModalForm"><input type="hidden" name="txnId" value="${txn?.id||''}"><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">${select('type','Type',METAL_TXN_TYPES.map(x=>({value:x.value,label:t(x.label)})), txn?.type||'PURCHASE')}${input('date','Date','date',txn?.date||new Date().toISOString().slice(0,10))}${select('metal','Metal',['Gold','Silver'], metal)}<div class="field"><label class="field-label">${t('Purity')}</label><select class="field-select" name="purity" id="metalPurity">${purityOpts}</select></div>${input('weight','Weight','number',txn?.weight||'','min="0" step="0.001"')}${select('unit','Unit',METAL_UNITS, txn?.unit||'gram')}${input('rate','Rate/g','number',txn?.rate||'','min="0" step="0.01"')}${input('value','Value','number',txn?.value||'','min="0" step="0.01"')}${input('reference','Reference','text',txn?.reference||'')}${input('karigar','Karigar','text',txn?.karigar||'')}${input('jobCode','Job Code','text',txn?.jobCode||'')}${input('customer','Customer','text',txn?.customer||'')}</div>${textarea('notes','Notes',txn?.notes||'')}</form></div><div class="modal-footer"><button class="btn btn-primary" data-metal-save-txn>Save</button><button class="btn btn-ghost" data-close-modal>Cancel</button></div></div>`; document.body.appendChild(modal); modal.querySelectorAll('[data-close-modal]').forEach(b=>b.addEventListener('click',()=>modal.remove())); modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();}); modal.querySelector('#metalMetal, select[name="metal"]')?.addEventListener('change',e=>{const m=e.target.value; const ps=document.getElementById('metalPurity'); if(ps) ps.innerHTML=(m==='Gold'?GOLD_PURITIES:SILVER_PURITIES).map(p=>`<option value="${p}">${p}</option>`).join('');});}
async function saveMetalTxnFromModal(){
  const form=document.getElementById('metalTxnModalForm'); if(!form) return;
  const d=data(form);
  const txnId=d.txnId;
  const weight=num(d.weight);
  if(!(weight>0)) return alert(t('Weight required'));

  // CSRF protection for state-changing metal ledger operation
  if(window.RatnaOS?.csrf?.validate?.(window.RatnaOS.csrf.token()) === false){
    alert(t('Session validation failed. Please refresh and try again.'));
    return;
  }

  const payload={type:d.type,metal:d.metal,purity:d.purity,unit:d.unit||'gram',weight:toGram(weight,d.unit||'gram'),rate:num(d.rate),valueCents:toMinorUnits(num(d.value)||rnd(toGram(weight,d.unit||'gram')*num(d.rate))),adjustment:0,reference:d.reference||generateMetalTxnNumber(d.type),notes:d.notes,karigar:d.karigar,jobCode:d.jobCode,customer:d.customer,date:d.date,posted:true};
  if(txnId){
    const idx=state.metalManagement.transactions.findIndex(t=>t.id===txnId);
    if(idx>=0){
      if(!canEditTransaction(state.metalManagement.transactions[idx])) return alert(t('Cannot edit posted transaction in closed period'));
      const idempotencyKey = `metal_txn:update:${txnId}`;
      if (window.RatnaOS?.idempotencyHas?.(idempotencyKey)) {
        alert(t('Transaction already updated.'));
        return;
      }
      notify(t('Updating metal transaction...'),'info');
      try {
        const saved = await api.updateMetalTransaction(txnId, payload);
        const serverTxn = saved.txn || saved;
        state.metalManagement.transactions[idx] = {
          ...state.metalManagement.transactions[idx],
          id: serverTxn.id || txnId,
          type: serverTxn.type, metal: serverTxn.metal, purity: serverTxn.purity,
          weight: num(serverTxn.weight), rate: num(serverTxn.rate),
          value: serverTxn.valueCents != null ? fromMinorUnits(Number(serverTxn.valueCents)) : num(d.value),
          reference: serverTxn.reference, notes: serverTxn.notes, karigar: serverTxn.karigar,
          jobCode: serverTxn.jobCode, customer: serverTxn.customer, date: serverTxn.date,
          updatedAt: serverTxn.updatedAt || new Date().toISOString()
        };
        notify(t('Metal transaction updated'),'success');
      } catch (err) {
        alert(err.message || t('Metal transaction update failed'));
        return;
      }
    }
  } else {
    try {
      const txn = await recordMetalTxn(payload);
      if (txn && txn._idempotent) {
        alert(t('Metal transaction already recorded.'));
      }
    } catch (e) {
      alert(e.message || t('Metal transaction failed'));
      return;
    }
  }
  form.closest('.modal-overlay')?.remove();
  render();;
}
function exportMetalCSV(){const headers=['Date','Type','Metal','Purity','Weight','Unit','Rate','Value','Reference','Karigar','Job','Customer','Notes','Posted']; const rowsCsv=state.metalManagement.transactions.map(t=>[t.date,t.type,t.metal,t.purity,num(t.weight).toFixed(3),t.unit||'gram',num(t.rate).toFixed(2),num(t.value).toFixed(2),t.reference||'',t.karigar||'',t.jobCode||'',t.customer||'',(t.notes||'').replace(/\n/g,' '),t.posted?'Yes':'No'].map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')); download('metal-transactions-'+new Date().toISOString().slice(0,10)+'.csv',[headers.join(','),...rowsCsv].join('\n'),'text/csv');}


// Production job modals
function showJobStageModal(jobId){
  const job=getJob(jobId); if(!job) return; ensureJobShape(job);
  const modal=document.createElement('div'); modal.className='modal-overlay';
  const statusOpts=s=>[['pending',t('Pending')],['in_progress',t('In Progress')],['completed',t('Completed')]].map(([v,l])=>`<option value="${v}" ${s.status===v?'selected':''}>${l}</option>`).join('');
  const rowsHtml=job.stages.map(s=>`<div class="stage-edit-row"><div class="stage-edit-meta"><strong>${esc(t(s.label||s.id))}</strong><div class="small muted">${s.startedAt?esc(fmtDate(s.startedAt)):'-'} ${s.completedAt?'→ '+esc(fmtDate(s.completedAt)):''}</div></div><div class="stage-edit-controls"><select class="field-select" data-modal-stage-status="${esc(s.id)}">${statusOpts(s)}</select><input class="field-input" placeholder="${t('Notes')}" value="${esc(s.notes||'')}" data-modal-stage-note="${esc(s.id)}"></div></div>`).join('');
  modal.innerHTML=`<div class="modal" style="max-width:560px"><div class="modal-header"><h3 class="modal-title">${t('Production Stages')} · ${esc(job.code||'')}</h3><button class="modal-close" data-close-modal>×</button></div><div class="modal-body">${rowsHtml}</div><div class="modal-footer"><button class="btn btn-champagne" data-save-stages>${t('Save')}</button><button class="btn btn-ghost" data-close-modal>${t('Cancel')}</button></div></div>`;
  document.body.appendChild(modal);
  modal.querySelectorAll('[data-close-modal]').forEach(b=>b.addEventListener('click',()=>modal.remove()));
  modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
  modal.querySelector('[data-save-stages]').addEventListener('click',()=>{
    modal.querySelectorAll('[data-modal-stage-status]').forEach(sel=>{
      const st=job.stages.find(s=>s.id===sel.dataset.modalStageStatus); if(!st) return;
      const next=sel.value;
      if(next!==st.status){ if(next==='in_progress'&&!st.startedAt) st.startedAt=new Date().toISOString(); if(next==='completed'){ if(!st.startedAt) st.startedAt=new Date().toISOString(); if(!st.completedAt) st.completedAt=new Date().toISOString(); } if(next==='pending'){st.startedAt=null; st.completedAt=null;} st.status=next; }
      st.notes=modal.querySelector(`[data-modal-stage-note="${sel.dataset.modalStageStatus}"]`)?.value||'';
    });
    const total=job.stages.length||1;
    const done=job.stages.filter(s=>s.status==='completed').length;
    const inprog=job.stages.some(s=>s.status==='in_progress');
    if(done===total) job.status='Completed';
    else if(done>0||inprog) job.status='In Progress';
    else job.status='Pending';
    job.updatedAt=new Date().toISOString();
    save('Production stages updated',job.code||'');
    modal.remove();
    notify(t('Stages updated'),'success');
  });
}
function showJobIssueModal(jobId){
  const job=getJob(jobId); if(!job) return; ensureJobShape(job);
  const metal=job.metalType||'Gold', purity=job.purity||'22K';
  const modal=document.createElement('div'); modal.className='modal-overlay';
  modal.innerHTML=`<div class="modal" style="max-width:520px"><div class="modal-header"><h3 class="modal-title">${t('Metal Issue')} · ${esc(job.code||'')}</h3><button class="modal-close" data-close-modal>×</button></div><div class="modal-body"><form id="jobIssueModalForm" class="form">${input('date','Date','date',new Date().toISOString().slice(0,10))}${input('voucher','Voucher No','text',generateMetalTxnNumber('ISSUE'))}${select('metal','Metal',METAL_TYPES,metal)}${input('purity','Purity','text',purity)}${input('weight','Weight (g)','number','','min="0.001" step="0.001" required')}${textarea('notes','Notes')}</form><div id="jobIssuePreview" class="calc-preview" style="margin-top:12px"></div></div><div class="modal-footer"><button class="btn btn-champagne" data-save-job-issue>${t('Record Issue')}</button><button class="btn btn-ghost" data-close-modal>${t('Cancel')}</button></div></div>`;
  document.body.appendChild(modal);
  const issueForm=modal.querySelector('#jobIssueModalForm');
  restoreFormDraft(issueForm);
  const updateIssuePreview=()=>{
    const w=num(issueForm.querySelector('[name="weight"]')?.value);
    const net=rnd(getJobIssuedWeight(job)+w-getJobReturnedWeight(job));
    const out=modal.querySelector('#jobIssuePreview');
    if(out) out.innerHTML=`${t('Weight')}: <strong>${w.toFixed(3)} g</strong> · ${t('Net outstanding after issue')}: <strong>${net.toFixed(3)} g</strong>`;
  };
  issueForm.addEventListener('input',updateIssuePreview);
  updateIssuePreview();
  modal.querySelectorAll('[data-close-modal]').forEach(b=>b.addEventListener('click',()=>modal.remove()));
  modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
  modal.querySelector('[data-save-job-issue]').addEventListener('click',()=>{
    const d=data(issueForm);
    if(!(num(d.weight)>0)) return notify(t('Weight required'),'error');
    addJobIssue(job,{date:d.date,voucher:d.voucher,metal:d.metal,purity:d.purity,weight:d.weight,notes:d.notes});
    clearFormDraft('jobIssueModalForm');
    modal.remove(); render(); notify(t('Metal issue recorded'),'success');
  });
}
function showJobReturnModal(jobId){
  const job=getJob(jobId); if(!job) return; ensureJobShape(job);
  const metal=job.metalType||'Gold', purity=job.purity||'22K';
  const modal=document.createElement('div'); modal.className='modal-overlay';
  modal.innerHTML=`<div class="modal" style="max-width:520px"><div class="modal-header"><h3 class="modal-title">${t('Material Return')} · ${esc(job.code||'')}</h3><button class="modal-close" data-close-modal>×</button></div><div class="modal-body"><form id="jobReturnModalForm" class="form">${input('date','Date','date',new Date().toISOString().slice(0,10))}${input('voucher','Voucher No','text',generateMetalTxnNumber('RETURN'))}${select('type','Type',['RETURN','WASTAGE'],'RETURN')}${select('metal','Metal',METAL_TYPES,metal)}${input('purity','Purity','text',purity)}${input('weight','Weight (g)','number','','min="0.001" step="0.001" required')}${textarea('notes','Notes')}</form><div id="jobReturnPreview" class="calc-preview" style="margin-top:12px"></div></div><div class="modal-footer"><button class="btn btn-champagne" data-save-job-return>${t('Record Return')}</button><button class="btn btn-ghost" data-close-modal>${t('Cancel')}</button></div></div>`;
  document.body.appendChild(modal);
  const returnForm=modal.querySelector('#jobReturnModalForm');
  restoreFormDraft(returnForm);
  const updateReturnPreview=()=>{
    const w=num(returnForm.querySelector('[name="weight"]')?.value);
    const type=returnForm.querySelector('[name="type"]')?.value||'RETURN';
    const net=rnd(getJobIssuedWeight(job)-getJobReturnedWeight(job)-w);
    const wastage=num(job.wastageActual||0)+(type==='WASTAGE'?w:0);
    const issued=getJobIssuedWeight(job);
    const pct=issued>0?rnd(wastage/issued*100):0;
    const out=modal.querySelector('#jobReturnPreview');
    if(out) out.innerHTML=`${t('Weight')}: <strong>${w.toFixed(3)} g</strong> · ${t('Net outstanding after return')}: <strong>${net.toFixed(3)} g</strong> · ${t('Wastage')}: <strong>${wastage.toFixed(3)} g (${pct.toFixed(2)}%)</strong>`;
  };
  returnForm.addEventListener('input',updateReturnPreview);
  returnForm.addEventListener('change',updateReturnPreview);
  updateReturnPreview();
  modal.querySelectorAll('[data-close-modal]').forEach(b=>b.addEventListener('click',()=>modal.remove()));
  modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
  modal.querySelector('[data-save-job-return]').addEventListener('click',()=>{
    const d=data(returnForm);
    if(!(num(d.weight)>0)) return notify(t('Weight required'),'error');
    addJobReturn(job,{date:d.date,voucher:d.voucher,type:d.type,metal:d.metal,purity:d.purity,weight:d.weight,notes:d.notes});
    clearFormDraft('jobReturnModalForm');
    modal.remove(); render(); notify(t('Material return recorded'),'success');
  });
}

// Event handlers
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-tab]');
  if(b){
    const newTab = b.dataset.tab;
    tab = newTab;
    sidebarOpen=false;
  // If the button also has data-action="new" for karigar, open the new karigar form
  if(newTab === 'karigar' && (b.dataset.action === 'new' || e.target.closest('[data-action="new"]'))){
    state.karigarEditId=''; state.karigarSelectedId=''; state.karigarView='new';
  }
  if(newTab === 'accounting' && b.dataset.action === 'newIncome'){
    state.accountingView='newIncome';
  }
  if(newTab === 'accounting' && b.dataset.action === 'newExpense'){
    state.accountingView='newExpense';
  }
  if(newTab === 'production' && (b.dataset.action === 'new' || e.target.closest('[data-action="new"]'))){
    state.productionView='new';
  }
    if(newTab === 'inventory'){
      setTimeout(() => loadItemDraft(), 0);
    }
    render(); return;
  }
  if(e.target.closest('[data-acct-tab]')){acctUI.tab=e.target.closest('[data-acct-tab]').dataset.acctTab; render(); return;}
  if(e.target.closest('[data-acct-backfill]')){if(!acctCanPost()) return; if(!confirm(t('Post existing sales, expenses and valued metal transactions? Duplicate sources are skipped.'))) return; const res=backfill(state); save('Accounting backfill',`posted ${res.posted}, skipped ${res.skipped}`); alert(t('Posted')+': '+res.posted+' · '+t('Skipped')+': '+res.skipped+(res.errors.length?'\n'+res.errors.slice(0,5).join('\n'):'')); render(); return;}
  if(e.target.closest('[data-acct-reverse]')){if(!acctCanPost()) return; const id=e.target.closest('[data-acct-reverse]').dataset.acctReverse; if(confirm(t('Create a balanced reversal for this journal?'))){const r=reverseJournal(state,id); if(!r.ok) alert(t('Reversal failed')+': '+r.error); else save('Journal reversed',r.journal.no); render();} return;}
  if(e.target.closest('[data-acct-new-voucher]')){if(acctCanPost()) openVoucherModal(); return;}
  if(e.target.closest('[data-acct-save-voucher]')){if(!acctCanPost()) return; const type=document.getElementById('vchType')?.value||'Journal'; const date=document.getElementById('vchDate')?.value; const reference=document.getElementById('vchRef')?.value||''; const memo=document.getElementById('vchMemo')?.value||''; const lines=[]; try{ document.querySelectorAll('.vch-line').forEach(row=>{const account=row.querySelector('[name="vchAccount"]')?.value; const d=toMinor(row.querySelector('[name="vchDebit"]')?.value||0); const c=toMinor(row.querySelector('[name="vchCredit"]')?.value||0); if(d===0&&c===0) return; lines.push(makeLine(account,d,c,row.querySelector('[name="vchLineMemo"]')?.value||'')); }); }catch(err){return alert(t('Invalid voucher line')+': '+err.message);} if(lines.length<2) return alert(t('At least two lines are required')); const r=postVoucher(state,{type,date,reference,memo,lines}); if(!r.ok) return alert(t('Voucher rejected')+': '+r.error); document.querySelector('.modal-overlay')?.remove(); save('Voucher posted',r.journal.no); render(); return;}
  if(e.target.closest('[data-acct-book]')){acctUI.book=e.target.closest('[data-acct-book]').dataset.acctBook; render(); return;}
  if(e.target.closest('[data-acct-opening-save]')){if(!acctCanPost()) return; const date=document.getElementById('obDate')?.value; const fyId=document.getElementById('obFy')?.value||''; const lines=[]; document.querySelectorAll('.ob-input').forEach(inp=>{const v=toMinor(inp.value||0); if(!v) return; lines.push({account:inp.dataset.code,debit:inp.dataset.side==='debit'?v:0,credit:inp.dataset.side==='credit'?v:0});}); if(!lines.length) return alert(t('Enter at least one opening balance')); if(!confirm(t('Post opening balances? This can only be done once per fiscal year.'))) return; const r=postOpeningBalances(state,{date,fiscalYearId:fyId,lines}); if(!r.ok) return alert(t('Opening balances rejected')+': '+r.error); save('Opening balances posted',r.journal.no); render(); return;}
  if(e.target.closest('[data-acct-add-fy]')){if(!acctCanPost()) return; const label=document.getElementById('fyLabel')?.value||''; const start=document.getElementById('fyStart')?.value||''; const end=document.getElementById('fyEnd')?.value||''; const r=addFiscalYear(state,{label,start,end}); if(!r.ok) return alert(t('Could not add fiscal year')+': '+r.error); save('Fiscal year added',label); render(); return;}
  if(e.target.closest('[data-acct-close-fy]')){if(!acctCanPost()) return; const id=e.target.closest('[data-acct-close-fy]').dataset.acctCloseFy; if(!confirm(t('Close this fiscal year? Income and expense balances move to Retained Earnings.'))) return; const r=closeFiscalYear(state,id); if(!r.ok) return alert(t('Year close rejected')+': '+r.error); save('Fiscal year closed',r.journal.no); alert(t('Closed')+'. '+t('Net result')+': '+acctMoney(r.net)); render(); return;}
  if(e.target.closest('[data-acct-reopen-fy]')){if(!acctCanPost()) return; const id=e.target.closest('[data-acct-reopen-fy]').dataset.acctReopenFy; if(!confirm(t('Reopen this fiscal year with a reversal entry?'))) return; const r=reopenFiscalYear(state,id); if(!r.ok) return alert(t('Reopen rejected')+': '+r.error); save('Fiscal year reopened',r.journal.no); render(); return;}
  if(e.target.closest('[data-acct-add-account]')){if(!acctCanPost()) return; const code=document.getElementById('coaCode')?.value||''; const name=document.getElementById('coaName')?.value||''; const type=document.getElementById('coaType')?.value||'asset'; const r=addAccount(state,{code,name,type}); if(!r.ok) return alert(t('Account rejected')+': '+r.error); save('Account added',code); render(); return;}
  if(e.target.closest('[data-acct-rename]')){if(!acctCanPost()) return; const code=e.target.closest('[data-acct-rename]').dataset.acctRename; const current=state.accounting.accounts.find(a=>a.code===code); const name=prompt(t('Account name'),current?.name||''); if(name==null) return; const r=updateAccount(state,code,{name}); if(!r.ok) return alert(t('Account rejected')+': '+r.error); save('Account updated',code); render(); return;}
  if(e.target.closest('[data-acct-archive]')){if(!acctCanPost()) return; const code=e.target.closest('[data-acct-archive]').dataset.acctArchive; const account=state.accounting.accounts.find(a=>a.code===code); if(!account) return; const r=archiveAccount(state,code,!account.archived); if(!r.ok) return alert(t('Account rejected')+': '+r.error); save('Account archived',code); render(); return;}
  if(e.target.closest('[data-tax-tab]')){taxUI.tab=e.target.closest('[data-tax-tab]').dataset.taxTab; render(); return;}
  if(e.target.closest('[data-tax-reg-refresh]')){taxUI.regFrom=document.getElementById('taxRegFrom')?.value||''; taxUI.regTo=document.getElementById('taxRegTo')?.value||''; render(); return;}
  if(e.target.closest('[data-tax-cal-add]')){ensureTax(state); state.tax.calendar.push({id:'TC-'+Date.now(),taxName:document.getElementById('tcName')?.value||'',period:document.getElementById('tcPeriod')?.value||'',filingDeadline:document.getElementById('tcFiling')?.value||'',paymentDeadline:document.getElementById('tcPayment')?.value||'',payable:Math.round((Number(document.getElementById('tcPayable')?.value)||0)*100),paid:Math.round((Number(document.getElementById('tcPaid')?.value)||0)*100),status:document.getElementById('tcStatus')?.value||'upcoming',createdAt:new Date().toISOString()}); saveState(); render(); return;}
  const pr=e.target.closest('[data-tax-print]');
  if(pr){const k=pr.dataset.taxPrint; const R=window.__taxReports||{}; const map={vatSales:R.vatSalesHtml,vatPur:R.vatPurHtml,tds:R.tdsHtml}; const title=k==='vatSales'?'VAT Sales Register':k==='vatPur'?'VAT Purchase Register':'TDS Report'; const w=window.open('','_blank'); if(w){w.document.write(`<!doctype html><html><head><title>${title}</title><style>body{font-family:Arial,sans-serif;padding:24px;color:#111}h1{font-size:18px}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #999;padding:6px;font-size:12px}th{background:#eee}.right{text-align:right}.meta{margin:6px 0;font-size:12px}</style></head><body>${map[k]||''}<script>window.print()</script></body></html>`); w.document.close();} return;}
  const cv=e.target.closest('[data-tax-csv]');
  if(cv){const k=cv.dataset.taxCsv; const R=window.__taxReports||{}; let rows=[]; if(k==='vatSales'){rows=[['Date','Invoice','Customer','PAN','Taxable','VAT','Total'],...R.reg.sales.map(r=>[r.date,r.invoice,r.customer,r.pan,r.taxable/100,r.vat/100,r.total/100])];} else if(k==='vatPur'){rows=[['Date','Invoice','Supplier','PAN','Taxable','VAT','Total'],...R.reg.purchases.map(r=>[r.date,r.invoice||'',r.supplier,r.pan,r.taxable/100,r.vat/100,r.total/100])];} else {rows=[['Date','Category','Recipient','PAN','Taxable','Rate','TDS','Status'],...R.reg.tds.map(e=>[e.date,e.category,e.recipient,e.pan,e.taxable/100,e.rate,e.tds/100,e.status])];} const csv=rows.map(r=>r.map(c=>`"${String(c??'').replace(/"/g,'""')}"`).join(',')).join('\\n'); const blob=new Blob([csv],{type:'text/csv'}); const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=k+'.csv'; a.click(); URL.revokeObjectURL(url); return;}
  if(e.target.closest('[data-tax-purchase-save]')){if(!taxCanPost()) return; const r=postVatPurchase(state,{date:document.getElementById('taxPurDate')?.value||'',supplier:document.getElementById('taxPurSupplier')?.value||'',pan:document.getElementById('taxPurPan')?.value||'',invoice:document.getElementById('taxPurInvoice')?.value||'',taxable:document.getElementById('taxPurTaxable')?.value||0,vat:document.getElementById('taxPurVat')?.value||0,account:document.getElementById('taxPurAccount')?.value||'1200'}); if(!r.ok) return alert(t('Purchase rejected')+': '+r.error); save('VAT purchase posted',r.journal.no); render(); return;}
  if(e.target.closest('[data-tax-period-add]')){if(!taxCanPost()) return; const r=addVatPeriod(state,{label:document.getElementById('taxPeriodLabel')?.value||'',from:document.getElementById('taxPeriodFrom')?.value||'',to:document.getElementById('taxPeriodTo')?.value||''}); if(!r.ok) return alert(t('Period rejected')+': '+r.error); save('VAT period added',r.period.label); render(); return;}
  if(e.target.closest('[data-tax-period-prepare]')){if(!taxCanPost()) return; const id=e.target.closest('[data-tax-period-prepare]').dataset.taxPeriodPrepare; if(!confirm(t('Prepare the VAT return for this period? Input and output VAT are cleared into VAT Payable.'))) return; const r=prepareVatReturn(state,id); if(!r.ok) return alert(t('Return rejected')+': '+r.error); save('VAT return prepared',r.journal.no); render(); return;}
  if(e.target.closest('[data-tax-period-pay]')){if(!taxCanPost()) return; const id=e.target.closest('[data-tax-period-pay]').dataset.taxPeriodPay; const date=prompt(t('Payment date')+' (YYYY-MM-DD)',taxToday()); if(!date) return; const reference=prompt(t('IRD challan / payment reference'),''); if(!reference) return; const amount=prompt(t('Payment amount')+' ('+t('NPR')+')',''); if(amount==null) return; const r=payVatPeriod(state,id,{date,reference,amount}); if(!r.ok) return alert(t('Payment rejected')+': '+r.error); save('VAT paid',reference); render(); return;}
  if(e.target.closest('[data-tax-tds-save]')){if(!taxCanPost()) return; const r=postTdsEntry(state,{date:document.getElementById('taxTdsDate')?.value||'',category:document.getElementById('taxTdsCategory')?.value||'',recipient:document.getElementById('taxTdsRecipient')?.value||'',pan:document.getElementById('taxTdsPan')?.value||'',taxable:document.getElementById('taxTdsTaxable')?.value||0,tds:document.getElementById('taxTdsAmount')?.value||'',method:document.getElementById('taxTdsMethod')?.value||'Cash',expenseAccount:document.getElementById('taxTdsExpense')?.value||'6900'}); if(!r.ok) return alert(t('TDS entry rejected')+': '+r.error); save('TDS deducted',r.journal.no); render(); return;}
  if(e.target.closest('[data-tax-tds-deposit]')){if(!taxCanPost()) return; const id=e.target.closest('[data-tax-tds-deposit]').dataset.taxTdsDeposit; const date=prompt(t('Deposit date')+' (YYYY-MM-DD)',taxToday()); if(!date) return; const reference=prompt(t('IRD challan / deposit reference'),''); if(!reference) return; const r=depositTds(state,id,{date,reference}); if(!r.ok) return alert(t('Deposit rejected')+': '+r.error); save('TDS deposited',reference); render(); return;}
  if(e.target.closest('[data-tax-rule-add]')){if(!taxCanConfigure()) return; const r=addTaxRule(state,{taxType:document.getElementById('taxRuleType')?.value||'VAT',category:document.getElementById('taxRuleCategory')?.value||'',rate:document.getElementById('taxRuleRate')?.value||'',effectiveFrom:document.getElementById('taxRuleFrom')?.value||'',effectiveTo:document.getElementById('taxRuleTo')?.value||'',sourceUrl:document.getElementById('taxRuleSource')?.value||''}); if(!r.ok) return alert(t('Rule rejected')+': '+r.error); save('Tax rule added',r.rule.id); render(); return;}
  if(e.target.closest('[data-tax-rule-verify]')){if(!taxCanConfigure()) return; const id=e.target.closest('[data-tax-rule-verify]').dataset.taxRuleVerify; const url=prompt(t('Official source URL'),''); if(!url) return; const r=verifyTaxRule(state,id,url); if(!r.ok) return alert(t('Verification rejected')+': '+r.error); save('Tax rule verified',id); render(); return;}
  if(e.target.closest('[data-tax-rule-end]')){if(!taxCanConfigure()) return; const id=e.target.closest('[data-tax-rule-end]').dataset.taxRuleEnd; const date=prompt(t('End date')+' (YYYY-MM-DD)',taxToday()); if(!date) return; const r=endTaxRule(state,id,date); if(!r.ok) return alert(t('Rule rejected')+': '+r.error); save('Tax rule ended',id); render(); return;}
  if(e.target.closest('[data-kc-tab]')){kcUI.tab=e.target.closest('[data-kc-tab]').dataset.kcTab; kcUI.query=''; render(); return;}
  if(e.target.closest('[data-settings-tab]')){state.settingsView=e.target.closest('[data-settings-tab]').dataset.settingsTab; render(); return;}
  // Super admin tab switching
  if(e.target.closest('[data-superadmin-tab]')){state.superadminView=e.target.closest('[data-superadmin-tab]').dataset.superadminTab; render(); return;}
  // Super admin: load platform data on first render of each view
  if(tab === 'superadmin' && !state.superadminLoaded){
    (async ()=>{
      try{
        const [statsRes, shopsRes, usersRes, subsRes] = await Promise.all([
          api.getPlatformStats(),
          api.getPlatformShops(),
          api.getPlatformUsers({ limit: 200 }),
          api.getPlatformSubscriptions(),
        ]);
        if(statsRes.success) state.platformStats = statsRes.stats;
        if(shopsRes.success) state.platformShops = shopsRes.shops;
        if(usersRes.success) state.platformUsers = usersRes.users;
        if(subsRes.success) state.platformSubscriptions = subsRes.subscriptions;
        state.superadminLoaded = true;
        render();
      }catch(err){
        console.error('[superadmin] Failed to load platform data:', err);
        notify(t('Failed to load platform data') + ': ' + (err && err.message ? err.message : String(err)), 'error');
      }
    })();
    return;
  }
  // User management: Add user
  if(e.target.closest('[data-action="newUser"]')){state.settingsView='usersNew'; render(); return;}
  // User management: toggle activate/deactivate
  if(e.target.closest('[data-user-toggle]')){const btn=e.target.closest('[data-user-toggle]'); const userId=btn.dataset.userToggle; const shopId=btn.dataset.userShop; const shouldActivate=btn.textContent.includes(t('Activate')); (async ()=>{try{notify(shouldActivate?t('Activating user...'):t('Deactivating user...'),'info'); if(shouldActivate){await api.updateUser(shopId, userId, {active:true}); notify(t('User activated'),'success');} else {await api.deactivateUser(shopId, userId); notify(t('User deactivated'),'success');} state.usersLoaded=false; await loadCollection('users', ()=>api.getUsers(api.shopId), (v)=>{state.users=(v||[]).map(u=>({...u, id:u.id, username:u.username, name:u.name, email:u.email||'', role:u.role, active:u.active!==false, lastLogin:u.last_login||null}));}); render();}catch(err){notify(t('User update failed')+': '+(err&&err.message?err.message:String(err)),'error');}})(); return;}
  // User management: change role
  if(e.target.closest('[data-user-role]')){const select=e.target.closest('[data-user-role]'); const userId=select.dataset.userRole; const shopId=select.dataset.userShop; const role=select.value; (async ()=>{try{notify(t('Updating role...'),'info'); await api.updateUser(shopId, userId, {role}); notify(t('Role updated'),'success'); state.usersLoaded=false; await loadCollection('users', ()=>api.getUsers(api.shopId), (v)=>{state.users=(v||[]).map(u=>({...u, id:u.id, username:u.username, name:u.name, email:u.email||'', role:u.role, active:u.active!==false, lastLogin:u.last_login||null}));}); render();}catch(err){notify(t('Role update failed')+': '+(err&&err.message?err.message:String(err)),'error');}})(); return;}

  // Super admin: suspend/activate user
  if(e.target.closest('[data-platform-user-toggle]')){const btn=e.target.closest('[data-platform-user-toggle]'); const userId=btn.dataset.platformUserToggle; const currentlyActive = btn.dataset.platformUserActive === 'true'; const shouldActivate = !currentlyActive; (async ()=>{try{notify(shouldActivate?t('Activating user...'):t('Suspending user...'),'info'); if(shouldActivate){await api.updatePlatformUser(userId, {active:true}); notify(t('User activated'),'success');} else {await api.deactivatePlatformUser(userId); notify(t('User suspended'),'success');} state.superadminLoaded=false; render();}catch(err){notify(t('User update failed')+': '+(err&&err.message?err.message:String(err)),'error');}})(); return;}

  // Super admin: change user role
  if(e.target.closest('[data-platform-user-role]')){const select=e.target.closest('[data-platform-user-role]'); const userId=select.dataset.platformUserRole; const role=select.value; (async ()=>{try{notify(t('Updating role...'),'info'); await api.updatePlatformUser(userId, {role}); notify(t('Role updated'),'success'); state.superadminLoaded=false; render();}catch(err){notify(t('Role update failed')+': '+(err&&err.message?err.message:String(err)),'error');}})(); return;}

  // Subscription: select a plan
  if(e.target.closest('[data-subscription-select]')){const btn=e.target.closest('[data-subscription-select]'); const planSlug=btn.dataset.subscriptionSelect; (async ()=>{try{notify(t('Creating subscription...'),'info'); await api.createSubscription(planSlug); notify(t('Subscription created'),'success'); state.subscriptionLoaded=false; await api.getMySubscription().then(s=>{state.mySubscription=s&&s.subscription?s.subscription:s; if(s&&s.plan) state.subscriptionPlan=s.plan;}); render();}catch(err){notify(t('Subscription failed')+': '+(err&&err.message?err.message:String(err)),'error');}})(); return;}
  // Subscription: cancel
  if(e.target.closest('[data-subscription-cancel]')){if(!confirm(t('Cancel your subscription? You will lose access to paid features at period end.'))) return; (async ()=>{try{notify(t('Cancelling...'),'info'); await api.cancelSubscription(); notify(t('Subscription cancelled'),'success'); state.subscriptionLoaded=false; await api.getMySubscription().then(s=>{state.mySubscription=s&&s.subscription?s.subscription:s;}); render();}catch(err){notify(t('Cancel failed')+': '+(err&&err.message?err.message:String(err)),'error');}})(); return;}
  // Subscription: reactivate
  if(e.target.closest('[data-subscription-reactivate]')){(async ()=>{try{notify(t('Reactivating...'),'info'); await api.cancelSubscription({atPeriodEnd:false}); notify(t('Subscription reactivated'),'success'); state.subscriptionLoaded=false; await api.getMySubscription().then(s=>{state.mySubscription=s&&s.subscription?s.subscription:s;}); render();}catch(err){notify(t('Reactivate failed')+': '+(err&&err.message?err.message:String(err)),'error');}})(); return;}
  // Subscription: renew / change plan
  if(e.target.closest('[data-subscription-renew]')){const btn=e.target.closest('[data-subscription-renew]'); const planSlug=btn.dataset.subscriptionRenew||(state.subscriptionPlan&&state.subscriptionPlan.slug); (async ()=>{try{notify(t('Renewing...'),'info'); await api.renewSubscription({planSlug}); notify(t('Subscription renewed'),'success'); state.subscriptionLoaded=false; await api.getMySubscription().then(s=>{state.mySubscription=s&&s.subscription?s.subscription:s; if(s&&s.plan) state.subscriptionPlan=s.plan;}); render();}catch(err){notify(t('Renew failed')+': '+(err&&err.message?err.message:String(err)),'error');}})(); return;}
  // Subscription: manage current plan (same as renew without plan slug)
  if(e.target.closest('[data-subscription-manage]')){const btn=e.target.closest('[data-subscription-manage]'); const planSlug=btn.dataset.subscriptionManage; (async ()=>{try{notify(t('Managing subscription...'),'info'); await api.createSubscription(planSlug); notify(t('Subscription updated'),'success'); state.subscriptionLoaded=false; await api.getMySubscription().then(s=>{state.mySubscription=s&&s.subscription?s.subscription:s; if(s&&s.plan) state.subscriptionPlan=s.plan;}); render();}catch(err){notify(t('Subscription update failed')+': '+(err&&err.message?err.message:String(err)),'error');}})(); return;}

  // Super admin: create shop form
  if(e.target.closest('#platformShopForm')){const f=e.target.closest('#platformShopForm'); e.preventDefault(); const d=data(f); const shopName=(d.name||'').trim(); const slug=(d.slug||'').trim(); if(!shopName||!slug){notify(t('Business name and slug are required'),'error');return;} (async()=>{try{notify(t('Creating business...'),'info');const res=await api.createPlatformShop({name:shopName,slug,currency:d.currency||'NPR',plan:d.plan||'trial',subscription_status:d.subscription_status||'active',tax_rate:num(d.taxRate),vat_number:(d.vatNumber||'')});if(res&&res.success){notify(t('Business created successfully'),'success');state.superadminView='dashboard';state.superadminLoaded=false;render();}else{notify(t('Create failed')+': '+(res&&res.message?res.message:String(res)),'error');}}catch(err){notify(t('Create failed')+': '+(err&&err.message?err.message:String(err)),'error');}})();return;}
  if(e.target.closest('[data-knowledge-tab]')){state.knowledgeTab=e.target.closest('[data-knowledge-tab]').dataset.knowledgeTab; render(); return;}
  if(e.target.closest('[data-kc-new]')){openKcEditor(e.target.closest('[data-kc-new]').dataset.kcNew,''); return;}
  if(e.target.closest('[data-kc-edit]')){const [name,id]=e.target.closest('[data-kc-edit]').dataset.kcEdit.split(':'); openKcEditor(name,id); return;}
  if(e.target.closest('[data-kc-del]')){const [name,id]=e.target.closest('[data-kc-del]').dataset.kcDel.split(':'); if(confirm(t('Delete this master record?'))){const ov={...(state.kcOverrides[name]||{})}; const base=KC_DATASETS[name].base.some(r=>r.id===id); if(base) ov[id]={...(ov[id]||{}),__deleted:true}; else delete ov[id]; state.kcOverrides[name]=ov; save('Master data deleted',''); render();} return;}
  if(e.target.closest('[data-kc-save]')){const [name,id]=e.target.closest('[data-kc-save]').dataset.kcSave.split(':'); const raw=document.getElementById('kcEditJson')?.value||''; let rec; try{rec=sanitizeObject(JSON.parse(raw));}catch{return alert(t('Invalid JSON.'));} if(!rec || typeof rec!=='object' || !String(rec.id||'').trim()) return alert(t('Record ID is required.')); const ov={...(state.kcOverrides[name]||{})}; const key=String(rec.id).trim(); const isBase=KC_DATASETS[name].base.some(r=>r.id===key); ov[key]={...rec,id:key,__new:!isBase}; state.kcOverrides[name]=ov; document.querySelector('.modal-overlay')?.remove(); save('Master data updated',key); render(); return;}
  if(e.target.closest('[data-confirm-toggle]')){const id=e.target.closest('[data-confirm-toggle]').dataset.confirmToggle; const done={...(state.settings.confirmations||{})}; if(done[id]) delete done[id]; else done[id]=true; state.settings.confirmations=done; save('Local confirmation updated',id); render(); return;}
  if(e.target.id==='sidebarToggle' || e.target.closest('#sidebarToggle')){sidebarOpen=!sidebarOpen; render(); return;}
  if(e.target.id==='sidebarClose' || e.target.closest('#sidebarClose') || e.target.id==='sidebarBackdrop' || e.target.closest('#sidebarBackdrop')){sidebarOpen=false; render(); return;}
  if(e.target.id==='export' || e.target.closest('#export')){download('ratnaos-backup-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify(state,null,2),'application/json'); return;}
  // Auth logout
  if(e.target.closest('[data-rate-sync]')){ syncDailyRates({auto:false}); return; }
  if(e.target.closest('[data-lang-set]')){ const next=e.target.closest('[data-lang-set]').dataset.langSet; state.settings.language=next; setLanguage(next); save('Language changed',LOCALES[next].native); return; }
  if(e.target.closest('[data-lang-toggle]')){ const cur=getLanguage(); const next=cur==='en'?'ne':cur==='ne'?'hi':'en'; state.settings.language=next; setLanguage(next); save('Language changed',LOCALES[next].native); return; }
  if(e.target.closest('[data-auth-logout]')){window.RatnaOS.auth.clearBackendSession?.(); window.RatnaOS.auth.logout(); Promise.resolve(window.RatnaOS.logout?.()).catch(()=>{}).finally(()=>render()); return;}

  // Backup management
  if(e.target.closest('[data-backup-create]')){window.RatnaOS.backup.create(); window.RatnaOS.showNotification('Backup created successfully', 'success'); render(); return;}
  if(e.target.closest('[data-backup-list]')){showBackupList(); return;}
  if(e.target.closest('[data-backup-restore]')){const backupId = e.target.closest('[data-backup-restore]').dataset.backupRestore; if(confirm(t('Restore this backup? This will overwrite current data.'))){window.RatnaOS.backup.restore(backupId); window.RatnaOS.showNotification('Backup restored, reloading...', 'success'); setTimeout(()=>location.reload(),1000);} return;}
  if(e.target.closest('[data-backup-delete]')){const backupId = e.target.closest('[data-backup-delete]').dataset.backupDelete; if(confirm(t('Delete this backup?'))){window.RatnaOS.backup.delete(backupId); window.RatnaOS.showNotification('Backup deleted', 'success'); showBackupList();} return;}
  if(e.target.closest('[data-backup-export]')){exportAllBackups(); return;}

  // Report type selection
  if(e.target.closest('[data-report-type]')){state.reportType=e.target.closest('[data-report-type]').dataset.reportType; render(); return;}
  // Report CSV export
  if(e.target.closest('[data-report-export-csv]')){const type=e.target.closest('[data-report-export-csv]').dataset.reportExportCsv; exportReportCSV(type); return;}
  // Report PDF export
  if(e.target.closest('[data-report-export-pdf]')){const type=e.target.closest('[data-report-export-pdf]').dataset.reportExportPdf; exportReportPDF(type); return;}
  // Clear report filters
  if(e.target.closest('[data-report-clear-filters]')){clearReportFilters(); render(); return;}

  // Inventory
  if(e.target.closest('[data-cat]')){const btn=e.target.closest('[data-cat]'); const cat=btn.dataset.cat; document.getElementById('itemCategory').value=cat; document.querySelectorAll('#itemTypeTabs .tab').forEach(t=>t.classList.toggle('active',t===btn)); toggleStoneSection(cat); updateMetalTypeDropdown(cat); return;}
  if(e.target.closest('[data-inv-add]')){state.invFormOpen=true; resetItemForm(); const c=document.getElementById('itemCategory'); if(c)c.value='gold'; document.querySelectorAll('#itemTypeTabs .tab').forEach(t=>t.classList.toggle('active',t.dataset.cat==='gold')); toggleStoneSection('gold'); render(); return;}
  if(e.target.dataset.invCancel!==undefined || e.target.closest('[data-inv-cancel]')){resetItemForm(); notify(t('Edit cancelled'),'info'); return;}
  if(e.target.dataset.invEdit){const item=state.items.find(i=>i.id===e.target.dataset.invEdit); if(item){render(); populateItemForm(item);} notify(t('Editing item'),'info'); return;}
  if(e.target.dataset.invDelete){if(confirm(t('Delete this item?'))){const itemId=e.target.dataset.invDelete; try { await api.deleteItem(itemId); state.items=state.items.filter(i=>i.id!==itemId); notify(t('Item deleted'),'success'); render(); } catch(err) { notify(t('Delete failed')+': '+(err&&err.message?err.message:String(err)),'error'); } } return;}
  if(e.target.dataset.invExport || e.target.closest('[data-inv-export]')){exportInventoryCSV(); notify(t('Inventory exported to CSV'),'success'); return;}
  if(e.target.dataset.invSortDir!==undefined || e.target.closest('[data-inv-sort-dir]')){state.invSortDir=state.invSortDir==='asc'?'desc':'asc'; render(); notify(t('Sort order changed'),'info'); return;}
  if(e.target.closest('[data-inv-reset]')){state.invSearch='';state.invFilterCategory='all';state.invFilterStatus='all';state.invFilterMetal='all';state.invFilterPurity='all';state.invSortBy='createdAt';state.invSortDir='desc'; render(); notify(t('Filters reset'),'info'); return;}
  if(e.target.closest('[data-inv-form-toggle]')){state.invFormOpen = !state.invFormOpen; render(); return;}
  if(e.target.dataset.addStone!==undefined || e.target.closest('[data-add-stone]')){addStoneRow(); return;}
  if(e.target.dataset.delStoneRow){e.target.closest('.stone-detail-row')?.remove(); updateCalculatedFields(); return;}
  if(e.target.dataset.addImages!==undefined || e.target.closest('[data-add-images]')){document.getElementById('itemImages')?.click(); return;}
  if(e.target.dataset.removeImage!==undefined){const idx=parseInt(e.target.dataset.removeImage); const form=document.getElementById('itemForm'); const itemId=form?.dataset.editId; if(itemId){const item=state.items.find(i=>i.id===itemId); if(item&&item.images){item.images.splice(idx,1); item.updatedAt=new Date().toISOString(); save('Image removed',item.code); populateItemForm(item); notify(t('Image removed'),'success');}} return;}

  // POS
  if(e.target.dataset.posAddItem){const item=state.items.find(i=>i.id===e.target.dataset.posAddItem); if(item&&item.status==='stock'){if(!state.posCart) state.posCart=[]; const ex=state.posCart.findIndex(c=>c.itemId===item.id); if(ex>=0) state.posCart[ex].qty+=1; else state.posCart.push(calcCartItem(item,1)); savePOSDraft(); render(); notify(t('Item added to cart'),'success');} else notify(t('Item not available'),'error'); return;}
  if(e.target.dataset.posScanScan){const code=document.getElementById('posBarcodeScan')?.value.trim(); if(!code) return notify(t('Scan a barcode first'),'error'); const item=state.items.find(i=>i.barcode===code||i.sku===code||i.code===code); if(item&&item.status==='stock'){if(!state.posCart) state.posCart=[]; const ex=state.posCart.findIndex(c=>c.itemId===item.id); if(ex>=0) state.posCart[ex].qty+=1; else state.posCart.push(calcCartItem(item,1)); savePOSDraft(); const scanEl=document.getElementById('posBarcodeScan'); if(scanEl) scanEl.value=''; render(); notify(t('Item added to cart'),'success');} else notify(t('Item not found or not available'),'error'); return;}
  if(e.target.dataset.posRemoveItem!==undefined){const idx=parseInt(e.target.dataset.posRemoveItem); if(state.posCart) state.posCart.splice(idx,1); savePOSDraft(); render(); return;}
  if(e.target.dataset.posClearCart!==undefined || e.target.closest('[data-pos-clear-cart]')){state.posCart=[]; state.posExtraDiscount=0; clearPOSDraft(); render(); notify(t('Cart cleared'),'info'); return;}
  if(e.target.dataset.posAddPay!==undefined || e.target.closest('[data-pos-add-pay]')){const wrap=document.getElementById('posPaymentRows'); if(wrap){const total=calcCartTotals(state.posCart||[]).total; const paid=[...wrap.querySelectorAll('[name="payAmount"]')].reduce((s,el)=>s+num(el.value),0); const remaining=rnd(total-paid); wrap.insertAdjacentHTML('beforeend',`<div class="payment-row" style="display:flex;gap:8px;margin-bottom:8px"><select class="field-select" name="payMethod" style="flex:1">${PAYMENT_METHODS.map(m=>`<option value="${m}">${m}</option>`).join('')}</select><input class="field-input" name="payAmount" type="number" style="width:120px" min="0" step="0.01" value="${remaining.toFixed(2)}"><button type="button" class="btn btn-ghost btn-sm" data-pos-remove-pay>×</button></div>`); updatePaymentSummary();} return;}
  if(e.target.dataset.posRemovePay!==undefined || e.target.closest('[data-pos-remove-pay]')){e.target.closest('.payment-row')?.remove(); updatePaymentSummary(); return;}
  if(e.target.dataset.posCheckout!==undefined || e.target.closest('[data-pos-checkout]')){await completePOSale(); return;}
  if(e.target.dataset.posSaveQuote!==undefined || e.target.closest('[data-pos-save-quote]')){savePOSQuote(); return;}
  if(e.target.dataset.posViewInvoice){const sale=state.sales.find(s=>s.id===e.target.dataset.posViewInvoice); if(sale) showInvoiceModal(sale); return;}
  if(e.target.dataset.printInvoice){printInvoice(e.target.dataset.printInvoice); return;}
  if(e.target.dataset.posNewCustomer!==undefined || e.target.closest('[data-pos-new-customer]')){showCustomerModal(); return;}
  if(e.target.dataset.saveCustomer!==undefined || e.target.closest('[data-save-customer]')){saveCustomerFromModal(); return;}

  // Metals
  if(e.target.dataset.metalAdd!==undefined || e.target.closest('[data-metal-add]')){showMetalTxnModal(); return;}
  if(e.target.dataset.metalEdit){const t=state.metalManagement.transactions.find(x=>x.id===e.target.dataset.metalEdit); if(t){if(!canEditTransaction(t)) return notify(t('Cannot edit posted transaction in closed period'),'error'); showMetalTxnModal(t);} return;}
  if(e.target.dataset.metalDelete){const t=state.metalManagement.transactions.find(x=>x.id===e.target.dataset.metalDelete); if(t){if(!canEditTransaction(t)) return notify(t('Cannot delete posted transaction in closed period'),'error'); if(confirm(t('Delete this transaction?'))){notify(t('Deleting metal transaction...'),'info'); try { await api.deleteMetalTransaction(t.id); state.metalManagement.transactions=state.metalManagement.transactions.filter(x=>x.id!==t.id); notify(t('Transaction deleted'),'success'); render(); } catch(err) { notify(err.message || t('Metal transaction delete failed'), 'error'); } }} return;}
  if(e.target.dataset.metalExport!==undefined || e.target.closest('[data-metal-export]')){exportMetalCSV(); notify(t('Metal transactions exported'),'success'); return;}
  if(e.target.dataset.metalSaveTxn!==undefined || e.target.closest('[data-metal-save-txn]')){await saveMetalTxnFromModal(); return;}
  if(e.target.dataset.metalPostPeriod!==undefined || e.target.closest('[data-metal-post-period]')){const period=new Date().toISOString().slice(0,7); if(confirm(t('Post period')+' '+period+'? '+t('Transactions in this month will be locked.'))){postPeriod(period); save('Period posted',period); notify(t('Period posted'),'success');} return;}

  // Karigar / Jobs
  if(e.target.dataset.kNew!==undefined || e.target.closest('[data-k-new]') || e.target.dataset.action==='new' || e.target.closest('[data-action="new"]')){state.karigarEditId=''; state.karigarSelectedId=''; state.karigarView='new'; render(); notify(t('New karigar form opened'),'info'); return;}
  if(e.target.dataset.kSelect){state.karigarSelectedId=e.target.dataset.kSelect; render(); return;}
  if(e.target.dataset.kEdit){state.karigarEditId=e.target.dataset.kEdit; state.karigarSelectedId=e.target.dataset.kEdit; render(); return;}
  if(e.target.dataset.kCancelEdit!==undefined || e.target.closest('[data-k-cancel-edit]')){state.karigarEditId=''; render(); return;}
  if(e.target.dataset.supplierNew!==undefined || e.target.closest('[data-supplier-new]')){state.supplierEditId=''; state.supplierView='new'; render(); notify(t('New supplier form opened'),'info'); return;}
  if(e.target.dataset.supplierEdit){state.supplierEditId=e.target.dataset.supplierEdit; state.supplierView='edit'; render(); return;}
  if(e.target.dataset.supplierCancelEdit!==undefined || e.target.closest('[data-supplier-cancel-edit]')){state.supplierEditId=''; state.supplierView='list'; render(); return;}
  if(e.target.dataset.supplierLedger){state.supplierSelectedId=e.target.dataset.supplierLedger; state.supplierView='ledger'; render(); return;}
  if(e.target.dataset.eNew!==undefined || e.target.closest('[data-expense-new]')){state.expenseEditId=''; state.expenseView='new'; render(); notify(t('New expense form opened'),'info'); return;}
  if(e.target.dataset.eEdit){state.expenseEditId=e.target.dataset.eEdit; state.expenseView='edit'; render(); return;}
  if(e.target.dataset.eCancelEdit!==undefined || e.target.closest('[data-expense-cancel-edit]')){state.expenseEditId=''; state.expenseView='list'; render(); return;}
  if(e.target.dataset.eDelete){if(confirm(t('Delete this expense? This cannot be undone.'))){notify(t('Deleting expense...'),'info'); try { await api.deleteExpense(e.target.dataset.eDelete); state.expenses=state.expenses.filter(x=>x.id!==e.target.dataset.eDelete); notify(t('Expense deleted'),'success'); render(); } catch(err){ notify(err.message || t('Expense delete failed'),'error'); }} return;}
  if(e.target.dataset.jobSelect){state.karigarSelectedJobId=e.target.dataset.jobSelect; if(tab!=='karigar' && e.target.closest('[data-tab="karigar"]')){tab='karigar';} render(); setTimeout(()=>document.getElementById('jobDetail')?.scrollIntoView({behavior:'smooth',block:'start'}),50); return;}
  if(e.target.dataset.jobPrint){const j=getJob(e.target.dataset.jobPrint); if(j) downloadJobCardPDF(j); notify(t('Job card downloaded'),'success'); return;}
  if(e.target.dataset.jobDetail){state.productionView='detail'; state.productionViewId=e.target.dataset.jobDetail; render(); return;}
  if(e.target.dataset.productionBack!==undefined || e.target.closest('[data-production-back]')){state.productionView='list'; render(); return;}
  if(e.target.dataset.jobAddPhotos){document.getElementById('photos'+e.target.dataset.jobAddPhotos)?.click(); return;}
  if(e.target.dataset.jobStage){showJobStageModal(e.target.dataset.jobStage); return;}
  if(e.target.dataset.jobIssue){showJobIssueModal(e.target.dataset.jobIssue); return;}
  if(e.target.dataset.jobReturn){showJobReturnModal(e.target.dataset.jobReturn); return;}

  // Repairs
  if(e.target.dataset.rNew!==undefined || e.target.closest('[data-r-new]') || e.target.dataset.action==='new' || e.target.closest('[data-action="new"]')){if(tab==='repair'){state.repairEditId=''; state.repairView='new'; render(); notify(t('New repair form opened'),'info');} return;}
  if(e.target.dataset.repairEdit){state.repairEditId=e.target.dataset.repairEdit; state.repairView='edit'; render(); return;}
  if(e.target.dataset.repairDel){if(confirm(t('Delete this repair job?'))){const rid=e.target.dataset.repairDel; try { await api.deleteRepair(rid); state.repairs=state.repairs.filter(x=>x.id!==rid); notify(t('Repair deleted'),'success'); render(); } catch(err){ notify(err.message || t('Repair delete failed'),'error'); }} return;}
  if(e.target.dataset.rCancelEdit!==undefined || e.target.closest('[data-repair-cancel-edit]')){state.repairEditId=''; state.repairView='list'; render(); return;}

  // Cash Drawer
  if(e.target.dataset.cashdrawerNew!==undefined || e.target.closest('[data-cashdrawer-new]')){state.cashDrawerView='new'; state.cashDrawerDetailId=''; render(); return;}
  if(e.target.dataset.cashdrawerBack){state.cashDrawerView='list'; state.cashDrawerDetailId=''; render(); return;}
  if(e.target.dataset.cashdrawerOpen){state.cashDrawerDetailId=e.target.dataset.cashdrawerOpen; state.cashDrawerView='detail'; render(); return;}
  if(e.target.dataset.cashdrawerClose){const did=e.target.dataset.cashdrawerClose; const drawer=state.cashDrawers.find(d=>d.id===did); if(!drawer) return notify(t('Drawer not found'),'error'); const amt=prompt(t('Enter closing balance (NPR)'), ''); if(amt===null) return; try{ await api.closeCashDrawer(did, {closing_balance:num(amt)*100, notes:''}); state.cashDrawerView='list'; state.cashDrawerDetailId=''; state.cashDrawersLoaded=false; await loadCollection('cashDrawers', ()=>api.getCashDrawers(), (v)=>{state.cashDrawers=v;}); notify(t('Drawer closed'),'success'); render(); }catch(err){notify(t('Close failed')+': '+(err&&err.message?err.message:String(err)),'error');} return;}
  if(e.target.dataset.cashdrawerTxn||e.target.dataset.cashdrawerTxnOut){const did=e.target.dataset.cashdrawerTxn||e.target.dataset.cashdrawerTxnOut; const type=e.target.dataset.cashdrawerTxn ? 'cash_in' : 'cash_out'; const amt=prompt(t('Enter amount (NPR)'), ''); if(amt===null||!amt.trim()) return; const reason=prompt(t('Reason'), ''); try{ await api.addCashDrawerTxn(did, {type, amount_cents:num(amt)*100, reason:reason||''}); notify(t('Transaction recorded'),'success'); render(); }catch(err){notify(t('Transaction failed')+': '+(err&&err.message?err.message:String(err)),'error');} return;}

  // Cash drawer form submit
  if(e.target.closest('#cashDrawerForm')){const f=e.target.closest('#cashDrawerForm'); e.preventDefault(); const d=data(f); try{ await api.createCashDrawer({openingBalance:num(d.openingBalance)*100, notes:d.notes||''}); state.cashDrawerView='list'; state.cashDrawersLoaded=false; await loadCollection('cashDrawers', ()=>api.getCashDrawers(), (v)=>{state.cashDrawers=v;}); notify(t('Drawer opened'),'success'); render(); }catch(err){notify(t('Open failed')+': '+(err&&err.message?err.message:String(err)),'error');} return;}

  // Branches
  if(e.target.dataset.branchNew!==undefined || e.target.closest('[data-branch-new]')){state.branchView='new'; state.branchEditId=''; render(); return;}
  if(e.target.dataset.branchBack){state.branchView='list'; state.branchEditId=''; render(); return;}
  if(e.target.dataset.branchEdit){state.branchView='edit'; state.branchEditId=e.target.dataset.branchEdit; render(); return;}
  if(e.target.dataset.branchToggle){const bid=e.target.dataset.branchToggle; const b=state.branches.find(x=>x.id===bid); if(!b) return notify(t('Branch not found'),'error'); try{ await api.updateBranch(bid, {active: b.active === false}); state.branchesLoaded=false; await loadCollection('branches', ()=>api.getBranches(), (v)=>{state.branches=v;}); notify(t('Branch updated'),'success'); render(); }catch(err){notify(t('Toggle failed')+': '+(err&&err.message?err.message:String(err)),'error');} return;}
  if(e.target.dataset.branchDel){if(confirm(t('Delete this branch?'))){const bid=e.target.dataset.branchDel; try{ await api.deleteBranch(bid); state.branches=state.branches.filter(x=>x.id!==bid); notify(t('Branch deleted'),'success'); render(); }catch(err){notify(t('Delete failed')+': '+(err&&err.message?err.message:String(err)),'error');}} return;}
  if(e.target.closest('#branchForm')){const f=e.target.closest('#branchForm'); e.preventDefault(); const d=data(f); const editId=f.dataset.editId; try{ if(editId){ await api.updateBranch(editId, {name:d.name, code:d.code, address:d.address||'', phone:d.phone||'', is_headquarters: d.isHeadquarters === 'on' || d.isHeadquarters === true, active: d.isActive !== 'off'}); state.branchView='list'; state.branchEditId=''; } else { await api.createBranch({name:d.name, code:d.code, address:d.address||'', phone:d.phone||'', is_headquarters: d.isHeadquarters === 'on' || d.isHeadquarters === true}); state.branchView='list'; } state.branchesLoaded=false; await loadCollection('branches', ()=>api.getBranches(), (v)=>{state.branches=v;}); notify(t('Branch saved'),'success'); render(); }catch(err){notify(t('Save failed')+': '+(err&&err.message?err.message:String(err)),'error');} return;}

  // Stock Counts
  if(e.target.dataset.stockcountNew!==undefined || e.target.closest('[data-stockcount-new]')){state.stockCountView='new'; state.stockCountDetailId=''; state.stockCountItemId=''; render(); return;}
  if(e.target.dataset.stockcountBack){state.stockCountView='list'; state.stockCountDetailId=''; state.stockCountItemId=''; render(); return;}
  if(e.target.dataset.stockcountOpen){state.stockCountView='detail'; state.stockCountDetailId=e.target.dataset.stockcountOpen; state.stockCountItemId=''; render(); return;}
  if(e.target.dataset.stockcountCount){state.stockCountView='detail'; state.stockCountDetailId=e.target.dataset.stockcountCount; state.stockCountItemId=''; render(); return;}
  if(e.target.dataset.stockcountPost){const cid=e.target.dataset.stockcountPost; try{ await api.postStockCount(cid, ''); state.stockCountView='list'; state.stockCountDetailId=''; state.stockCountsLoaded=false; await loadCollection('stockCounts', ()=>api.getStockCounts(), (v)=>{state.stockCounts=v;}); await loadCollection('stockAdjustments', ()=>api.getStockAdjustments(), (v)=>{state.stockAdjustments=v;}); notify(t('Stock count posted'),'success'); render(); }catch(err){notify(t('Post failed')+': '+(err&&err.message?err.message:String(err)),'error');} return;}
  if(e.target.dataset.stockcountDel){if(confirm(t('Delete this stock count?'))){const cid=e.target.dataset.stockcountDel; try{ await api.deleteStockCount(cid); state.stockCounts=state.stockCounts.filter(x=>x.id!==cid); notify(t('Stock count deleted'),'success'); render(); }catch(err){notify(t('Delete failed')+': '+(err&&err.message?err.message:String(err)),'error');}} return;}
  if(e.target.dataset.stockcountAddItem){state.stockCountView='newitem'; state.stockCountItemId=e.target.dataset.stockcountAddItem; state.stockCountDetailId=''; render(); return;}
  if(e.target.dataset.stockcountBackToDetail){const cid=e.target.dataset.stockcountBackToDetail; state.stockCountView='detail'; state.stockCountDetailId=cid; state.stockCountItemId=''; render(); return;}
  if(e.target.dataset.scitemSave){const itemId=e.target.dataset.scitemSave; const row=e.target.closest('tr'); const qtyInput=row.querySelector('[data-scitem-qty="'+itemId+'"]'); const wtInput=row.querySelector('[data-scitem-wt="'+itemId+'"]'); try{ await api.updateStockCountItem(state.stockCountDetailId, itemId, {counted_quantity: num(qtyInput.value), counted_weight: num(wtInput.value)}); state.stockCountsLoaded=false; await loadCollection('stockCounts', ()=>api.getStockCounts(), (v)=>{state.stockCounts=v;}); notify(t('Item counted'),'success'); render(); }catch(err){notify(t('Save failed')+': '+(err&&err.message?err.message:String(err)),'error');} return;}
  if(e.target.closest('#stockCountForm')){const f=e.target.closest('#stockCountForm'); e.preventDefault(); const d=data(f); try{ await api.createStockCount({branch_id: d.branch_id || null, count_date: d.count_date, notes: d.notes||''}); state.stockCountView='list'; state.stockCountDetailId=''; state.stockCountsLoaded=false; await loadCollection('stockCounts', ()=>api.getStockCounts(), (v)=>{state.stockCounts=v;}); notify(t('Stock count created'),'success'); render(); }catch(err){notify(t('Create failed')+': '+(err&&err.message?err.message:String(err)),'error');} return;}
  if(e.target.closest('#stockCountItemForm')){const f=e.target.closest('#stockCountItemForm'); e.preventDefault(); const d=data(f); const countId=f.querySelector('#stockCountId').value; try{ await api.addStockCountItem(countId, {sku:d.sku, name:d.name, category:d.category||'gold', metal_type:d.metal_type||'Gold', purity:d.purity||'22K', system_quantity: num(d.system_quantity||0), system_weight: num(d.system_weight||0), counted_quantity: num(d.counted_quantity||0), counted_weight: num(d.counted_weight||0), notes: d.notes||''}); state.stockCountView='detail'; state.stockCountDetailId=countId; state.stockCountItemId=''; state.stockCountsLoaded=false; await loadCollection('stockCounts', ()=>api.getStockCounts(), (v)=>{state.stockCounts=v;}); notify(t('Item added'),'success'); render(); }catch(err){notify(t('Add failed')+': '+(err&&err.message?err.message:String(err)),'error');} return;}

  // Stock Adjustments
  if(e.target.dataset.stockadjNew!==undefined || e.target.closest('[data-stockadj-new]')){state.stockAdjustmentView='new'; state.stockAdjustmentDetailId=''; state.stockAdjustmentItemId=''; render(); return;}
  if(e.target.dataset.stockadjBack){state.stockAdjustmentView='list'; state.stockAdjustmentDetailId=''; state.stockAdjustmentItemId=''; render(); return;}
  if(e.target.dataset.stockadjOpen){state.stockAdjustmentView='detail'; state.stockAdjustmentDetailId=e.target.dataset.stockadjOpen; state.stockAdjustmentItemId=''; render(); return;}
  if(e.target.dataset.stockadjPost){const aid=e.target.dataset.stockadjPost; try{ await api.postStockAdjustment(aid); state.stockAdjustmentView='list'; state.stockAdjustmentDetailId=''; state.stockAdjustmentsLoaded=false; await loadCollection('stockAdjustments', ()=>api.getStockAdjustments(), (v)=>{state.stockAdjustments=v;}); await loadCollection('stockCounts', ()=>api.getStockCounts(), (v)=>{state.stockCounts=v;}); notify(t('Adjustment posted'),'success'); render(); }catch(err){notify(t('Post failed')+': '+(err&&err.message?err.message:String(err)),'error');} return;}
  if(e.target.dataset.stockadjDel){if(confirm(t('Delete this adjustment?'))){const aid=e.target.dataset.stockadjDel; try{ await api.deleteStockAdjustment(aid); state.stockAdjustments=state.stockAdjustments.filter(x=>x.id!==aid); notify(t('Adjustment deleted'),'success'); render(); }catch(err){notify(t('Delete failed')+': '+(err&&err.message?err.message:String(err)),'error');}} return;}
  if(e.target.dataset.stockadjAddItem){state.stockAdjustmentView='newitem'; state.stockAdjustmentItemId=e.target.dataset.stockadjAddItem; state.stockAdjustmentDetailId=''; render(); return;}
  if(e.target.dataset.stockadjAddItem2){state.stockAdjustmentView='newitem'; state.stockAdjustmentItemId=e.target.dataset.stockadjAddItem2; state.stockAdjustmentDetailId=''; render(); return;}
  if(e.target.dataset.stockadjPost2){const aid=e.target.dataset.stockadjPost2; try{ await api.postStockAdjustment(aid); state.stockAdjustmentView='list'; state.stockAdjustmentDetailId=''; state.stockAdjustmentsLoaded=false; await loadCollection('stockAdjustments', ()=>api.getStockAdjustments(), (v)=>{state.stockAdjustments=v;}); await loadCollection('stockCounts', ()=>api.getStockCounts(), (v)=>{state.stockCounts=v;}); notify(t('Adjustment posted'),'success'); render(); }catch(err){notify(t('Post failed')+': '+(err&&err.message?err.message:String(err)),'error');} return;}
  if(e.target.dataset.stockadjBackToDetail){const aid=e.target.dataset.stockadjBackToDetail; state.stockAdjustmentView='detail'; state.stockAdjustmentDetailId=aid; state.stockAdjustmentItemId=''; render(); return;}
  if(e.target.closest('#stockAdjustmentForm')){const f=e.target.closest('#stockAdjustmentForm'); e.preventDefault(); const d=data(f); try{ await api.createStockAdjustment({branch_id: d.branch_id || null, adjustment_date: d.adjustment_date, type: d.type, reason: d.reason, notes: d.notes||''}); state.stockAdjustmentView='list'; state.stockAdjustmentDetailId=''; state.stockAdjustmentsLoaded=false; await loadCollection('stockAdjustments', ()=>api.getStockAdjustments(), (v)=>{state.stockAdjustments=v;}); notify(t('Adjustment created'),'success'); render(); }catch(err){notify(t('Create failed')+': '+(err&&err.message?err.message:String(err)),'error');} return;}
  if(e.target.closest('#stockAdjustmentItemForm')){const f=e.target.closest('#stockAdjustmentItemForm'); e.preventDefault(); const d=data(f); const adjId=f.querySelector('#stockAdjustmentId').value; try{ await api.addStockAdjustmentItem(adjId, {sku:d.sku, name:d.name, metal_type:d.metal_type||'Gold', purity:d.purity||'22K', quantity_delta: num(d.quantity_delta||0), weight_delta: num(d.weight_delta||0), unit_cost_cents: num(d.unit_cost_cents||0)*100, notes: d.notes||''}); state.stockAdjustmentView='detail'; state.stockAdjustmentDetailId=adjId; state.stockAdjustmentItemId=''; state.stockAdjustmentsLoaded=false; await loadCollection('stockAdjustments', ()=>api.getStockAdjustments(), (v)=>{state.stockAdjustments=v;}); notify(t('Item added'),'success'); render(); }catch(err){notify(t('Add failed')+': '+(err&&err.message?err.message:String(err)),'error');} return;}

  // Repair form submit
  if(e.target.closest('#repairForm')){const f=e.target.closest('#repairForm'); e.preventDefault(); const d=data(f); const editId=f.dataset.editId; if(editId){const balanceCents=Math.max(0, num(d.finalCents||0)*100 - num(d.advanceCents||0)*100); try{ await api.updateRepair(editId, {customerName:d.customerName, phone:d.phone, itemDescription:d.itemDescription, metalType:d.metalType, purity:d.purity, weight:num(d.weight), repairType:d.repairType, status:d.status, estimateCents:num(d.estimateCents)*100, finalCents:num(d.finalCents)*100, advanceCents:num(d.advanceCents)*100, balanceCents, deliveryDate:d.deliveryDate, notes:d.notes}); state.repairEditId=''; state.repairView='list'; state.repairsLoaded=false; await loadCollection('repairs', ()=>api.getRepairs(), (v)=>{state.repairs=v;}); notify(t('Repair updated'),'success'); render(); }catch(err){notify(t('Update failed')+': '+(err&&err.message?err.message:String(err)),'error');}} else {try{ await api.createRepair({customerName:d.customerName, phone:d.phone, itemDescription:d.itemDescription, metalType:d.metalType, purity:d.purity, weight:num(d.weight), repairType:d.repairType, estimateCents:num(d.estimateCents)*100, notes:d.notes, deliveryDate:d.deliveryDate}); state.repairView='list'; state.repairsLoaded=false; await loadCollection('repairs', ()=>api.getRepairs(), (v)=>{state.repairs=v;}); notify(t('Repair created'),'success'); render(); }catch(err){notify(t('Create failed')+': '+(err&&err.message?err.message:String(err)),'error');}} return;}

  // Production materials tabs
  if(e.target.closest('.tab[data-mat-tab]')){const btn=e.target.closest('.tab[data-mat-tab]'); document.querySelectorAll('.tabs .tab[data-mat-tab]').forEach(t=>t.classList.remove('active')); btn.classList.add('active'); document.querySelectorAll('.mat-tab-panel').forEach(p=>p.style.display='none'); const panel=document.getElementById('mat-'+btn.dataset.matTab); if(panel) panel.style.display='block'; return;}

  // BOM helpers
  if(e.target.dataset.addstone!==undefined || e.target.closest('[data-addstone]')){const wrap=document.querySelector('#bomStones'); if(wrap){const idx=Date.now(); const stoneTypes=['Diamond','Ruby','Sapphire','Emerald','Cubic Zirconia','Coral','Pearl','Navaratna']; const unitOpts=Object.keys(UNITS).map(u=>`<option>${esc(u)}</option>`).join(''); const stoneSelect=`<select class="field-select" name="stoneType_${idx}">${stoneTypes.map(s=>`<option>${esc(s)}</option>`).join('')}</select>`; const stoneUnitSelect=`<select class="field-select" name="stoneUnit_${idx}">${unitOpts}</select>`; wrap.insertAdjacentHTML('beforeend',`<div class="stone-row" data-idx="${idx}" style="display:grid;grid-template-columns:1.2fr .7fr 1fr 1fr 1fr 1fr auto;gap:8px;margin-bottom:8px"><div>${stoneSelect}</div><div><input class="field-input" name="stoneQty_${idx}" type="number" value="1" min="1"></div><div><input class="field-input" name="stoneWt_${idx}" type="number" value="" min="0" step="0.001"></div><div>${stoneUnitSelect}</div><div><input class="field-input" name="stoneRate_${idx}" type="number" value="" min="0" step="0.01"></div><div><input class="field-input" name="stoneSetting_${idx}" type="number" value="0" min="0" step="0.01"></div><button type="button" class="btn btn-ghost btn-sm" data-delstone="${idx}">×</button></div>`);} return;}
  if(e.target.dataset.delstone){document.querySelector('.stone-row[data-idx="'+e.target.dataset.delstone+'"]')?.remove(); return;}
  if(e.target.dataset.bomview){const b=state.boms.find(x=>x.id===e.target.dataset.bomview); if(b){alert(t('Bill of Materials (BOM) / Job Card')+': '+b.code+' - '+b.name);} return;}
  if(e.target.dataset.bomcsv || e.target.dataset.bompdf){/* lightweight placeholder - cost shown on card */ alert(t('Use the cost summary card on page for details.')); return;}
});

document.addEventListener('change',async e=>{
  if(e.target.id==='language'){ state.settings.language=e.target.value; setLanguage(e.target.value); save('Language changed',LOCALES[e.target.value]?.native||e.target.value); return; }
  if(e.target.id==='numeralStyle'){ state.settings.numeralStyle=e.target.value; setNumeralStyle(e.target.value); save('Settings updated',''); return; }
  if(e.target.id==='kcRingSystem'){kcUI.ringSystem=e.target.value; const out=document.getElementById('kcRingResult'); if(out) out.innerHTML=kcRingResultHTML(); return;}
  if(e.target.id==='acctLedgerSelect'){acctUI.account=e.target.value; render(); return;}
  if(e.target.id==='country'){
    const code=e.target.value;
    state.settings=applyCountryPreset({...state.settings,country:code},code);
    setCountry(code);
    persistState();
    // Keep unsaved shop edits: refresh only the dependent fields and the profile card.
    const sync=(id,val)=>{ const el=document.getElementById(id); if(el) el.value=val; };
    sync('currency',state.settings.currency);
    sync('taxRate',state.settings.taxRate);
    sync('taxLabel',state.settings.taxLabel);
    sync('weightUnit',state.settings.weightUnit);
    sync('dial',state.settings.dial);
    sync('calendar',state.settings.calendar||'ad');
    const rp=document.getElementById('regionalProfile');
    if(rp) rp.outerHTML=regionalProfileCard();
    return;
  }
  if(e.target.id==='itemImages') handleImageUpload(e.target.files);
  if(e.target.dataset.posQty!==undefined){const idx=parseInt(e.target.dataset.posQty); const qty=Math.max(1,parseInt(e.target.value)||1); if(state.posCart&&state.posCart[idx]){state.posCart[idx].qty=qty; refreshPOSUI();} return;}
  if(e.target.matches('select[data-job-stage-status]')){const job=getJob(e.target.dataset.jobStageStatus); if(job){const stId=e.target.dataset.stageId; updateJobStage(job,stId,{status:e.target.value}); render(); state.karigarSelectedJobId=job.id;}}
  if(e.target.id==='posCustomerSelect'){const details=document.getElementById('posCustomerDetails'); const c=getCustomer(e.target.value); if(c&&details){details.style.display='block'; details.innerHTML=`<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><div><strong>Phone:</strong> ${esc(c.phone||'-')}</div><div><strong>Email:</strong> ${esc(c.email||'-')}</div><div><strong>GSTIN:</strong> ${esc(c.gstin||'-')}</div><div><strong>Balance:</strong> ${money(c.balance||0)}</div></div>`;} else if(details){details.style.display='none'; details.innerHTML='';}}
  if(e.target.id==='invFilterCategory'){state.invFilterCategory=e.target.value; render();}
  if(e.target.id==='invFilterStatus'){state.invFilterStatus=e.target.value; render();}
  if(e.target.id==='invFilterMetal'){state.invFilterMetal=e.target.value; render();}
  if(e.target.id==='invFilterPurity'){state.invFilterPurity=e.target.value; render();}
  if(e.target.id==='invSortBy'){state.invSortBy=e.target.value; render();}
  if(e.target.id==='metalFilterMetal'){state.metalFilterMetal=e.target.value; render();}
  if(e.target.id==='metalFilterType'){state.metalFilterType=e.target.value; render();}
  if(e.target.id==='metalFilterPurity'){state.metalFilterPurity=e.target.value; render();}
  if(e.target.id==='metalFilterPosted'){state.metalFilterPosted=e.target.value; render();}
  if(e.target.id==='karigarJobFilterStatus'){state.karigarJobFilterStatus=e.target.value; render();}
  if(e.target.id==='karigarJobFilterKarigar'){state.karigarJobFilterKarigar=e.target.value; render();}
  if(e.target.id==='jobPhotoInput'){
    const job=getJob(e.target.dataset.jobPhoto); if(job && e.target.files?.length){
      for(const file of Array.from(e.target.files).slice(0,8)){
        const dataUrl=await fileToDataUrl(file);
        addJobPhoto(job,dataUrl,file.name,'');
      }
      render();;
    }
  }
  if(e.target.matches('input[data-job-photos]')){
    const job=getJob(e.target.dataset.jobPhotos); if(job && e.target.files?.length){
      for(const file of Array.from(e.target.files).slice(0,8)){
        const dataUrl=await fileToDataUrl(file);
        addJobPhoto(job,dataUrl,file.name,'');
      }
      render();
    }
  }
});

let searchRenderTimer=null;
function scheduleRender(delay=120){ clearTimeout(searchRenderTimer); searchRenderTimer=setTimeout(()=>render(),delay); }

document.addEventListener('input',e=>{
  if(e.target.id==='kcSearch'){const value=e.target.value; const pos=e.target.selectionStart; kcUI.query=value; render(); const el=document.getElementById('kcSearch'); if(el){el.focus(); try{el.setSelectionRange(pos,pos)}catch{}} return;}
  if(e.target.id==='kcConvType'){kcUI.type=e.target.value; const d=kcDflt(kcUI.type); kcUI.from=d.from; kcUI.to=d.to; render(); return;}
  if(e.target.id==='kcConvFrom'){kcUI.from=e.target.value; const out=document.getElementById('kcConvResult'); if(out) out.innerHTML=kcConvertResult(); return;}
  if(e.target.id==='kcConvTo'){kcUI.to=e.target.value; const out=document.getElementById('kcConvResult'); if(out) out.innerHTML=kcConvertResult(); return;}
  if(e.target.id==='kcConvValue'){kcUI.value=e.target.value; const out=document.getElementById('kcConvResult'); if(out) out.innerHTML=kcConvertResult(); return;}
  if(e.target.id==='kcRingSize'){kcUI.ringSize=e.target.value; const out=document.getElementById('kcRingResult'); if(out) out.innerHTML=kcRingResultHTML(); return;}
  if(e.target.id==='acctVoucherSearch'){acctUI.voucherQuery=e.target.value; const card=e.target.closest('.card'); if(card){const list=voucherRegister(state).filter(j=>{const q=e.target.value.toLowerCase();return !q||[j.no,j.reference,j.memo,j.voucherType].join(' ').toLowerCase().includes(q);}); const body=card.querySelector('.table-wrap'); if(body) body.outerHTML=rows(['Number','Type','Date','Reference','Memo','Amount','Status',''],list.map(j=>`<tr><td class="mono">${esc(j.no)}</td><td>${esc(t(j.voucherType||'Journal'))}</td><td class="mono">${esc(j.date)}</td><td>${esc(j.reference||'')}</td><td class="small">${esc(j.memo||'')}</td><td class="mono align-right">${acctMoney(j.debit)}</td><td>${j.status==='reversed'?kcBadge(t('Reversed'),'badge-warn'):kcBadge(t('Posted'),'badge-completed')}</td><td></td></tr>`).join(''));} return;}
  if(e.target.id==='invSearch'){state.invSearch=e.target.value; scheduleRender();}
  if(e.target.id==='metalSearch'){state.metalSearch=e.target.value; scheduleRender();}
  if(e.target.id==='posItemSearch'){state.posItemSearch=e.target.value; scheduleRender();}
  if(e.target.id==='karigarJobSearch'){state.karigarJobSearch=e.target.value; scheduleRender();}
  if(e.target.id==='posExtraDiscount'){ refreshPOSUI(); return; }
  if(e.target.dataset.posQty!==undefined){ const idx=parseInt(e.target.dataset.posQty); const qty=Math.max(1,parseInt(e.target.value)||1); if(state.posCart&&state.posCart[idx]){ state.posCart[idx].qty=qty; refreshPOSUI(); } return; }
  if(e.target.name==='payAmount'){ e.target.dataset.touched='1'; updatePaymentSummary(); return; }
  if(e.target.closest('#metalTxnForm')){ updateMetalTxnPreview(); return; }
  if(e.target.closest('#exchange')){ updateExchangePreview(); return; }
  if(['grossWeight','stoneWeight','netWeight','purity','makingCharge','wastagePercent','sellingPrice','metalType'].includes(e.target.name||e.target.id)) updateCalculatedFields();
  if(e.target.closest('#stoneDetailsRows')) updateCalculatedFields();
  if(e.target.name==='wastagePercent'){const net=num(document.getElementById('netWeight')?.value); const wp=num(e.target.value); const ww=document.getElementById('wastageWeight'); if(ww) ww.value=rnd(net*wp/100).toFixed(3); updateCalculatedFields();}
  if(e.target.id==='cvVal'||e.target.id==='cvFrom'||e.target.id==='cvTo'){const val=num(document.getElementById('cvVal')?.value); const from=document.getElementById('cvFrom')?.value; const to=document.getElementById('cvTo')?.value; const res=convert(val,from,to); const out=document.getElementById('cvResult'); if(out) out.innerHTML=`${val} ${from} = <strong>${res.toFixed(4)} ${to}</strong>`;}
});

document.addEventListener('keyup',e=>{
  if(e.target.id==='posBarcodeScan'&&e.key==='Enter'){document.querySelector('[data-pos-scan-scan]')?.click();}
});

document.addEventListener('blur',e=>{
  if(e.target.matches('input[data-job-stage-note]')){
    const job=getJob(e.target.dataset.jobStageNote); if(job){const st=job.stages.find(s=>s.id===e.target.dataset.stageId); if(st && st.notes!==e.target.value){st.notes=e.target.value; job.updatedAt=new Date().toISOString();}} 
  }
},true);

document.addEventListener('submit',async e=>{
  e.preventDefault();
  const f=e.target, d=data(f);
  const formId = f.getAttribute('id');

  if(formId==='rates'){if(num(d.gold)<=0||num(d.silver)<=0) return notify(t('Rates must be positive'),'error'); state.rates={gold:num(d.gold),silver:num(d.silver)}; save('Rates updated','Gold and silver rates'); notify(t('Rates updated successfully'),'success'); return;}
  if(formId==='posRates'){if(num(d.gold)<=0||num(d.silver)<=0) return notify(t('Rates must be positive'),'error'); state.rates={gold:num(d.gold),silver:num(d.silver)}; (state.posCart||[]).forEach(c=>{const item=state.items.find(i=>i.id===c.itemId); if(item){const nc=calcCartItem(item,c.qty); Object.assign(c,nc,{discount:c.discount||0}); c.taxable=rnd(c.subtotal-c.discount); c.tax=calcTax(c.taxable); c.total=calcGross(c.taxable,c.tax);}}); save('POS Rates updated','Gold and silver rates'); notify(t('POS rates updated successfully'),'success'); return;}

  if(formId==='userForm'){
    // Permission check: users:create required
    if(!window.RatnaOS?.auth?.hasPermission?.('users:create')){
      notify(t('Insufficient permissions to create users'), 'error');
      return;
    }
    const shopId=d.shopId||api.shopId||'shop_default';
    const name=(d.name||'').trim();
    const username=(d.username||'').trim();
    const password=d.password||'';
    const email=(d.email||'').trim();
    const role=d.role||'sales';
    if(!name||!username||!password||!role) return notify(t('Name, username, password and role are required'),'error');
    if(password.length<10) return notify(t('Password must be at least 10 characters'),'error');
    try {
      notify(t('Creating user...'),'info');
      const res = await api.createUser(shopId, {username, password, role, name, email});
      if(res && res.success){
        notify(t('User created successfully'),'success');
        state.settingsView='users';
        state.usersLoaded=false;
        await loadCollection('users', ()=>api.getUsers(api.shopId), (v)=>{state.users=(v||[]).map(u=>({...u, id:u.id, username:u.username, name:u.name, email:u.email||'', role:u.role, active:u.active!==false, lastLogin:u.last_login||null}));});
        render();
      } else {
        notify(t('User creation failed')+': '+(res&&res.message?res.message:String(res)),'error');
      }
    } catch(err){
      notify(t('User creation failed')+': '+(err&&err.message?err.message:String(err)),'error');
    }
    return;
  }

  if(formId==='itemForm'){
    const editId=f.dataset.editId;

    // CSRF protection for state-changing inventory operation
    if(window.RatnaOS?.csrf?.validate?.(window.RatnaOS.csrf.token()) === false){
      notify(t('Session validation failed. Please refresh and try again.'), 'error');
      return;
    }

    // Permission check: inventory:create required
    if(!window.RatnaOS?.auth?.hasPermission?.('inventory:create')){
      notify(t('Insufficient permissions to create inventory items'), 'error');
      return;
    }

    try {
      const category=d.category||'gold'; const metalType=d.metalType||'Gold'; const purityRaw=String(d.purity||'22K'); const purity=num(purityRaw.replace('K','').replace('PT',''))||22;
      const grossWeight=num(d.grossWeight), stoneWeight=num(d.stoneWeight), netWeight=rnd(grossWeight-stoneWeight); const makingCharge=num(d.makingCharge), wastagePercent=num(d.wastagePercent), sellingPrice=num(d.sellingPrice);
      const stoneDetails=[]; document.querySelectorAll('#stoneDetailsRows .stone-detail-row').forEach(row=>{const idx=row.dataset.idx; const type=row.querySelector(`[name="stoneType_${idx}"]`)?.value; const qty=num(row.querySelector(`[name="stoneQty_${idx}"]`)?.value); const weight=num(row.querySelector(`[name="stoneWt_${idx}"]`)?.value); const unit=row.querySelector(`[name="stoneUnit_${idx}"]`)?.value; const rate=num(row.querySelector(`[name="stoneRate_${idx}"]`)?.value); const setting=num(row.querySelector(`[name="stoneSetting_${idx}"]`)?.value); if(type&&weight>0) stoneDetails.push({type,qty,weight,unit,rate,setting});});
      const images=[]; document.querySelectorAll('#imagePreview img').forEach(img=>images.push({data:img.src,alt:img.alt||''}));
      const sku=d.sku||generateSKU(category,metalType,purityRaw); const barcode=d.barcode||generateBarcode(sku);
      const tempItem={netWeight,purity,makingCharge,wastagePercent,stoneWeight,stoneDetails,metalType}; const costPrice=calcItem.totalCost(tempItem); const sell=sellingPrice||rnd(costPrice*1.25);
      const qrCode=generateQRData({sku,name:d.name,metalType,purity:purityRaw,grossWeight,netWeight,stoneWeight,sellingPrice:sell,currency:state.settings.currency});
      const itemData={id:editId||id(),code:(d.code||'').trim()||sku,sku,name:(d.name||'').trim(),category,metalType,purity,grossWeight,netWeight,stoneWeight,makingCharge,wastagePercent,wastageWeight:rnd(netWeight*wastagePercent/100),costPrice,sellingPrice:sell,marginPercent:rnd(sell?((sell-costPrice)/sell*100):0),status:d.status||'stock',location:d.location||'Showcase',tags:String(d.tags||'').split(',').map(s=>s.trim()).filter(Boolean),images,stoneDetails,barcode,qrCode,createdAt:editId?(state.items.find(i=>i.id===editId)?.createdAt||new Date().toISOString()):new Date().toISOString(),updatedAt:new Date().toISOString(),schemaVersion:2};
      if(!itemData.name) throw new Error(t('Item name is required'));
      if(!itemData.code) throw new Error(t('Item code is required'));
      if(!(itemData.grossWeight>0)) throw new Error(t('Gross weight must be greater than zero'));

      notify(t('Saving item...'),'info');
      // Map local NPR fields to the server's integer minor-unit columns; keep
      // locally-computed fields (code, wastageWeight, marginPercent, qrCode,
      // stoneDetails) out of the payload—they are not persisted columns.
      const apiPayload = { ...itemData };
      delete apiPayload.costPrice;
      delete apiPayload.sellingPrice;
      delete apiPayload.wastageWeight;
      delete apiPayload.marginPercent;
      delete apiPayload.qrCode;
      delete apiPayload.stoneDetails;
      apiPayload.costPriceCents = toMinorUnits(itemData.costPrice);
      apiPayload.sellingPriceCents = toMinorUnits(itemData.sellingPrice);

      let saved;
      if(editId){
        saved = await api.updateItem(editId, apiPayload);
        const serverItem = saved.item || apiPayload;
        const old=state.items.find(i=>i.id===editId);
        if(old && old.status!==apiPayload.status) recordMovement(apiPayload.id,'ADJUSTMENT','Status Change',1,0,'',`${old.status} -> ${apiPayload.status}`);
        const localItem = { ...apiPayload, id: serverItem.id || apiPayload.id, sku: serverItem.sku || apiPayload.sku, barcode: serverItem.barcode !== undefined ? serverItem.barcode : apiPayload.barcode, costPrice: serverItem.costPriceCents != null ? fromMinorUnits(Number(serverItem.costPriceCents)) : itemData.costPrice, sellingPrice: serverItem.sellingPriceCents != null ? fromMinorUnits(Number(serverItem.sellingPriceCents)) : itemData.sellingPrice, createdAt: serverItem.createdAt || apiPayload.createdAt, updatedAt: serverItem.updatedAt || new Date().toISOString() };
        state.items=state.items.map(i=>i.id===editId?localItem:i);
        notify(t('Item updated successfully'),'success');
      } else {
        if(state.items.some(i=>i.code.toLowerCase()===itemData.code.toLowerCase())) throw new Error(t('Item code exists'));
        saved = await api.createItem(apiPayload);
        const serverItem = saved.item || apiPayload;
        const localItem = { ...apiPayload, id: serverItem.id || apiPayload.id, sku: serverItem.sku || apiPayload.sku, barcode: serverItem.barcode !== undefined ? serverItem.barcode : apiPayload.barcode, costPrice: serverItem.costPriceCents != null ? fromMinorUnits(Number(serverItem.costPriceCents)) : itemData.costPrice, sellingPrice: serverItem.sellingPriceCents != null ? fromMinorUnits(Number(serverItem.sellingPriceCents)) : itemData.sellingPrice, createdAt: serverItem.createdAt || apiPayload.createdAt, updatedAt: serverItem.updatedAt || new Date().toISOString() };
        state.items.unshift(localItem);
        recordMovement(localItem.id,'IN','Initial Stock',1,localItem.netWeight,'','Initial inventory entry');
        notify(t('Item added successfully'),'success');
      }
      resetItemForm();
      render();
    } catch (err) {
      console.error('[itemForm] Error:', err);
      notify(err.message || t('Inventory save failed'), 'error');
    }
    return;
  }

if(formId==='exchange'){
    const weight=num(d.weight), purity=num(d.purity), rate=num(d.rate), deduction=num(d.deduction);
    if(!(weight>0)||rate<=0||deduction<0) return notify(t('Check assessment values'),'error');

    // CSRF protection for state-changing exchange operation
    if(window.RatnaOS?.csrf?.validate?.(window.RatnaOS.csrf.token()) === false){
      notify(t('Session validation failed. Please refresh and try again.'), 'error');
      return;
    }
    // Permission check: exchange:create required
    if(!window.RatnaOS?.auth?.hasPermission?.('exchange:create')){
      notify(t('Insufficient permissions to create exchange records'), 'error');
      return;
    }

    notify(t('Recording old gold...'),'info');
    try {
      const value = rnd(weight*purity/24*rate-deduction);
      const payload = { customer: d.customer || '', weight, purity, rate, deduction, value, notes: d.notes || '', date: new Date().toISOString() };
      const saved = await api.createExchange(payload);
      const server = saved.exchange || saved;
      const exchange = { id: server.id || id(), customer: server.customer || payload.customer, weight: num(server.weight||payload.weight), purity: server.purity || payload.purity, rate: num(server.rate||payload.rate), deduction: num(server.deduction||payload.deduction), value: num(server.value||payload.value), notes: server.notes || payload.notes, date: server.date || payload.date, createdAt: server.createdAt || new Date().toISOString(), updatedAt: server.updatedAt || new Date().toISOString(), schemaVersion: 1 };
      state.exchanges = state.exchanges || []; state.exchanges.unshift(exchange);
      clearFormDraft('exchange');
      notify(t('Old gold receipt recorded'),'success');
      render();
    } catch (err) {
      console.error('[exchangeForm] Error:', err);
      notify(err.message || t('Exchange save failed'), 'error');
    }
    return;
  }

  if(formId==='metalTxnForm'){
    const weight=num(d.metalWeight);
    if(!(weight>0)) return notify(t('Weight required'),'error');
    const metal=d.metalType||'Gold';
    const purity=d.metalPurity;
    const unit=d.metalUnit||'gram';
    const weightInGrams=toGram(weight,unit);
    const rate=num(d.metalRate);
    const value=num(d.metalValue)||rnd(weightInGrams*rate);
    const payload={type:d.metalTxnType,metal,purity,unit,weight:weightInGrams,rate,value,adjustment:0,reference:d.metalReference||generateMetalTxnNumber(d.metalTxnType),notes:d.metalNotes,karigar:d.metalKarigar,jobCode:'',customer:'',date:d.metalDate,posted:true};
    try {
      await recordMetalTxn(payload);
      clearFormDraft('metalTxnForm');
      notify(t('Metal transaction recorded'),'success');
    } catch (err) {
      notify(err.message || t('Metal transaction failed'),'error');
      return;
    }
    return;
  }

  if(formId==='rateSyncForm'){
    const cfg=rateSyncSettings();
    state.settings.rateSync={...cfg,enabled:d.rateSyncEnabled==='yes',url:(d.rateSyncUrl||'').trim(),goldPath:(d.rateSyncGoldPath||'gold').trim(),silverPath:(d.rateSyncSilverPath||'silver').trim(),unit:d.rateSyncUnit||'tola'};
    save('Rate sync settings saved',state.settings.rateSync.url||'disabled'); notify(t('Rate sync settings saved'),'success');
    return;
  }
  if(formId==='settings'){
    const nextLang=d.language||state.settings.language||'en';
    const nextCountry=d.country||state.settings.country||'NP';
    const prevSettings={...state.settings};
    if(nextCountry!==state.settings.country) state.settings=applyCountryPreset({...state.settings,country:nextCountry},nextCountry);
    const nextSettings={...state.settings,shop:(d.shop||'').trim(),language:nextLang,country:nextCountry,currency:(d.currency||'NPR').trim().toUpperCase(),taxRate:num(d.taxRate),taxLabel:(d.taxLabel||'VAT').trim(),weightUnit:d.weightUnit||state.settings.weightUnit||'gram',taxInclusive:d.taxInclusive!=='no',invoicePrefix:(d.invoicePrefix||'INV').trim(),dial:(d.dial||'').trim(),vatNumber:(d.vatNumber||'').trim(),calendar:d.calendar||state.settings.calendar||'ad',helpEmail:(d.helpEmail||'').trim(),helpPhone:(d.helpPhone||'').trim()};
    if(window.RatnaOS?.csrf?.validate?.(window.RatnaOS.csrf.token()) === false){
      state.settings=prevSettings; notify(t('Session validation failed. Please refresh and try again.'), 'error'); return;
    }
    notify(t('Saving settings...'),'info');
    try {
      const saved = await api.updateSettings({shop:nextSettings.shop,language:nextSettings.language,country:nextSettings.country,currency:nextSettings.currency,taxRate:nextSettings.taxRate,taxLabel:nextSettings.taxLabel,weightUnit:nextSettings.weightUnit,taxInclusive:nextSettings.taxInclusive,invoicePrefix:nextSettings.invoicePrefix,dial:nextSettings.dial,vatNumber:nextSettings.vatNumber,calendar:nextSettings.calendar});
      state.settings=nextSettings;
      setLanguage(nextLang); setCountry(nextCountry);
      notify(t('Settings saved successfully'),'success');
    } catch (err) {
      state.settings=prevSettings;
      console.error('[settings] Error:', err);
      notify(err.message || t('Settings save failed'), 'error');
    }
    return;}

  if(formId==='matMetal'){
    if(window.RatnaOS?.csrf?.validate?.(window.RatnaOS.csrf.token()) === false){
      notify(t('Session validation failed. Please refresh and try again.'), 'error');
      return;
    }
    if(!window.RatnaOS?.auth?.hasPermission?.('material:create')){
      notify(t('Insufficient permissions to create material records'), 'error');
      return;
    }
    try {
      notify(t('Saving metal rate...'),'info');
      const payload = { type: 'metal', purity: d.purity, rate: num(d.rate), stock: num(d.stock) };
      const saved = await api.createMaterial(payload);
      const server = saved.material || saved;
      const rec = { purity: server.purity || payload.purity, rate: num(server.rate||payload.rate), stock: num(server.stock||payload.stock) };
      if(!state.materials) state.materials = { metals: [], gemstones: [], consumables: [] };
      const existing=state.materials.metals.findIndex(m=>m.purity===rec.purity);
      if(existing>=0) state.materials.metals[existing]=rec; else state.materials.metals.unshift(rec);
      render(); notify(t('Metal rate saved'),'success');
    } catch (err) {
      console.error('[matMetal] Error:', err);
      notify(err.message || t('Metal rate save failed'), 'error');
    }
    return;
  }
  if(formId==='matStone'){
    if(window.RatnaOS?.csrf?.validate?.(window.RatnaOS.csrf.token()) === false){
      notify(t('Session validation failed. Please refresh and try again.'), 'error');
      return;
    }
    if(!window.RatnaOS?.auth?.hasPermission?.('material:create')){
      notify(t('Insufficient permissions to create material records'), 'error');
      return;
    }
    try {
      notify(t('Saving stone rate...'),'info');
      const payload = { type: 'gemstone', name: d.type, rate: num(d.rate), stock: num(d.stock), cert: d.cert };
      const saved = await api.createMaterial(payload);
      const server = saved.material || saved;
      const rec = { type: server.name || payload.name, rate: num(server.rate||payload.rate), stock: num(server.stock||payload.stock), cert: server.cert || payload.cert };
      if(!state.materials) state.materials = { metals: [], gemstones: [], consumables: [] };
      const existing=state.materials.gemstones.findIndex(m=>m.type===rec.type);
      if(existing>=0) state.materials.gemstones[existing]=rec; else state.materials.gemstones.unshift(rec);
      render(); notify(t('Stone rate saved'),'success');
    } catch (err) {
      console.error('[matStone] Error:', err);
      notify(err.message || t('Stone rate save failed'), 'error');
    }
    return;
  }
  if(formId==='matCons'){
    if(window.RatnaOS?.csrf?.validate?.(window.RatnaOS.csrf.token()) === false){
      notify(t('Session validation failed. Please refresh and try again.'), 'error');
      return;
    }
    if(!window.RatnaOS?.auth?.hasPermission?.('material:create')){
      notify(t('Insufficient permissions to create material records'), 'error');
      return;
    }
    try {
      notify(t('Saving consumable...'),'info');
      const payload = { type: 'consumable', name: d.name, unit: d.unit, rate: num(d.rate), stock: num(d.stock) };
      const saved = await api.createMaterial(payload);
      const server = saved.material || saved;
      const rec = { name: server.name || payload.name, unit: server.unit || payload.unit, rate: num(server.rate||payload.rate), stock: num(server.stock||payload.stock) };
      if(!state.materials) state.materials = { metals: [], gemstones: [], consumables: [] };
      const existing=state.materials.consumables.findIndex(m=>m.name===rec.name);
      if(existing>=0) state.materials.consumables[existing]=rec; else state.materials.consumables.unshift(rec);
      render(); notify(t('Consumable saved'),'success');
    } catch (err) {
      console.error('[matCons] Error:', err);
      notify(err.message || t('Consumable save failed'), 'error');
    }
    return;
  }

  if(formId==='bom'){
    const stones=[]; document.querySelectorAll('#bomStones .stone-row').forEach(row=>{const idx=row.dataset.idx; const type=row.querySelector(`[name="stoneType_${idx}"]`)?.value; const qty=num(row.querySelector(`[name="stoneQty_${idx}"]`)?.value); const wt=num(row.querySelector(`[name="stoneWt_${idx}"]`)?.value); const unit=row.querySelector(`[name="stoneUnit_${idx}"]`)?.value; const rate=num(row.querySelector(`[name="stoneRate_${idx}"]`)?.value); const setting=num(row.querySelector(`[name="stoneSetting_${idx}"]`)?.value); if(type&&wt>0) stones.push({type,qty,weight:wt,unit,rate,setting});});
    let mtype=d.bomMakingType||'Per Gram'; const making={type:mtype.replace(/\s+/g,''),rate:num(d.bomMakingRate)}; if(making.type==='PerGram') making.type='perGram'; else if(making.type==='PerTola') making.type='perTola'; else if(making.type==='FlatRate') making.type='flat'; else if(making.type==='%ofMetalValue') making.type='pctMetal'; else if(making.type==='TieredbyProcess'){making.type='tiered'; making.tiers={}; ['Casting','Stone Setting','Engraving/Meenakari','Polishing','Rhodium Plating'].forEach(p=>{const v=num(d['bomTier_'+p]); if(v>0) making.tiers[p]=v;});}
    const bom={id:id(),code:d.bomCode,name:d.bomName,metal:{type:d.bomMetal,purity:d.bomPurity,grossWeight:num(d.bomGross),grossUnit:d.bomGrossUnit,stoneWeight:num(d.bomStoneW),stoneUnit:d.bomStoneUnit},wastagePct:num(d.bomWastage),making,stones,hallmark:num(d.bomHallmark),overhead:num(d.bomOverhead)};
    const ex=state.boms.findIndex(b=>b.code===d.bomCode); if(ex>=0) state.boms[ex]=bom; else state.boms.unshift(bom); save('BOM saved',d.bomCode); render(); notify(t('BOM saved successfully'),'success'); return;
  }
  if(formId==='pricing'){const bomId=f.dataset.bom; const b=state.boms.find(x=>x.id===bomId); if(b){const gross=toGram(b.metal?.grossWeight,b.metal?.grossUnit||'gram'); const stoneW=toGram(b.metal?.stoneWeight,b.metal?.stoneUnit||'gram'); const net=rnd(Math.max(0,gross-stoneW)); const rate=(String(b.metal?.purity||'').includes('Silver'))?num(state.rates.silver):num(state.rates.gold); const metalCost=rnd(net*rate); const wastage=rnd(net*num(b.wastagePct)/100*rate); const making=b.making?.type==='perGram'?rnd(net*num(b.making.rate)):b.making?.type==='flat'?num(b.making.rate):0; const stones=(b.stones||[]).reduce((s,st)=>s+rnd(toGram(st.weight,st.unit||'carat')*num(st.rate)+num(st.setting)),0); const total=rnd(metalCost+wastage+making+stones+num(b.hallmark)+num(b.overhead)); const markup=num(d.markup); const selling=rnd(total*(1+markup/100)); const margin=rnd(selling?((selling-total)/selling*100):0); const out=document.getElementById('priceResult'); if(out) out.innerHTML=`<b>Suggested Selling: ${money(selling)}</b><br>Cost: ${money(total)} · Markup ${markup}% · Margin ${margin}%`; } return;}

  // Karigar & Jobs
  if(formId==='karigarForm'){
    const editId=f.dataset.editId; const specialties=String(d.specialties||'').split(',').map(s=>s.trim()).filter(Boolean);
    if(!(d.name||'').trim()) return notify(t('Karigar name required'),'error');

    // CSRF protection for state-changing karigar operation
    if(window.RatnaOS?.csrf?.validate?.(window.RatnaOS.csrf.token()) === false){
      notify(t('Session validation failed. Please refresh and try again.'), 'error');
      return;
    }
    // Permission check
    const perm = editId ? 'karigar:update' : 'karigar:create';
    if(window.RatnaOS?.auth?.hasPermission?.(perm) === false){
      notify(t('Insufficient permissions to '+(editId?'update':'create')+' karigar records'), 'error');
      return;
    }

    const karigar = {name:(d.name||'').trim(),phone:d.phone||'',email:d.email||'',address:d.address||'',status:d.status||'active',ratePerGram:num(d.ratePerGram),ratePerTola:num(d.ratePerTola),specialties};
    try {
      if(editId){
        const k=getKarigar(editId); if(!k) return notify(t('Karigar not found'),'error');
        notify(t('Updating karigar...'),'info');
        const saved = await api.updateKarigar(editId, karigar);
        const serverKarigar = saved.karigar || saved;
        Object.assign(k,{name:serverKarigar.name,phone:serverKarigar.phone,email:serverKarigar.email,address:serverKarigar.address,status:serverKarigar.status,ratePerGram:num(serverKarigar.ratePerGram||0),ratePerTola:num(serverKarigar.ratePerTola||0),specialties:Array.isArray(serverKarigar.specialties)?serverKarigar.specialties:[],updatedAt:serverKarigar.updatedAt||new Date().toISOString()});
        updateKarigarStats(k.id);
        state.karigarEditId=''; state.karigarView='list';
        notify(t('Karigar updated successfully'),'success');
      } else {
        notify(t('Adding karigar...'),'info');
        await api.createKarigar(karigar);
        await loadCollection('karigars', ()=>api.getKarigars(), (v)=>{state.karigars=v;});
        state.karigarEditId=''; state.karigarView='list';
        notify(t('Karigar added successfully'),'success');
      }
      clearFormDraft('karigarForm');
      render();
    } catch (err) {
      console.error('[karigarForm] Error:', err);
      notify(err.message || t('Karigar save failed'), 'error');
    }
    return;
  }
  if(formId==='supplierForm'){
    const editId=f.dataset.editId;
    if(!(d.name||'').trim()) return notify(t('Supplier name required'),'error');
    if(editId){const s=getSupplier(editId); if(!s) return; Object.assign(s,{name:d.name||'',contactPerson:d.contactPerson||'',phone:d.phone||'',address:d.address||'',paymentTerms:d.paymentTerms||'',updatedAt:new Date().toISOString()}); save('Supplier updated',s.name); notify(t('Supplier updated successfully'),'success');}
    else {const s={id:id(),name:d.name||'',contactPerson:d.contactPerson||'',phone:d.phone||'',address:d.address||'',paymentTerms:d.paymentTerms||'',totalPurchases:0,totalAmount:0,balance:0,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),schemaVersion:1}; state.suppliers.unshift(s); save('Supplier added',s.name); notify(t('Supplier added successfully'),'success');}
    state.supplierEditId=''; state.supplierView='list'; return;
  }
  if(formId==='incomeForm'){
    const d=data(f);
    if(!(d.amount||0)>0) return notify(t('Amount must be greater than zero'),'error');
    const e={id:id(),reference:d.reference||'INC-'+Date.now().toString(36),date:d.date||new Date().toISOString().slice(0,10),category:d.category||'Sales',amount:num(d.amount),paymentMethod:d.paymentMethod||'Cash',notes:d.notes||'',type:'income',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),schemaVersion:1};
    state.accounting=state.accounting||{income:[],expenses:[]};
    state.accounting.income.unshift(e);
    save('Income added',e.reference||e.id);
    notify(t('Income added successfully'),'success');
    state.accountingView='list'; render(); return;
  }
  if(formId==='expenseForm'){
    const editId=f.dataset.editId;
    if(!(d.amount||0)>0) return notify(t('Amount must be greater than zero'),'error');
    if(window.RatnaOS?.csrf?.validate?.(window.RatnaOS.csrf.token()) === false){
      notify(t('Session validation failed. Please refresh and try again.'), 'error');
      return;
    }
    const payload={reference:d.reference||'',date:d.date||'',category:d.category||'General',amountCents:toMinorUnits(num(d.amount)),paymentMethod:d.paymentMethod||'Cash',status:d.status||'paid',notes:d.notes||''};
    try {
      if(editId){
        const e=getExpense(editId); if(!e) return notify(t('Expense not found'),'error');
        notify(t('Updating expense...'),'info');
        const saved = await api.updateExpense(editId, payload);
        const server = saved.expense || saved;
        Object.assign(e,{reference:server.reference||payload.reference,date:server.date||payload.date,category:server.category||payload.category,amount:server.amountCents != null ? fromMinorUnits(Number(server.amountCents)) : num(d.amount),paymentMethod:server.paymentMethod||payload.paymentMethod,status:server.status||payload.status,notes:server.notes||payload.notes,updatedAt:server.updatedAt||new Date().toISOString()});
        notify(t('Expense updated successfully'),'success');
      } else {
        notify(t('Adding expense...'),'info');
        const saved = await api.createExpense(payload);
        const server = saved.expense || saved;
        const newe={id:server.id || id(),reference:server.reference||payload.reference,date:server.date||payload.date,category:server.category||payload.category,amount:server.amountCents != null ? fromMinorUnits(Number(server.amountCents)) : num(d.amount),paymentMethod:server.paymentMethod||payload.paymentMethod,status:server.status||payload.status,notes:server.notes||payload.notes,createdAt:server.createdAt||new Date().toISOString(),updatedAt:server.updatedAt||new Date().toISOString(),schemaVersion:1};
        state.expenses=state.expenses||[]; state.expenses.unshift(newe);
        notify(t('Expense added successfully'),'success');
      }
      state.expenseEditId=''; state.expenseView='list'; render();
    } catch (err) {
      console.error('[expenseForm] Error:', err);
      notify(err.message || t('Expense save failed'), 'error');
    }
    return;
  }
  if(formId==='jobForm'){
    const item=state.items.find(i=>i.id===d.itemId);
    // CSRF protection for state-changing job operation
    if(window.RatnaOS?.csrf?.validate?.(window.RatnaOS.csrf.token()) === false){
      notify(t('Session validation failed. Please refresh and try again.'), 'error');
      return;
    }
    // Permission check: job:create required
    if(!window.RatnaOS?.auth?.hasPermission?.('job:create')){
      notify(t('Insufficient permissions to create job records'), 'error');
      return;
    }
    try {
      const job=await createJob({assignedKarigarId:d.assignedKarigarId,name:item?.name||'Job',description:d.notes||item?.name||'',deadline:d.targetDate||'',notes:d.notes||''});
      job.itemId=d.itemId||''; job.targetDate=d.targetDate||'';
      clearFormDraft('jobForm');
      state.productionView='list'; tab='production'; render(); notify(t('Job created successfully'),'success');
    } catch (err) {
      console.error('[jobForm] Error:', err);
      notify(err.message || t('Job creation failed'), 'error');
    }
    return;
  }
  if(formId==='jobCreateForm'){
    if(!(d.description||'').trim()) return notify(t('Work description required'),'error');
    // CSRF protection for state-changing job operation
    if(window.RatnaOS?.csrf?.validate?.(window.RatnaOS.csrf.token()) === false){
      notify(t('Session validation failed. Please refresh and try again.'), 'error');
      return;
    }
    // Permission check: job:create required
    if(!window.RatnaOS?.auth?.hasPermission?.('job:create')){
      notify(t('Insufficient permissions to create job records'), 'error');
      return;
    }
    try {
      const job=await createJob({code:d.code,description:d.description,assignedKarigarId:d.assignedKarigarId,priority:d.priority,deadline:d.deadline,metalType:d.metalType,purity:d.purity,wastageAllowed:d.wastageAllowed,labourMethod:d.labourMethod,labourRate:d.labourRate,notes:d.notes});
      clearFormDraft('jobCreateForm');
      state.karigarSelectedJobId=job.id; tab='karigar'; render(); notify(t('Job created successfully'),'success');
    } catch (err) {
      console.error('[jobCreateForm] Error:', err);
      notify(err.message || t('Job creation failed'), 'error');
    }
    return;
  }
  if(formId==='jobUpdateForm'){
    const job=getJob(f.dataset.jobId); if(!job) return; ensureJobShape(job);
    if(window.RatnaOS?.csrf?.validate?.(window.RatnaOS.csrf.token()) === false){
      notify(t('Session validation failed. Please refresh and try again.'), 'error');
      return;
    }
    if(!window.RatnaOS?.auth?.hasPermission?.('job:update')){
      notify(t('Insufficient permissions to update job records'), 'error');
      return;
    }
    try {
      notify(t('Updating job...'),'info');
      const payload = {
        assignedKarigarId: d.assignedKarigarId||null, status: d.status||job.status, deadline: d.deadline||'',
        due: d.deadline||'', priority: d.priority||job.priority, metalType: d.metalType||job.metalType,
        purity: d.purity||job.purity, wastageAllowed: num(d.wastageAllowed),
        labourMethod: d.labourMethod||'perGram', labourRate: num(d.labourRate),
        notes: d.notes||job.notes
      };
      const saved = await api.updateJob(job.id, payload);
      const server = saved.job || saved;
      const prevStatus=job.status;
      job.assignedKarigarId = server.assignedKarigarId || payload.assignedKarigarId;
      syncJobKarigar(job);
      job.status = server.status || payload.status;
      if(job.status==='In Progress'&&!job.startedAt) job.startedAt=new Date().toISOString();
      if(job.status==='Completed') job.completedAt=new Date().toISOString();
      job.deadline = server.deadline || payload.deadline; job.due = job.deadline;
      job.priority = server.priority || payload.priority; job.metalType = server.metalType || payload.metalType;
      job.purity = server.purity || payload.purity; job.wastageAllowed = num(server.wastageAllowed||payload.wastageAllowed);
      job.labourCharges = { ...(job.labourCharges||{}), method: server.labourMethod || payload.labourMethod, rate: num(server.labourRate||payload.labourRate) };
      recalcJobFinancials(job); if(job.assignedKarigarId) updateKarigarStats(job.assignedKarigarId);
      job.updatedAt = server.updatedAt || new Date().toISOString();
      clearFormDraft('jobUpdateForm');
      notify(t('Job updated successfully'),'success');
    } catch (err) {
      console.error('[jobUpdateForm] Error:', err);
      notify(err.message || t('Job update failed'), 'error');
    }
    return;
  }
  if(formId==='jobIssueForm'){
    const job=getJob(f.dataset.jobId); if(!job) return; if(!(num(d.weight)>0)) return notify(t('Weight required'),'error');
    if(window.RatnaOS?.csrf?.validate?.(window.RatnaOS.csrf.token()) === false){
      notify(t('Session validation failed. Please refresh and try again.'), 'error');
      return;
    }
    if(!window.RatnaOS?.auth?.hasPermission?.('job:update')){
      notify(t('Insufficient permissions to record metal issues'), 'error');
      return;
    }
    try {
      notify(t('Recording metal issue...'),'info');
      const karigar=job.assignedKarigarName||job.karigar||'';
      const metal=d.metal||job.metalType||'Gold'; const purity=d.purity||job.purity||'22K';
      const voucher=d.voucher||generateMetalTxnNumber('ISSUE');
      const payload={date:d.date||new Date().toISOString().slice(0,10),voucher,metal,purity,weight:num(d.weight),notes:d.notes||'',karigar};
      const saved = await api.addJobMetalIssue(job.id, payload);
      const server = saved.issue || saved;
      const issue={id:server.id||id(),voucher:server.voucher||payload.voucher,date:server.date||payload.date,metal:server.metal||payload.metal,purity:server.purity||payload.purity,weight:num(server.weight||payload.weight),notes:server.notes||payload.notes,karigar};
      job.metalIssues=job.metalIssues||[]; job.metalIssues.push(issue);
      job.updatedAt=new Date().toISOString(); recalcJobFinancials(job);
      if(job.assignedKarigarId) updateKarigarStats(job.assignedKarigarId);
      clearFormDraft('jobIssueForm'); render(); notify(t('Metal issue recorded'),'success');
    } catch (err) {
      console.error('[jobIssueForm] Error:', err);
      notify(err.message || t('Metal issue failed'), 'error');
    }
    return;
  }
  if(formId==='jobReturnForm'){
    const job=getJob(f.dataset.jobId); if(!job) return; if(!(num(d.weight)>0)) return notify(t('Weight required'),'error');
    if(window.RatnaOS?.csrf?.validate?.(window.RatnaOS.csrf.token()) === false){
      notify(t('Session validation failed. Please refresh and try again.'), 'error');
      return;
    }
    if(!window.RatnaOS?.auth?.hasPermission?.('job:update')){
      notify(t('Insufficient permissions to record material returns'), 'error');
      return;
    }
    try {
      notify(t('Recording material return...'),'info');
      const karigar=job.assignedKarigarName||job.karigar||'';
      const metal=d.metal||job.metalType||'Gold'; const purity=d.purity||job.purity||'22K';
      const type=d.type||'RETURN'; const voucher=d.voucher||generateMetalTxnNumber(type==='WASTAGE'?'WASTAGE':'RETURN');
      const payload={date:d.date||new Date().toISOString().slice(0,10),voucher,type,metal,purity,weight:num(d.weight),notes:d.notes||'',karigar};
      const saved = await api.addJobMaterialReturn(job.id, payload);
      const server = saved.ret || saved;
      const ret={id:server.id||id(),voucher:server.voucher||payload.voucher,date:server.date||payload.date,type:server.type||payload.type,metal:server.metal||payload.metal,purity:server.purity||payload.purity,weight:num(server.weight||payload.weight),notes:server.notes||payload.notes,karigar};
      job.materialReturns=job.materialReturns||[]; job.materialReturns.push(ret);
      job.updatedAt=new Date().toISOString(); recalcJobFinancials(job);
      if(job.assignedKarigarId) updateKarigarStats(job.assignedKarigarId);
      clearFormDraft('jobReturnForm'); render(); notify(t('Material return recorded'),'success');
    } catch (err) {
      console.error('[jobReturnForm] Error:', err);
      notify(err.message || t('Material return failed'), 'error');
    }
    return;
  }
  if(formId==='jobQCForm'){
    const job=getJob(f.dataset.jobId); if(!job) return;
    clearFormDraft('jobQCForm');
    addJobQC(job,{date:d.date,result:d.result,stage:d.stage,checker:d.checker,notes:d.notes}); render(); notify(t('Quality check saved'),'success'); return;
  }

  // Report filter forms
  if(formId==='salesFilter'){state.reportStartDate=d.reportStartDate||''; state.reportEndDate=d.reportEndDate||''; state.reportFilterCustomer=d.reportFilterCustomer||'all'; state.reportFilterCategory=d.reportFilterCategory||'all'; render(); return;}
  if(formId==='purchaseFilter'){state.reportStartDate=d.reportStartDate||''; state.reportEndDate=d.reportEndDate||''; state.reportFilterSupplier=d.reportFilterSupplier||'all'; render(); return;}
  if(formId==='stockFilter'){state.reportFilterCategory=d.reportFilterCategory||'all'; state.reportFilterMetal=d.reportFilterMetal||'all'; render(); return;}
  if(formId==='metalBalanceFilter'){state.reportStartDate=d.reportStartDate||''; state.reportEndDate=d.reportEndDate||''; state.reportFilterCategory=d.reportFilterCategory||'all'; render(); return;}
  if(formId==='karigarFilter'){state.reportStartDate=d.reportStartDate||''; state.reportEndDate=d.reportEndDate||''; state.reportFilterKarigar=d.reportFilterKarigar||'all'; render(); return;}
  if(formId==='customerFilter'){state.reportStartDate=d.reportStartDate||''; state.reportEndDate=d.reportEndDate||''; state.reportFilterCustomer=d.reportFilterCustomer||'all'; render(); return;}
  if(formId==='supplierFilter'){state.reportStartDate=d.reportStartDate||''; state.reportEndDate=d.reportEndDate||''; state.reportFilterSupplier=d.reportFilterSupplier||'all'; render(); return;}
  if(formId==='expenseFilter'){state.reportStartDate=d.reportStartDate||''; state.reportEndDate=d.reportEndDate||''; state.reportFilterCategory=d.reportFilterCategory||'all'; render(); return;}
  if(formId==='pnlFilter'){state.reportStartDate=d.reportStartDate||''; state.reportEndDate=d.reportEndDate||''; render(); return;}
  if(formId==='cashFilter'){state.reportStartDate=d.reportStartDate||''; state.reportEndDate=d.reportEndDate||''; render(); return;}
});

// Boot overrides: ?lang=ne&country=NP
try{
  const qp=new URLSearchParams(location.search);
  if(qp.get('country')){ const c=qp.get('country').toUpperCase(); state.settings=applyCountryPreset({...state.settings,country:c},c); }
  if(qp.get('lang')) state.settings.language=qp.get('lang');
}catch(err){console.error('Boot URL param error:',err);}
setLanguage(state.settings.language||'en');
setNumeralStyle(state.settings.numeralStyle||'devanagari');
setCountry(state.settings.country||'NP');

let booted=false;
async function bootApp(){
  if(booted) return; booted=true;
  // Wait for page modules to finish loading so the first paint never shows the
  // "Page not available" fallback during a refresh.
  try { await preloadPageModules; } catch(_) {}
  // Production: if a backend session cookie exists but local auth has no user,
  // try to restore identity/permissions from the backend before first paint.
  // Only attempt when a prior backend login left a marker, so local-only users
  // never trigger a noisy 400 from /auth/token/refresh.
  try {
    const hadBackendSession = (() => { try { return localStorage.getItem('ratnaos-backend-session') === '1'; } catch (_) { return false; } })();
    if (hadBackendSession && !window.RatnaOS?.auth?.isAuthenticated?.() && api.online) {
      const refreshed = await api._refreshToken();
      if (refreshed) {
        const me = await api.me();
        if (me && me.success && me.user) {
          window.RatnaOS.auth.applyBackendSession(me.user, api._token);
          if (me.user.shop_id) api.setShopId(me.user.shop_id);
        }
      } else {
        try { localStorage.removeItem('ratnaos-backend-session'); } catch (_) {}
      }
    }
  } catch (_) {}
  render();;
  maybeAutoSyncRates();
  recoverSync();
  // Auto-sync gold rates every 30 minutes if enabled
  setInterval(() => {
    try {
      const cfg = rateSyncSettings();
      if (cfg.enabled && cfg.url) {
        // Reset lastAttempt to allow re-sync
        state.settings.rateSync = { ...cfg, lastAttempt: null };
        syncDailyRates({ auto: true });
      }
    } catch (e) { /* ignore */ }
  }, 30 * 60 * 1000);
  // Only register the service worker in production. In dev it caches the dev
  // shell and fights Vite HMR, causing unsolicited page refreshes.
  if('serviceWorker' in navigator && import.meta.env && import.meta.env.PROD){
    window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));
  } else if('serviceWorker' in navigator){
    // Dev: remove any stale service worker + caches left from production runs
    // so the browser always loads fresh source instead of a cached old bundle.
    try{
      navigator.serviceWorker.getRegistrations().then(rs=>rs.forEach(r=>r.unregister())).catch(()=>{});
      if(window.caches) caches.keys().then(ks=>ks.forEach(k=>caches.delete(k))).catch(()=>{});
    }catch(_){}
  }
}
// reliability.js initializes auth on DOMContentLoaded; wait for it so a valid
// session is not lost to a race with the first render.
if(window.RatnaOS&&window.RatnaOS.auth) bootApp();
else{
  document.addEventListener('DOMContentLoaded',bootApp,{once:true});
  setTimeout(bootApp,60);
}
