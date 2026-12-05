/**
 * Mesin perhitungan murni untuk Artha ABC UMKM.
 * Mendukung periode 1-12 bulan, input BBL (volume + satuan), BOP (Listrik watt×jam/tagihan, Air m³/tagihan, Lainnya),
 * Tenaga Kerja (jumlah orang + per jam / per hari / per produk + total gaji sebulan), ABC, Harga Jual, dan BEP.
 */

export function safeNumber(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

export function roundUpToStep(value, step) {
  const s = safeNumber(step, 1);
  if (s <= 1) return Math.round(value);
  return Math.ceil(value / s) * s;
}

export function computeMaterialCosts(item) {
  const price = Math.max(0, safeNumber(item.purchasePrice));
  const packQty = Math.max(0.0001, safeNumber(item.packQuantity, 1));
  const usage = Math.max(0, safeNumber(item.usagePerUnit, 1));

  let exactCost = 0;
  let unitVolumeDisplay = usage;
  if (item.calcMode === "per_unit") {
    exactCost = price * usage;
    unitVolumeDisplay = usage;
  } else if (item.calcMode === "yield") {
    exactCost = price / packQty;
    unitVolumeDisplay = 1 / packQty;
  } else {
    exactCost = (price / packQty) * usage;
    unitVolumeDisplay = usage;
  }

  const traditionalCost = item.roundToThousand
    ? Math.floor(exactCost / 1000) * 1000
    : exactCost;

  return { exactCost, traditionalCost, unitVolumeDisplay };
}

export function computeLaborDetails(item, monthlyVolume) {
  const workers = Math.max(1, safeNumber(item.workerCount, 1));
  const rate = Math.max(0, safeNumber(item.rate));
  const amount = Math.max(0, safeNumber(item.workAmountPerUnit, 1));

  let costPerUnit = 0;
  if (item.payType === "per_product") {
    costPerUnit = workers * rate;
  } else {
    // 'per_hour' | 'per_day'
    costPerUnit = workers * rate * amount;
  }

  const monthlySalaryTotal = costPerUnit * Math.max(1, monthlyVolume);
  return { costPerUnit, monthlySalaryTotal };
}

export function computeOverheadDetails(item, monthlyVolume) {
  const vol = Math.max(1, safeNumber(monthlyVolume, 1));
  if (item.category === "electricity") {
    const kwh =
      (Math.max(0, safeNumber(item.watt)) / 1000) *
      Math.max(0, safeNumber(item.hoursPerUnit));
    if (item.useMonthlyBill) {
      const bill = Math.max(0, safeNumber(item.monthlyBill));
      return {
        kwh,
        costPerUnit: bill / vol,
        monthlyBill: bill,
      };
    }
    const rate = Math.max(0, safeNumber(item.ratePerKwh));
    const costPerUnit = kwh * rate;

    return {
      kwh,
      costPerUnit,
      monthlyBill: costPerUnit * vol,
    };
  }

  // 'water' or 'other' -> monthlyBill / monthlyVolume
  const bill = Math.max(0, safeNumber(item.monthlyBill));
  return {
    kwh: 0,
    costPerUnit: bill / vol,
    monthlyBill: bill,
  };
}

export function calculateProduct(product, costPools) {
  const monthlyUnits = Math.max(1, Math.round(safeNumber(product.batchSize, 1)));
  const periodMonths = Math.min(12, Math.max(1, Math.round(safeNumber(product.periodMonths, 1))));
  const totalPeriodUnits = monthlyUnits * periodMonths;
  const soldUnits = Math.max(0, Math.round(safeNumber(product.monthlySoldUnits, monthlyUnits)));

  const materialRows = product.materials.map((m) => ({
    ...m,
    ...computeMaterialCosts(m),
  }));

  const laborRows = product.labor.map((l) => ({
    ...l,
    ...computeLaborDetails(l, monthlyUnits),
  }));

  const overheadRows = product.overheads.map((o) => {
    const details = computeOverheadDetails(o, monthlyUnits);
    return {
      ...o,
      computedKwh: details.kwh,
      computedCostPerUnit: details.costPerUnit,
      computedMonthlyBill: details.monthlyBill,
    };
  });

  // Tradisional per unit
  const totalDirectMaterialTrad = materialRows.reduce((s, r) => s + r.traditionalCost, 0);
  const totalDirectMaterialExact = materialRows
    .filter((m) => m.includeInAbc)
    .reduce((s, r) => s + r.exactCost, 0);
  const totalDirectLabor = laborRows.reduce((s, r) => s + r.costPerUnit, 0);
  const totalMonthlyLaborSalary = laborRows.reduce((s, r) => s + r.monthlySalaryTotal, 0);
  const totalOverhead = overheadRows.reduce((s, r) => s + r.computedCostPerUnit, 0);
  const totalMonthlyOverheadBill = overheadRows.reduce((s, r) => s + r.computedMonthlyBill, 0);

  const totalTraditionalPerUnit = totalDirectMaterialTrad + totalDirectLabor + totalOverhead;
  const totalTraditionalMonthly = totalTraditionalPerUnit * monthlyUnits;
  const totalTraditionalPeriod = totalTraditionalMonthly * periodMonths;

  // ABC Pools
  const activityRows = costPools.map((pool) => {
    const driverPerUnit = Math.max(
      0.0001,
      safeNumber(product.activityDriverConsumption?.[pool.id], 1)
    );
    const driverPerMonth = driverPerUnit * monthlyUnits;
    const driverPerPeriod = driverPerMonth * periodMonths;

    const assignedMaterials = materialRows.filter(
      (m) => m.includeInAbc && m.poolId === pool.id
    );
    const assignedLabor = laborRows.filter((l) => l.poolId === pool.id);
    const assignedOverheads = overheadRows.filter((o) => o.poolId === pool.id);

    const components = [
      ...assignedMaterials.map((m) => ({
        id: m.id,
        type: "Bahan Baku",
        name: m.name,
        costPerUnit: m.exactCost,
        monthlyCost: m.exactCost * monthlyUnits,
      })),
      ...assignedLabor.map((l) => ({
        id: l.id,
        type: "Tenaga Kerja",
        name: l.name,
        costPerUnit: l.costPerUnit,
        monthlyCost: l.costPerUnit * monthlyUnits,
      })),
      ...assignedOverheads.map((o) => ({
        id: o.id,
        type: "Overhead",
        name: o.name,
        costPerUnit: o.computedCostPerUnit,
        monthlyCost: o.computedCostPerUnit * monthlyUnits,
      })),
    ];

    const costPerUnit = components.reduce((s, c) => s + c.costPerUnit, 0);
    const monthlyCost = costPerUnit * monthlyUnits;
    const periodCost = monthlyCost * periodMonths;
    const ratePerDriver = driverPerMonth > 0 ? monthlyCost / driverPerMonth : 0;

    return {
      ...pool,
      driverPerUnit,
      driverPerMonth,
      driverPerPeriod,
      components,
      costPerUnit,
      monthlyCost,
      periodCost,
      ratePerDriver,
    };
  });

  const excludedMaterialsInAbc = materialRows.filter((m) => !m.includeInAbc);
  const totalAbcPerUnitExact = activityRows.reduce((s, a) => s + a.costPerUnit, 0);
  const totalAbcPerUnitRounded = Math.round(totalAbcPerUnitExact);
  const totalAbcMonthlyExact = totalAbcPerUnitExact * monthlyUnits;
  const totalAbcPeriodExact = totalAbcMonthlyExact * periodMonths;

  // Harga Jual
  const selectedCostPerUnit =
    product.pricing.costBasis === "traditional"
      ? Math.round(totalTraditionalPerUnit)
      : totalAbcPerUnitRounded;

  const marginPct = Math.max(0, safeNumber(product.pricing.marginPercent));
  const channelFeePct = Math.min(45, Math.max(0, safeNumber(product.pricing.channelFeePercent)));

  const costPlusProfitRaw = selectedCostPerUnit * (marginPct / 100);
  const costPlusBaseWithMargin = selectedCostPerUnit + costPlusProfitRaw;
  const costPlusWithChannel =
    channelFeePct > 0 ? costPlusBaseWithMargin / (1 - channelFeePct / 100) : costPlusBaseWithMargin;
  const costPlusPriceFinal = roundUpToStep(costPlusWithChannel, product.pricing.roundingStep);
  const costPlusChannelFeeRp = costPlusPriceFinal * (channelFeePct / 100);
  const costPlusNetProfitPerUnit = costPlusPriceFinal - costPlusChannelFeeRp - selectedCostPerUnit;
  const costPlusMarginOnPrice =
    costPlusPriceFinal > 0 ? costPlusNetProfitPerUnit / costPlusPriceFinal : 0;

  // Value-Based
  const valueBasePrice =
    product.pricing.valueBasedBaseMode === "custom"
      ? Math.max(0, safeNumber(product.pricing.valueBasedCustomBase))
      : selectedCostPerUnit;

  const valueFactors = product.pricing.valueAddFactors.map((f) => {
    const pct = Math.max(0, safeNumber(f.percent));
    return { ...f, percent: pct, addedAmount: valueBasePrice * (pct / 100) };
  });

  const activeValueAddedTotal = valueFactors
    .filter((f) => f.enabled)
    .reduce((s, f) => s + f.addedAmount, 0);
  const activeValuePercentTotal = valueFactors
    .filter((f) => f.enabled)
    .reduce((s, f) => s + f.percent, 0);
  const valueBasedRaw = valueBasePrice + activeValueAddedTotal;
  const valueBasedFinalPrice = roundUpToStep(
    channelFeePct > 0 ? valueBasedRaw / (1 - channelFeePct / 100) : valueBasedRaw,
    product.pricing.roundingStep
  );

  const fHandmade = valueFactors.find((f) => f.id === "val-handmade")?.addedAmount || 0;
  const fEco = valueFactors.find((f) => f.id === "val-eco")?.addedAmount || 0;
  const fAll = valueFactors.reduce((s, f) => s + f.addedAmount, 0);
  const valueScenarios = [
    { name: "Harga Dasar", formula: "Tanpa nilai tambah", price: Math.round(valueBasePrice), diff: 0 },
    { name: "1. Handmade", formula: "+ Produk Handmade", price: Math.round(valueBasePrice + fHandmade), diff: Math.round(fHandmade) },
    { name: "2. Handmade + Eco", formula: "+ Handmade + Ramah Lingkungan", price: Math.round(valueBasePrice + fHandmade + fEco), diff: Math.round(fHandmade + fEco) },
    { name: "3. Semua Kriteria Aktif", formula: "+ Semua nilai tambah", price: Math.round(valueBasePrice + fAll), diff: Math.round(fAll) },
  ];

  const activeSellingPrice =
    product.pricing.pricingModel === "value_based" ? valueBasedFinalPrice : costPlusPriceFinal;
  const activeChannelFeeRp = activeSellingPrice * (channelFeePct / 100);
  const activeNetProfitPerUnit = activeSellingPrice - activeChannelFeeRp - selectedCostPerUnit;
  const activeGrossMarginRatio =
    activeSellingPrice > 0 ? activeNetProfitPerUnit / activeSellingPrice : 0;

  // Perencanaan Laba & BEP
  const fixedCost = Math.max(0, safeNumber(product.profitPlan.monthlyFixedCost));
  const targetProfit = Math.max(0, safeNumber(product.profitPlan.monthlyTargetProfit));
  const isProfitablePerUnit = activeNetProfitPerUnit > 0;
  const bepUnits = isProfitablePerUnit ? Math.ceil(fixedCost / activeNetProfitPerUnit) : null;
  const bepRevenue = bepUnits !== null ? bepUnits * activeSellingPrice : null;
  const unitsToBep = bepUnits !== null ? Math.max(0, bepUnits - soldUnits) : null;
  const bepProgressPct =
    bepUnits !== null && bepUnits > 0
      ? Math.min(100, Math.round((soldUnits / bepUnits) * 100))
      : isProfitablePerUnit
      ? 100
      : 0;
  const targetSalesUnits = isProfitablePerUnit
    ? Math.ceil((fixedCost + targetProfit) / activeNetProfitPerUnit)
    : null;
  const requiredRevenue =
    targetSalesUnits !== null ? targetSalesUnits * activeSellingPrice : null;

  const monthlyRevenue = soldUnits * activeSellingPrice;
  const monthlyHppTotal = soldUnits * selectedCostPerUnit;
  const monthlyChannelFeeTotal = soldUnits * activeChannelFeeRp;
  const monthlyGrossProfit = monthlyRevenue - monthlyHppTotal - monthlyChannelFeeTotal;
  const monthlyNetProfit = monthlyGrossProfit - fixedCost;
  const monthlyTotalCost = monthlyHppTotal + monthlyChannelFeeTotal + fixedCost;

  // Struktur Harga (komposisi 100% Harga Jual)
  const priceDenom = Math.max(1, activeSellingPrice);
  const directMaterialShare = Math.max(0, totalDirectMaterialExact);
  const laborShare = Math.max(0, totalDirectLabor);
  const overheadShare = Math.max(0, totalOverhead);
  const profitShare = Math.max(0, activeNetProfitPerUnit);
  const priceStructure = {
    materialAmount: directMaterialShare,
    laborAmount: laborShare,
    overheadAmount: overheadShare,
    profitAmount: profitShare,
    channelFeeAmount: activeChannelFeeRp,
    materialPct: (directMaterialShare / priceDenom) * 100,
    laborPct: (laborShare / priceDenom) * 100,
    overheadPct: (overheadShare / priceDenom) * 100,
    profitPct: (profitShare / priceDenom) * 100,
    channelFeePct: (activeChannelFeeRp / priceDenom) * 100,
  };

  // Rincian 4 Tahap Produksi untuk Simulasi Volume Penjualan Aktif
  const stageBreakdown = activityRows.map((act, idx) => ({
    stepNumber: idx + 1,
    poolId: act.id,
    name: act.name,
    costPerUnit: Math.round(act.costPerUnit),
    simulatedTotal: Math.round(act.costPerUnit * soldUnits),
  }));

  const volumes = product.profitPlan.simulationVolumes?.length
    ? product.profitPlan.simulationVolumes
    : [soldUnits];

  const simulationRows = volumes.map((vol) => {
    const qty = Math.max(0, Math.round(safeNumber(vol)));
    const revenue = qty * activeSellingPrice;
    const variableCost = qty * (selectedCostPerUnit + activeChannelFeeRp);
    const totalCost = variableCost + fixedCost;
    return {
      qty,
      revenue,
      totalCost,
      netProfit: revenue - totalCost,
      isCurrentTarget: qty === soldUnits,
    };
  });

  let healthStatus = "Margin Aman";
  let healthTone = "good";
  if (activeGrossMarginRatio < 0.08) {
    healthStatus = "Margin Rendah";
    healthTone = "danger";
  } else if (activeGrossMarginRatio < 0.15) {
    healthStatus = "Perlu Pantau";
    healthTone = "warn";
  }

  return {
    monthlyUnits,
    periodMonths,
    totalPeriodUnits,
    soldUnits,
    traditional: {
      materialRows,
      laborRows,
      overheadRows,
      totalDirectMaterial: totalDirectMaterialTrad,
      totalDirectMaterialExact,
      totalDirectLabor,
      totalMonthlyLaborSalary,
      totalOverhead,
      totalMonthlyOverheadBill,
      totalPerUnit: totalTraditionalPerUnit,
      totalMonthly: totalTraditionalMonthly,
      totalPeriod: totalTraditionalPeriod,
    },
    abc: {
      activityRows,
      excludedMaterialsInAbc,
      totalPerUnitExact: totalAbcPerUnitExact,
      totalPerUnitRounded: totalAbcPerUnitRounded,
      totalMonthlyExact: totalAbcMonthlyExact,
      totalPeriodExact: totalAbcPeriodExact,
    },
    pricing: {
      selectedCostPerUnit,
      channelFeePct,
      costPlus: {
        marginPct,
        profitRaw: costPlusProfitRaw,
        priceRaw: costPlusWithChannel,
        priceFinal: costPlusPriceFinal,
        channelFeeRp: costPlusChannelFeeRp,
        netProfitPerUnit: costPlusNetProfitPerUnit,
        marginOnPrice: costPlusMarginOnPrice,
      },
      valueBased: {
        basePrice: valueBasePrice,
        factors: valueFactors,
        activePercentTotal: activeValuePercentTotal,
        activeAddedTotal: activeValueAddedTotal,
        finalPrice: valueBasedFinalPrice,
        scenarios: valueScenarios,
      },
      activeSellingPrice,
      activeChannelFeeRp,
      activeNetProfitPerUnit,
      activeGrossMarginRatio,
      priceStructure,
    },
    profitPlan: {
      fixedCost,
      targetProfit,
      isProfitablePerUnit,
      bepUnits,
      bepRevenue,
      unitsToBep,
      bepProgressPct,
      targetSalesUnits,
      requiredRevenue,
      monthlyRevenue,
      monthlyHppTotal,
      monthlyTotalCost,
      monthlyGrossProfit,
      monthlyNetProfit,
      stageBreakdown,
      simulationRows,
    },
    healthStatus,
    healthTone,
  };
}

export function calculateCostPoolRates(costPools) {
  return costPools.map((pool) => {
    const budget = Math.max(0, safeNumber(pool.monthlyBudget));
    const cap = Math.max(0.0001, safeNumber(pool.normalCapacity, 1));
    return {
      ...pool,
      tariffPerDriver: budget / cap,
    };
  });
}

export function calculatePortfolio(state) {
  const poolSummaries = calculateCostPoolRates(state.costPools);
  const productCalcs = state.products.map((p) => ({
    product: p,
    calc: calculateProduct(p, state.costPools),
  }));

  const totalRevenue = productCalcs.reduce((s, x) => s + x.calc.profitPlan.monthlyRevenue, 0);
  const totalHppAbc = productCalcs.reduce((s, x) => s + x.calc.profitPlan.monthlyHppTotal, 0);
  const totalGrossProfit = productCalcs.reduce((s, x) => s + x.calc.profitPlan.monthlyGrossProfit, 0);
  const totalNetProfit = productCalcs.reduce((s, x) => s + x.calc.profitPlan.monthlyNetProfit, 0);
  const totalOverheadPools = poolSummaries.reduce((s, p) => s + safeNumber(p.monthlyBudget), 0);

  const avgGrossMargin = totalRevenue > 0 ? totalGrossProfit / totalRevenue : 0;
  const activeEntry =
    productCalcs.find((x) => x.product.id === state.activeProductId) || productCalcs[0];

  return {
    poolSummaries,
    productCalcs,
    activeEntry,
    totals: {
      totalRevenue,
      totalHppAbc,
      totalGrossProfit,
      totalNetProfit,
      totalOverheadPools,
      avgGrossMargin,
    },
  };
}
