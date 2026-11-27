/*
 * RatnaOS Trusted Financial Calculator — Backend
 * ------------------------------------------------
 * Authoritative decimal-safe calculation layer for all financial transactions.
 * All currency arithmetic uses integer minor units (paisa).
 * All weight arithmetic uses integer milli-grams.
 * All functions throw on invalid input; callers catch and return 400.
 */

export const CURRENCY_MINOR = 100;      // paisa per NPR
export const WEIGHT_MILLI = 1000;       // milli-grams per gram
export const PURITY_MAX = 24;           // karat max
export const TAX_RATE_MAX = 100;        // percent max

// ---------------------------------------------------------------------------
// Reliable integer arithmetic helpers
// ---------------------------------------------------------------------------

/** Convert a decimal currency amount to integer minor units (round half-up). */
export function toMinorUnits(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n)) throw new Error('Amount must be a finite number');
  if (n < 0) throw new Error('Amount cannot be negative');
  return Math.round(n * CURRENCY_MINOR);
}

/** Convert integer minor units back to a display currency amount. */
export function fromMinorUnits(minor) {
  const m = Number(minor);
  if (!Number.isInteger(m)) throw new Error('Minor units must be an integer');
  return m / CURRENCY_MINOR;
}

/** Convert a decimal weight (grams) to integer milli-grams (round half-up). */
export function toMilliGrams(weight) {
  const n = Number(weight);
  if (!Number.isFinite(n)) throw new Error('Weight must be a finite number');
  if (n < 0) throw new Error('Weight cannot be negative');
  return Math.round(n * WEIGHT_MILLI);
}

/** Convert integer milli-grams back to grams. */
export function fromMilliGrams(milli) {
  const m = Number(milli);
  if (!Number.isInteger(m)) throw new Error('Milli-grams must be an integer');
  return m / WEIGHT_MILLI;
}

/** Round half-up to 3 decimal places (milli-gram precision). */
export function roundWeight3(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error('Weight value must be finite');
  if (n < 0) throw new Error('Weight cannot be negative');
  return Math.round(n * WEIGHT_MILLI) / WEIGHT_MILLI;
}

/** Round half-up to 2 decimal places (currency display). */
export function roundCurrency2(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error('Currency value must be finite');
  return Math.round(n * CURRENCY_MINOR) / CURRENCY_MINOR;
}

/** Round half-up to 4 decimal places (percentage). */
export function roundPercent4(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) throw new Error('Percentage value must be finite');
  return Math.round(n * 10000) / 10000;
}

// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

export function validatePurity(purity) {
  const p = Number(purity);
  if (!Number.isFinite(p)) throw new Error('Purity must be a finite number');
  if (p < 0 || p > PURITY_MAX) throw new Error(`Purity must be between 0 and ${PURITY_MAX}`);
  return p;
}

export function validateTaxRate(rate) {
  const r = Number(rate);
  if (!Number.isFinite(r)) throw new Error('Tax rate must be a finite number');
  if (r < 0 || r > TAX_RATE_MAX) throw new Error(`Tax rate must be between 0 and ${TAX_RATE_MAX}`);
  return r;
}

export function validateMetalRate(rate) {
  const r = Number(rate);
  if (!Number.isFinite(r)) throw new Error('Metal rate must be a finite number');
  if (r <= 0) throw new Error('Metal rate must be positive');
  if (r > 10000000) throw new Error('Metal rate out of valid range');
  return r;
}

export function validateWeight(weight) {
  const w = Number(weight);
  if (!Number.isFinite(w)) throw new Error('Weight must be a finite number');
  if (w < 0) throw new Error('Weight cannot be negative');
  return w;
}

export function validateMakingCharge(charge) {
  const c = Number(charge);
  if (!Number.isFinite(c)) throw new Error('Making charge must be a finite number');
  if (c < 0) throw new Error('Making charge cannot be negative');
  return c;
}

export function validateWastagePercent(pct) {
  const p = Number(pct);
  if (!Number.isFinite(p)) throw new Error('Wastage percent must be a finite number');
  if (p < 0 || p > 100) throw new Error('Wastage percent must be between 0 and 100');
  return p;
}

