import test from 'node:test';
import assert from 'node:assert/strict';
import {
  toMinorUnits, fromMinorUnits, toMilliGrams, fromMilliGrams,
  roundWeight3, roundCurrency2, roundPercent4,
  validatePurity, validateTaxRate, validateMetalRate, validateWeight,
  validateMakingCharge, validateWastagePercent,
  calcFineWeight, calcMetalValue, calcWastageCost, calcMakingCost,
  calcStoneCost, calcItemCost, calcCartTotals, calcInvoiceTotal,
  calcExchangeValue, calcJobFinancials, validateSaleFinancials,
} from '../financial.js';

// ---------------------------------------------------------------------------
// Integer minor-unit / milli-gram conversions
// ---------------------------------------------------------------------------

test('toMinorUnits converts NPR to paisa with round half-up', () => {
  assert.strictEqual(toMinorUnits(10.00), 1000);
  assert.strictEqual(toMinorUnits(10.005), 1001); // half-up
  assert.strictEqual(toMinorUnits(0), 0);
});

test('toMinorUnits rejects negative and non-finite', () => {
  assert.throws(() => toMinorUnits(-1), /cannot be negative/);
  assert.throws(() => toMinorUnits(NaN), /finite number/);
  assert.throws(() => toMinorUnits(Infinity), /finite number/);
});

test('fromMinorUnits converts paisa back to NPR', () => {
  assert.strictEqual(fromMinorUnits(1000), 10);
  assert.strictEqual(fromMinorUnits(1001), 10.01);
  assert.throws(() => fromMinorUnits(1.5), /integer/);
});

test('toMilliGrams converts grams to milli-grams', () => {
  assert.strictEqual(toMilliGrams(5), 5000);
  assert.strictEqual(toMilliGrams(5.0005), 5001); // half-up
  assert.throws(() => toMilliGrams(-1), /cannot be negative/);
});

test('roundWeight3 rounds to milli-gram precision', () => {
  assert.strictEqual(roundWeight3(5.0005), 5.001);
  assert.strictEqual(roundWeight3(5.0004), 5.0);
  assert.throws(() => roundWeight3(-1), /cannot be negative/);
});

test('roundCurrency2 rounds to paisa', () => {
  assert.strictEqual(roundCurrency2(10.005), 10.01);
  assert.strictEqual(roundCurrency2(10.004), 10.0);
});

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

test('validatePurity accepts 0-24 karat', () => {
  assert.strictEqual(validatePurity(22), 22);
  assert.strictEqual(validatePurity(0), 0);
  assert.strictEqual(validatePurity(24), 24);
  assert.throws(() => validatePurity(25), /between 0 and 24/);
  assert.throws(() => validatePurity(-1), /between 0 and 24/);
});

test('validateTaxRate accepts 0-100 percent', () => {
  assert.strictEqual(validateTaxRate(13), 13);
  assert.throws(() => validateTaxRate(101), /between 0 and 100/);
});

test('validateMetalRate requires positive', () => {
  assert.strictEqual(validateMetalRate(8000), 8000);
  assert.throws(() => validateMetalRate(0), /positive/);
  assert.throws(() => validateMetalRate(-100), /positive/);
});

test('validateWeight requires non-negative', () => {
  assert.strictEqual(validateWeight(10), 10);
  assert.throws(() => validateWeight(-1), /cannot be negative/);
});

// ---------------------------------------------------------------------------
// Item cost calculations (gold weight, purity, rate, wastage, making)
// ---------------------------------------------------------------------------

test('calcFineWeight: fineWeight = netWeight * purity / 24', () => {
  const result = calcFineWeight(10, 22); // 10g * 22/24 = 9.166...g
  assert.strictEqual(result, 9.167);
});

test('calcMetalValue: fineWeight * rate -> minor units', () => {
  const result = calcMetalValue(9.167, 8000); // ~9.167g * 8000 = 73336 NPR -> 7333600 paisa
  assert.ok(Number.isInteger(result));
  assert.ok(result > 0);
});

test('calcWastageCost: metalValue * wastagePercent / 100', () => {
  const result = calcWastageCost(100000, 3); // 3% of 1000 NPR = 30 NPR = 3000 paisa
  assert.strictEqual(result, 3000);
});

test('calcMakingCost returns minor units', () => {
  assert.strictEqual(calcMakingCost(500), 50000);
  assert.throws(() => calcMakingCost(-1), /cannot be negative/);
});

test('calcStoneCost sums weight*rate+setting per stone', () => {
  const result = calcStoneCost([
    { weight: 1, rate: 1000, setting: 50 },
    { weight: 2, rate: 500, setting: 25 },
  ]);
  // (1*1000+50) + (2*500+25) = 1050 + 1025 = 2075 NPR = 207500 paisa
  assert.strictEqual(result, 207500);
});

test('calcItemCost: total = metalValue + wastage + making + stone', () => {
  const result = calcItemCost({
    netWeight: 10, purity: 22, metalRate: 8000,
    wastagePercent: 3, makingCharge: 500, stoneDetails: [],
  });
  assert.ok(Number.isInteger(result.totalCostMinor));
  assert.ok(result.totalCostMinor > 0);
  assert.ok(result.fineWeight > 0);
  assert.strictEqual(typeof result.totalCostNpr, 'number');
  // purity checked before metalRate; provide purity, omit metalRate
  assert.throws(() => calcItemCost({ netWeight: 10, purity: 22 }), /metalRate is required/);
});

