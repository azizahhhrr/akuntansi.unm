import assert from "node:assert/strict";
import { createDefaultState } from "../src/data.js";
import { calculatePortfolio, calculateProduct } from "../src/calculator.js";

const state = createDefaultState();

// 1. Only 1 product initially: Tas Tutup Botol Daur Ulang
assert.equal(state.products.length, 1);
const primary = state.products[0];
assert.equal(primary.name, "Tas Tutup Botol Daur Ulang");

const calc = calculateProduct(primary, state.costPools);

// 2. Traditional costing matches Excel/CSV
assert.equal(calc.traditional.totalDirectMaterial, 40500);
assert.equal(calc.traditional.totalDirectLabor, 25000);
assert.equal(calc.traditional.totalOverhead, 470);
assert.equal(calc.traditional.totalPerUnit, 65970);

// 3. ABC costing matches Excel/CSV
assert.equal(calc.abc.totalPerUnitRounded, 61303);

// 4. Period 1-12 months multiplier check
const multiMonth = structuredClone(primary);
multiMonth.periodMonths = 3;
const calc3m = calculateProduct(multiMonth, state.costPools);
assert.equal(calc3m.totalPeriodUnits, 60);
assert.ok(Math.abs(calc3m.abc.totalPeriodExact - calc.abc.totalMonthlyExact * 3) < 1e-6);

// 5. Labor pay types (per_product, per_hour, per_day) + workerCount
const laborTest = structuredClone(primary);
laborTest.labor[0].workerCount = 2;
laborTest.labor[0].payType = "per_hour";
laborTest.labor[0].rate = 10000;
laborTest.labor[0].workAmountPerUnit = 1.5;
const calcLab = calculateProduct(laborTest, state.costPools);
assert.equal(calcLab.traditional.totalDirectLabor, 30000);
assert.equal(calcLab.traditional.totalMonthlyLaborSalary, 600000);

// 6. Pricing & Profit Plan
assert.equal(calc.pricing.costPlus.priceFinal, 67500);
assert.equal(calc.pricing.activeNetProfitPerUnit, 6197);
assert.equal(calc.profitPlan.bepUnits, 0);
assert.equal(calc.profitPlan.targetSalesUnits, 162);
assert.equal(calc.profitPlan.requiredRevenue, 10935000);

// 7. Portfolio aggregation with 1 product
const portfolio = calculatePortfolio(state);
assert.equal(portfolio.productCalcs.length, 1);
assert.equal(portfolio.totals.totalRevenue, 1350000);
assert.equal(portfolio.totals.totalNetProfit, 123940);

console.log("All single-product UMKM Artha ABC assertions passed!");