export function validatePositiveInteger(value, label) {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) throw new Error(`${label} must be a positive integer`);
  return n;
}

export function validateNonNegativeInteger(value, label) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${label} must be a non-negative integer`);
  return n;
}

/** Parse a purity string like '22K' into a numeric karat value (0-24). */
export function parsePurityKarats(purity) {
  if (purity == null) throw new Error('Purity is required');
  const n = typeof purity === 'number' ? purity : Number(String(purity).replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(n)) throw new Error('Purity must be a finite number');
  if (n < 0 || n > PURITY_MAX) throw new Error(`Purity must be between 0 and ${PURITY_MAX}`);
  return n;
}

// ---------------------------------------------------------------------------
// Trusted calculation functions
// ---------------------------------------------------------------------------

/**
 * Calculate fine metal weight from net weight and purity.
 * fineWeight = netWeight * purity / 24
 * Returns grams (rounded to 3 dp).
 */
export function calcFineWeight(netWeightGrams, purityKarat) {
  const net = validateWeight(netWeightGrams);
  const purity = parsePurityKarats(purityKarat);
  const fineMilli = Math.round((toMilliGrams(net) * purity) / PURITY_MAX);
  return fromMilliGrams(fineMilli);
}

/**
 * Calculate metal value from fine weight and rate.
 * metalValue = fineWeight * rate
 * Returns minor units.
 */
export function calcMetalValue(fineWeightGrams, ratePerGram) {
  const fine = validateWeight(fineWeightGrams);
  const rate = validateMetalRate(ratePerGram);
  const fineMilli = toMilliGrams(fine);
  const valueNpr = (fineMilli * rate) / WEIGHT_MILLI;
  return toMinorUnits(valueNpr);
}

/**
 * Calculate wastage cost from metal value and wastage percent.
 * wastageCost = metalValue * wastagePercent / 100
 * Returns minor units.
 */
export function calcWastageCost(metalValueMinor, wastagePercent) {
  const pct = validateWastagePercent(wastagePercent);
  const mv = validateNonNegativeInteger(metalValueMinor, 'metalValueMinor');
  return Math.round((mv * pct) / 100);
}

/**
 * Calculate making charge total.
 * Returns minor units.
 */
export function calcMakingCost(makingChargeNpr) {
  const charge = validateMakingCharge(makingChargeNpr);
  return toMinorUnits(charge);
}

/**
 * Calculate stone cost from stone details.
 * stoneCost = sum(weight * rate + setting) for each stone
 * Returns minor units.
 */
export function calcStoneCost(stoneDetails = []) {
  if (!Array.isArray(stoneDetails)) throw new Error('Stone details must be an array');
  let totalMinor = 0;
  for (const stone of stoneDetails) {
    const weight = validateWeight(stone.weight);
    const rate = validateMetalRate(stone.rate);
    const setting = validateMakingCharge(stone.setting);
    totalMinor += toMinorUnits((weight * rate) + setting);
  }
  return totalMinor;
}

/**
 * Calculate total item cost from raw inputs.
 * totalCost = metalValue + wastageCost + makingCost + stoneCost
 * Returns { fineWeight, metalValueMinor, wastageCostMinor, makingCostMinor, stoneCostMinor, totalCostMinor }
 */
export function calcItemCost(inputs) {
  const {
    netWeight, purity, metalRate, wastagePercent, makingCharge, stoneDetails = []
  } = inputs || {};

  if (netWeight == null) throw new Error('netWeight is required');
  if (purity == null) throw new Error('purity is required');
  if (metalRate == null) throw new Error('metalRate is required');

  const fineWeight = calcFineWeight(netWeight, purity);
  const metalValueMinor = calcMetalValue(fineWeight, metalRate);
  const wastageCostMinor = calcWastageCost(metalValueMinor, wastagePercent || 0);
  const makingCostMinor = calcMakingCost(makingCharge || 0);
  const stoneCostMinor = calcStoneCost(stoneDetails);
  const totalCostMinor = metalValueMinor + wastageCostMinor + makingCostMinor + stoneCostMinor;

  return {
    fineWeight: roundWeight3(fineWeight),
    metalValueMinor,
    wastageCostMinor,
    makingCostMinor,
    stoneCostMinor,
    totalCostMinor,
    totalCostNpr: fromMinorUnits(totalCostMinor)
  };
}

/**
 * Calculate cart totals from line items.
 * Recalculates from base prices and quantities — never trusts client totals.
 * taxInclusive: line prices already include tax.
 * Returns { subtotalMinor, discountMinor, taxableMinor, taxMinor, totalMinor }
 */
export function calcCartTotals(cartItems, taxRate, taxInclusive = true) {
  if (!Array.isArray(cartItems)) throw new Error('cartItems must be an array');
  const rate = validateTaxRate(taxRate);
  const rateDecimal = rate / 100;

  let subtotalMinor = 0;
  let discountMinor = 0;

  for (const item of cartItems) {
    const qty = validatePositiveInteger(item.qty, 'qty');
    const basePrice = toMinorUnits(item.basePrice || 0);
    subtotalMinor += Math.round(basePrice * qty);
    discountMinor += toMinorUnits(item.discount || 0);
  }

  let taxableMinor = subtotalMinor - discountMinor;
  if (taxableMinor < 0) throw new Error('Discount cannot exceed subtotal');

  let taxMinor, totalMinor;
  if (taxInclusive) {
    const grossMinor = taxableMinor;
    taxMinor = Math.round(grossMinor - grossMinor / (1 + rateDecimal));
    taxableMinor = grossMinor - taxMinor;
    totalMinor = grossMinor;
  } else {
    taxMinor = Math.round(taxableMinor * rateDecimal);
    totalMinor = taxableMinor + taxMinor;
  }

  return {
    subtotalMinor,
    discountMinor,
    taxableMinor,
    taxMinor,
    totalMinor,
    subtotalNpr: fromMinorUnits(subtotalMinor),
    discountNpr: fromMinorUnits(discountMinor),
    taxableNpr: fromMinorUnits(taxableMinor),
    taxNpr: fromMinorUnits(taxMinor),
    totalNpr: fromMinorUnits(totalMinor)
  };
}

/**
 * Calculate invoice total from sale and items — authoritative recalculation.
 * Never trusts client-submitted sale.total.
 * Returns { subtotalMinor, discountMinor, taxableMinor, taxMinor, totalMinor, fineWeightTotalGrams, metalValueTotalMinor }
 */
export function calcInvoiceTotal(sale, items, taxRate, taxInclusive = true) {
  if (!sale || !sale.id) throw new Error('Sale ID required');
  if (!Array.isArray(items) || items.length === 0) throw new Error('At least one item required');

  let subtotalMinor = 0;
  let fineWeightTotalMilli = 0;
  let metalValueTotalMinor = 0;

  const cartItems = items.map((item, idx) => {
    const qty = validatePositiveInteger(item.qty, `Item ${idx + 1} qty`);
    const basePrice = toMinorUnits(item.basePrice || item.sellingPrice || 0);
    const itemSubtotal = Math.round(basePrice * qty);
    subtotalMinor += itemSubtotal;

    if (item.netWeight != null && item.purity != null) {
      const fw = calcFineWeight(item.netWeight, item.purity);
      fineWeightTotalMilli += toMilliGrams(fw);
    }
    if (item.netWeight != null && item.purity != null && item.metalRate != null) {
      const fw = calcFineWeight(item.netWeight, item.purity);
      const mv = calcMetalValue(fw, item.metalRate);
      metalValueTotalMinor += mv * qty;
    }

    return {
      basePrice: fromMinorUnits(basePrice),
      qty,
      discount: toMinorUnits(item.discount || 0)
    };
  });

  const cartResult = calcCartTotals(cartItems, taxRate, taxInclusive);

  return {
    ...cartResult,
    fineWeightTotalGrams: roundWeight3(fineWeightTotalMilli / WEIGHT_MILLI),
    metalValueTotalMinor,
    metalValueTotalNpr: fromMinorUnits(metalValueTotalMinor),
    recalculated: true,
    source: 'trusted-calculator'
  };
}

/**
 * Calculate old-gold exchange value.
 * value = fineWeight * rate - deduction
 * Returns { fineWeightGrams, grossValueMinor, deductionMinor, netValueMinor }
 */
export function calcExchangeValue(weightGrams, purityKarat, ratePerGram, deductionNpr = 0) {
  const weight = validateWeight(weightGrams);
  const purity = validatePurity(purityKarat);
  const rate = validateMetalRate(ratePerGram);
  const deduction = validateMakingCharge(deductionNpr);

  const fineWeight = calcFineWeight(weight, purity);
  const grossValueMinor = calcMetalValue(fineWeight, rate);
  const deductionMinor = toMinorUnits(deduction);
  const netValueMinor = Math.max(0, grossValueMinor - deductionMinor);

  return {
    fineWeightGrams: roundWeight3(fineWeight),
    grossValueMinor,
    grossValueNpr: fromMinorUnits(grossValueMinor),
    deductionMinor,
    deductionNpr: fromMinorUnits(deductionMinor),
    netValueMinor,
    netValueNpr: fromMinorUnits(netValueMinor)
  };
}

/**
 * Calculate karigar job financials from raw inputs.
 * netWeight = issuedWeight - returnedWeight
 * labourTotal = rate * netWeight (perGram) OR flat rate
 * Returns { netWeightGrams, labourTotalMinor }
 */
export function calcJobFinancials(inputs) {
  const issued = validateWeight(inputs.issuedWeight);
  const returned = validateWeight(inputs.returnedWeight);
  if (returned > issued) throw new Error('Returned weight cannot exceed issued weight');

  const netWeightMilli = toMilliGrams(issued) - toMilliGrams(returned);

  let labourTotalMinor;
  if (inputs.labourMethod === 'flat') {
    labourTotalMinor = toMinorUnits(inputs.labourRate || 0);
  } else {
    const rate = validateMetalRate(inputs.labourRate || 0);
    labourTotalMinor = toMinorUnits(Math.round((netWeightMilli * rate) / WEIGHT_MILLI));
  }

  return {
    netWeightGrams: roundWeight3(netWeightMilli / WEIGHT_MILLI),
    labourTotalMinor,
    labourTotalNpr: fromMinorUnits(labourTotalMinor)
  };
}

/**
 * Validate a complete sale for financial integrity.
 * Recalculates totals and compares against client-submitted values.
 * Returns { ok, errors, recalculated, clientTotalMinor, recalculatedTotalMinor }
 */
export function validateSaleFinancials(sale, items, taxRate, taxInclusive = true, toleranceMinor = 0) {
  const errors = [];

  if (!sale || !sale.id) {
    errors.push('Sale ID required');
    return { ok: false, errors };
  }

  let recalculated;
  try {
    recalculated = calcInvoiceTotal(sale, items, taxRate, taxInclusive);
  } catch (err) {
    errors.push(`Recalculation failed: ${err.message}`);
    return { ok: false, errors };
  }

  const clientTotalMinor = toMinorUnits(sale.total || 0);
  const recalcedTotalMinor = recalculated.totalMinor;
  const diff = Math.abs(clientTotalMinor - recalcedTotalMinor);

  if (diff > toleranceMinor) {
    errors.push(
      `Invoice total mismatch: client=${fromMinorUnits(clientTotalMinor)}, ` +
      `recalculated=${fromMinorUnits(recalcedTotalMinor)}, ` +
      `difference=${fromMinorUnits(diff)}`
    );
  }

  for (const item of items || []) {
    if (!item.id) errors.push('Item missing ID');
    const qty = Number(item.qty || 0);
    if (!Number.isFinite(qty) || qty <= 0) errors.push(`Item ${item.id || '?'}: invalid quantity`);
    const price = toMinorUnits(item.sellingPrice || 0);
    if (price < 0) errors.push(`Item ${item.id || '?'}: negative price`);
  }

  return {
    ok: errors.length === 0,
    errors,
    recalculated,
    clientTotalMinor,
    recalculatedTotalMinor: recalcedTotalMinor
  };
}
