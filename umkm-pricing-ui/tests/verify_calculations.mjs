import assert from "node:assert/strict";
import { createDefaultState } from "../src/data.js";
import { calculatePortfolio, calculateProduct } from "../src/calculator.js";

const state = createDefaultState();

// 1. Produk utama: Tas Tutup Botol Upcycled
assert.equal(state.products.length, 1);
const primary = state.products[0];
assert.equal(primary.name, "Tas Tutup Botol Upcycled");

const calc = calculateProduct(primary, state.costPools);

// 2. Verifikasi biaya per tahap (sesuai 5 tampilan RCRAFT)
const stage1 = calc.abc.activityRows.find((a) => a.id === "pool-pencucian");
const stage2 = calc.abc.activityRows.find((a) => a.id === "pool-pelubangan");
const stage3 = calc.abc.activityRows.find((a) => a.id === "pool-penyambungan");
const stage4 = calc.abc.activityRows.find((a) => a.id === "pool-finishing");

assert.equal(stage1.costPerUnit, 1700); // Rp 1.500 tutup botol + Rp 200 air (4000 / 20)
assert.equal(stage2.costPerUnit, 270);  // 180W * 1 jam / 1000 * Rp 1.500
assert.equal(stage3.costPerUnit, 30000); // Rp 5.000 tali lis + Rp 25.000 pengrajin
assert.equal(stage4.costPerUnit, 29333); // 3333 + 20000 + 5000 + 1000

// 3. Total HPP ABC per tas
assert.equal(calc.abc.totalPerUnitRounded, 61303);

// 4. Penentuan Harga Jual (Cost-Plus 20%, pembulatan Rp 100)
assert.equal(calc.pricing.costPlus.priceFinal, 73600);
assert.equal(calc.pricing.activeSellingPrice, 73600);
assert.equal(calc.pricing.activeNetProfitPerUnit, 12297);
assert.equal((calc.pricing.activeGrossMarginRatio * 100).toFixed(1), "16.7");

// 5. Rekapitulasi & BEP (Biaya Tetap 500.000, Target Laba 1.500.000, Penjualan 20 tas/bulan)
assert.equal(calc.profitPlan.bepUnits, 41);
assert.equal(calc.profitPlan.bepRevenue, 3017600);
assert.equal(calc.profitPlan.unitsToBep, 21);
assert.equal(calc.profitPlan.targetSalesUnits, 163);
assert.equal(calc.profitPlan.monthlyHppTotal, 1226060);
assert.equal(calc.profitPlan.monthlyRevenue, 1472000);
assert.equal(calc.profitPlan.monthlyTotalCost, 1726060);
assert.equal(calc.profitPlan.monthlyNetProfit, -254060);

// 6. Rincian simulasi 20 tas per tahap
assert.deepEqual(
  calc.profitPlan.stageBreakdown.map((s) => s.simulatedTotal),
  [34000, 5400, 600000, 586660]
);

// 7. Labor pay types (per_product, per_hour, per_day) + workerCount
const laborTest = structuredClone(primary);
laborTest.labor[0].workerCount = 2;
laborTest.labor[0].payType = "per_hour";
laborTest.labor[0].rate = 10000;
laborTest.labor[0].workAmountPerUnit = 1.5;
const calcLab = calculateProduct(laborTest, state.costPools);
assert.equal(calcLab.traditional.totalDirectLabor, 30000);
assert.equal(calcLab.traditional.totalMonthlyLaborSalary, 600000);

// 8. Portfolio aggregation
const portfolio = calculatePortfolio(state);
assert.equal(portfolio.productCalcs.length, 1);
assert.equal(portfolio.totals.totalRevenue, 1472000);
assert.equal(portfolio.totals.totalNetProfit, -254060);

console.log("All RCRAFT 5-stage ABC & Pricing assertions passed!");
