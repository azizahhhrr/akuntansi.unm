/**
 * Artha ABC — UMKM Suite Seed Data (Single Product Focus)
 * Hanya 1 produk awal sesuai studi kasus Excel: Tas Tutup Botol Daur Ulang.
 */

export function createDefaultState() {
  return {
    business: {
      unitName: "RCRAFT — Kerajinan Tutup Botol",
      sector: "Kerajinan Daur Ulang",
      ownerName: "ADMIN RCRAFT",
      ownerRole: "Admin & Pengelola Sistem",
    },
    activeProductId: "prod-tas-tutup-botol",
    activityLogs: [
      {
        id: "log-init",
        timestamp: new Date().toISOString(),
        actor: "Pengelola UMKM",
        action: "Masuk ke sistem dan memuat data awal Tas Tutup Botol Daur Ulang",
        module: "Sistem",
      },
    ],
    costPools: [
      {
        id: "pool-pencucian",
        code: "AKT-01",
        tag: "AKTIVITAS 01 • PERSIAPAN",
        name: "Pencucian & Pengeringan",
        simpleQuestion: "Berapa banyak penggunaan air dalam proses pencucian?",
        driverName: "Liter air",
        monthlyBudget: 34000,
        normalCapacity: 400,
        capacityUnit: "Liter",
        status: "Terkunci",
        sensitivity: "Aktif (100%)",
      },
      {
        id: "pool-pelubangan",
        code: "AKT-02",
        tag: "AKTIVITAS 02 • PRODUKSI",
        name: "Pelubangan Tutup Botol",
        simpleQuestion: "Berapa banyak tutup yang dilubangi?",
        driverName: "Jumlah tutup dilubangi",
        monthlyBudget: 5400,
        normalCapacity: 2000,
        capacityUnit: "Tutup",
        status: "Terkunci",
        sensitivity: "Aktif (100%)",
      },
      {
        id: "pool-penyambungan",
        code: "AKT-03",
        tag: "AKTIVITAS 03 • PERAKITAN",
        name: "Penyambungan",
        simpleQuestion: "Berapa lama proses menyambung?",
        driverName: "Jam kerja / tas",
        monthlyBudget: 600000,
        normalCapacity: 20,
        capacityUnit: "Jam",
        status: "Fleksibel",
        sensitivity: "Aktif (100%)",
      },
      {
        id: "pool-finishing",
        code: "AKT-04",
        tag: "AKTIVITAS 04 • FINISHING",
        name: "Finishing",
        simpleQuestion: "Berapa lama proses finishing?",
        driverName: "Jam kerja / tas",
        monthlyBudget: 586667,
        normalCapacity: 20,
        capacityUnit: "Jam",
        status: "Terkunci",
        sensitivity: "Sensitif Rasio",
      },
    ],
    products: [
      {
        id: "prod-tas-tutup-botol",
        sku: "TTB-001",
        name: "Tas Tutup Botol Daur Ulang",
        category: "Kerajinan Daur Ulang",
        unitName: "tas",
        packLabel: "1 Buah Tas",
        batchSize: 20, // volume per bulan
        periodMonths: 1, // periode 1-12 bulan
        monthlySoldUnits: 20,
        marketLow: 55000,
        marketHigh: 85000,
        materials: [
          {
            id: "mat-tutup-botol",
            name: "Tutup Botol Bekas",
            purchasePrice: 3000,
            purchaseUnit: "kg",
            calcMode: "usage", // 'per_unit' | 'yield' | 'usage'
            packQuantity: 100, // 100 buah per kg
            usagePerUnit: 100, // volume pemakaian per 1 produk
            usageUnit: "buah",
            roundToThousand: false,
            includeInAbc: true,
            poolId: "pool-pencucian",
          },
          {
            id: "mat-tali-tis",
            name: "Tali Tis",
            purchasePrice: 10000,
            purchaseUnit: "pax",
            calcMode: "usage",
            packQuantity: 100,
            usagePerUnit: 50,
            usageUnit: "pcs",
            roundToThousand: false,
            includeInAbc: true,
            poolId: "pool-penyambungan",
          },
          {
            id: "mat-kain",
            name: "Kain Pelapis",
            purchasePrice: 10000,
            purchaseUnit: "meter",
            calcMode: "yield",
            packQuantity: 3, // 1 meter untuk 3 tas
            usagePerUnit: 0.33,
            usageUnit: "meter",
            roundToThousand: true,
            includeInAbc: true,
            poolId: "pool-finishing",
          },
          {
            id: "mat-pegangan",
            name: "Pegangan Tas",
            purchasePrice: 20000,
            purchaseUnit: "buah",
            calcMode: "per_unit",
            packQuantity: 1,
            usagePerUnit: 1,
            usageUnit: "buah",
            roundToThousand: false,
            includeInAbc: true,
            poolId: "pool-finishing",
          },
          {
            id: "mat-resleting",
            name: "Resleting Tas",
            purchasePrice: 5000,
            purchaseUnit: "pcs",
            calcMode: "per_unit",
            packQuantity: 1,
            usagePerUnit: 1,
            usageUnit: "pcs",
            roundToThousand: false,
            includeInAbc: true,
            poolId: "pool-finishing",
          },
          {
            id: "mat-kancing",
            name: "Kancing Tas",
            purchasePrice: 1000,
            purchaseUnit: "buah",
            calcMode: "per_unit",
            packQuantity: 1,
            usagePerUnit: 1,
            usageUnit: "buah",
            roundToThousand: false,
            includeInAbc: true,
            poolId: "pool-finishing",
          },
          {
            id: "mat-lem",
            name: "Lem Perekat (Asumsi Tambahan)",
            purchasePrice: 5000,
            purchaseUnit: "porsi",
            calcMode: "per_unit",
            packQuantity: 1,
            usagePerUnit: 1,
            usageUnit: "porsi",
            roundToThousand: false,
            includeInAbc: false,
            poolId: "pool-finishing",
          },
        ],
        labor: [
          {
            id: "lab-pengrajin",
            name: "Pengrajin Perakitan Tas",
            workerCount: 1, // jumlah orang
            payType: "per_product", // 'per_hour' | 'per_day' | 'per_product'
            rate: 25000, // nominal
            workAmountPerUnit: 1, // jam atau hari per produk (jika bukan per_product)
            poolId: "pool-penyambungan",
          },
        ],
        overheads: [
          {
            id: "ovh-listrik",
            name: "Listrik (Solder Pelubangan)",
            category: "electricity",
            watt: 180,
            hoursPerUnit: 1,
            ratePerKwh: 1500,
            useMonthlyBill: false,
            unitLabel: "kWh",
            monthlyBill: 5400,
            poolId: "pool-pelubangan",
          },
          {
            id: "ovh-air",
            name: "Air (Pencucian Tutup Botol)",
            category: "water",
            watt: 0,
            hoursPerUnit: 0,
            ratePerKwh: 0,
            useMonthlyBill: true,
            usageVolume: 0.02, // 0,02 meter kubik = 20 liter per tas
            unitLabel: "m³",
            monthlyBill: 4000, // Rp4.000/bulan untuk 20 tas = Rp200/tas
            poolId: "pool-pencucian",
          },
        ],
        activityDriverConsumption: {
          "pool-pencucian": 20,
          "pool-pelubangan": 100,
          "pool-penyambungan": 1,
          "pool-finishing": 1,
        },
        pricing: {
          costBasis: "abc", // 'abc' | 'traditional'
          pricingModel: "cost_plus", // 'cost_plus' | 'value_based'
          marginPercent: 10,
          roundingStep: 100,
          channelFeePercent: 0,
          valueBasedBaseMode: "custom",
          valueBasedCustomBase: 61500,
          valueAddFactors: [
            { id: "val-handmade", label: "Produk Handmade", percent: 10, enabled: true },
            { id: "val-eco", label: "Produk Ramah Lingkungan", percent: 10, enabled: true },
            { id: "val-social", label: "Cerita Sosial & Daur Ulang", percent: 10, enabled: false },
            { id: "val-branding", label: "Kemasan & Branding Menarik", percent: 5, enabled: false },
          ],
        },
        profitPlan: {
          monthlyFixedCost: 0,
          monthlyTargetProfit: 1000000,
          simulationVolumes: [10, 20, 30, 40, 50, 75, 100],
        },
      },
    ],
  };
}