// ---------------------------------------------------------------------------
// Cart totals (subtotal, discount, tax, total) - decimal-safe
// ---------------------------------------------------------------------------

test('calcCartTotals: tax-exclusive', () => {
  const result = calcCartTotals(
    [{ qty: 2, basePrice: 1000, discount: 0 }],
    13, false
  );
  // subtotal = 2000 NPR = 200000 paisa, tax = 260 NPR = 26000 paisa, total = 226000
  assert.strictEqual(result.subtotalMinor, 200000);
  assert.strictEqual(result.taxMinor, 26000);
  assert.strictEqual(result.totalMinor, 226000);
});

test('calcCartTotals: tax-inclusive (price contains tax)', () => {
  const result = calcCartTotals(
    [{ qty: 1, basePrice: 1130, discount: 0 }],
    13, true
  );
  // gross = 113000, tax contained = round(113000 - 113000/1.13) = round(113000 - 100000) = 13000
  assert.strictEqual(result.subtotalMinor, 113000);
  assert.strictEqual(result.taxMinor, 13000);
  assert.strictEqual(result.totalMinor, 113000);
});

test('calcCartTotals rejects discount exceeding subtotal', () => {
  assert.throws(() => calcCartTotals(
    [{ qty: 1, basePrice: 1000, discount: 2000 }],
    13, false
  ), /cannot exceed subtotal/);
});

test('calcCartTotals validates quantity', () => {
  assert.throws(() => calcCartTotals([{ qty: 0, basePrice: 1000 }], 13, false), /positive integer/);
  assert.throws(() => calcCartTotals([{ qty: -1, basePrice: 1000 }], 13, false), /positive integer/);
});

// ---------------------------------------------------------------------------
// Invoice total (authoritative recalculation, ignores client total)
// ---------------------------------------------------------------------------

test('calcInvoiceTotal recalculates and returns authoritative total', () => {
  const sale = { id: 'sale_1', total: 999999 }; // client total should be ignored
  const items = [
    { id: 'i1', itemId: 'i1', qty: 1, basePrice: 50000, sellingPrice: 50000, discount: 0,
      netWeight: 10, purity: 22, metalRate: 8000 },
  ];
  const result = calcInvoiceTotal(sale, items, 13, true);
  assert.ok(result.recalculated === true);
  assert.ok(result.totalMinor > 0);
  assert.ok(result.fineWeightTotalGrams > 0);
  assert.ok(result.metalValueTotalMinor > 0);
});

test('calcInvoiceTotal requires at least one item', () => {
  assert.throws(() => calcInvoiceTotal({ id: 's1' }, [], 13, true), /At least one item required/);
});

test('validateSaleFinancials detects client total mismatch', () => {
  const sale = { id: 's1', total: 999999 }; // wildly wrong client total
  const items = [
    { id: 'i1', itemId: 'i1', qty: 1, basePrice: 1000, sellingPrice: 1000, discount: 0 },
  ];
  const validation = validateSaleFinancials(sale, items, 13, true, 0);
  assert.strictEqual(validation.ok, false);
  assert.ok(validation.errors.some(e => e.includes('mismatch')));
});

test('validateSaleFinancials passes when client total matches recalculated', () => {
  const items = [
    { id: 'i1', itemId: 'i1', qty: 1, basePrice: 1000, sellingPrice: 1000, discount: 0 },
  ];
  const recalced = calcInvoiceTotal({ id: 's1', total: 1000 }, items, 13, true);
  const sale = { id: 's1', total: fromMinorUnits(recalced.totalMinor) };
  const validation = validateSaleFinancials(sale, items, 13, true, 0);
  assert.strictEqual(validation.ok, true);
  assert.strictEqual(validation.errors.length, 0);
});

// ---------------------------------------------------------------------------
// Exchange value (diamond/gold buying)
// ---------------------------------------------------------------------------

test('calcExchangeValue: fineWeight * rate - deduction', () => {
  const result = calcExchangeValue(10, 22, 8000, 100);
  assert.ok(result.fineWeightGrams > 0);
  assert.ok(result.grossValueMinor > 0);
  assert.strictEqual(result.netValueMinor, Math.max(0, result.grossValueMinor - toMinorUnits(100)));
  assert.strictEqual(result.deductionMinor, toMinorUnits(100));
});

// ---------------------------------------------------------------------------
// Job financials (karigar)
// ---------------------------------------------------------------------------

test('calcJobFinancials: netWeight = issued - returned', () => {
  const result = calcJobFinancials({
    issuedWeight: 10, returnedWeight: 2, labourMethod: 'perGram', labourRate: 500,
  });
  assert.strictEqual(result.netWeightGrams, 8);
  // labour = 8g * 500 = 4000 NPR = 400000 paisa
  assert.strictEqual(result.labourTotalMinor, 400000);
});

test('calcJobFinancials: flat labour method', () => {
  const result = calcJobFinancials({
    issuedWeight: 10, returnedWeight: 2, labourMethod: 'flat', labourRate: 3000,
  });
  assert.strictEqual(result.labourTotalMinor, toMinorUnits(3000));
});

test('calcJobFinancials rejects returned > issued', () => {
  assert.throws(() => calcJobFinancials({
    issuedWeight: 5, returnedWeight: 10, labourMethod: 'flat', labourRate: 100,
  }), /Returned weight cannot exceed issued/);
});
