import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDefaultState } from "../src/data.js";
import { calculateProduct } from "../src/calculator.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_DB_PATH = path.join(__dirname, "rcraft.db");

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createDatabase(dbPath = DEFAULT_DB_PATH) {
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS app_state (
      id TEXT PRIMARY KEY,
      state_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      module TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS product_catalog (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      sku TEXT NOT NULL,
      name TEXT NOT NULL,
      hpp_abc INTEGER NOT NULL,
      selling_price INTEGER NOT NULL,
      net_profit INTEGER NOT NULL,
      margin_percent REAL NOT NULL,
      pricing_model TEXT NOT NULL,
      snapshot_json TEXT NOT NULL,
      saved_at TEXT NOT NULL
    );
  `);

  function ensureSeeded() {
    const row = db.prepare("SELECT state_json FROM app_state WHERE id = 'primary'").get();
    if (!row) {
      const seed = createDefaultState();
      const now = new Date().toISOString();
      const { activityLogs, ...coreState } = seed;
      db.prepare("INSERT INTO app_state (id, state_json, updated_at) VALUES (?, ?, ?)").run(
        "primary",
        JSON.stringify(coreState),
        now
      );
      const insertLog = db.prepare(
        "INSERT OR IGNORE INTO activity_logs (id, timestamp, actor, action, module) VALUES (?, ?, ?, ?, ?)"
      );
      for (const log of activityLogs || []) {
        insertLog.run(log.id, log.timestamp || now, log.actor, log.action, log.module);
      }
    }
  }

  ensureSeeded();

  function getLogs(limit = 50) {
    return db
      .prepare("SELECT id, timestamp, actor, action, module FROM activity_logs ORDER BY timestamp DESC LIMIT ?")
      .all(limit);
  }

  function addLog({ actor = "ADMIN RCRAFT", action, module = "Sistem" }) {
    if (!action || typeof action !== "string") return null;
    const entry = {
      id: uid("log"),
      timestamp: new Date().toISOString(),
      actor: String(actor).slice(0, 80),
      action: String(action).slice(0, 300),
      module: String(module).slice(0, 60),
    };
    db.prepare(
      "INSERT INTO activity_logs (id, timestamp, actor, action, module) VALUES (?, ?, ?, ?, ?)"
    ).run(entry.id, entry.timestamp, entry.actor, entry.action, entry.module);

    // Keep latest 100 log records
    db.prepare(`
      DELETE FROM activity_logs
      WHERE id NOT IN (
        SELECT id FROM activity_logs ORDER BY timestamp DESC LIMIT 100
      )
    `).run();

    return entry;
  }

  function clearLogs() {
    db.prepare("DELETE FROM activity_logs").run();
  }

  function getState() {
    ensureSeeded();
    const row = db.prepare("SELECT state_json, updated_at FROM app_state WHERE id = 'primary'").get();
    const parsed = JSON.parse(row.state_json);
    if (Array.isArray(parsed.costPools)) {
      const p1 = parsed.costPools.find((pl) => pl.id === "pool-pencucian");
      if (p1 && p1.name === "Tutup botol + pencucian") {
        p1.name = "Pencucian";
      }
    }
    if (Array.isArray(parsed.products)) {
      parsed.products.forEach((p) => {
        if (p.pricing) p.pricing.channelFeePercent = 0;
      });
    }
    parsed.activityLogs = getLogs(50);
    parsed.updatedAt = row.updated_at;
    return parsed;
  }

  function saveState(nextState) {
    if (!nextState || !Array.isArray(nextState.products) || !Array.isArray(nextState.costPools)) {
      throw new Error("Struktur state tidak valid: products dan costPools wajib berupa array.");
    }
    const { activityLogs: _ignoredLogs, updatedAt: _ignoredTs, ...coreState } = nextState;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO app_state (id, state_json, updated_at)
       VALUES ('primary', ?, ?)
       ON CONFLICT(id) DO UPDATE SET state_json = excluded.state_json, updated_at = excluded.updated_at`
    ).run(JSON.stringify(coreState), now);

    return getState();
  }

  function getCatalog() {
    const rows = db
      .prepare(
        `SELECT id, product_id, sku, name, hpp_abc, selling_price, net_profit, margin_percent, pricing_model, snapshot_json, saved_at
         FROM product_catalog
         ORDER BY saved_at DESC`
      )
      .all();
    return rows.map((r) => ({
      id: r.id,
      productId: r.product_id,
      sku: r.sku,
      name: r.name,
      hppAbc: r.hpp_abc,
      sellingPrice: r.selling_price,
      netProfit: r.net_profit,
      marginPercent: r.margin_percent,
      pricingModel: r.pricing_model,
      snapshot: JSON.parse(r.snapshot_json),
      savedAt: r.saved_at,
    }));
  }

  function saveCatalogSnapshot(productId) {
    const state = getState();
    const product =
      state.products.find((p) => p.id === productId) || state.products[0];
    if (!product) throw new Error("Produk aktif tidak ditemukan.");

    const calc = calculateProduct(product, state.costPools);
    const id = uid("cat");
    const savedAt = new Date().toISOString();
    const hppAbc = Math.round(calc.abc.totalPerUnitRounded);
    const sellingPrice = Math.round(calc.pricing.activeSellingPrice);
    const netProfit = Math.round(calc.pricing.activeNetProfitPerUnit);
    const marginPercent = Number((calc.pricing.activeGrossMarginRatio * 100).toFixed(1));
    const pricingModel = product.pricing?.pricingModel || "cost_plus";

    db.prepare(
      `INSERT INTO product_catalog
       (id, product_id, sku, name, hpp_abc, selling_price, net_profit, margin_percent, pricing_model, snapshot_json, saved_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      product.id,
      product.sku || "TTB-001",
      product.name,
      hppAbc,
      sellingPrice,
      netProfit,
      marginPercent,
      pricingModel,
      JSON.stringify({ product, calc }),
      savedAt
    );

    addLog({
      actor: state.business?.ownerName || "ADMIN RCRAFT",
      action: `Menyimpan ${product.name} (Rp ${sellingPrice.toLocaleString("id-ID")}) ke Katalog`,
      module: "Katalog",
    });

    return {
      entry: getCatalog().find((c) => c.id === id),
      catalog: getCatalog(),
      logs: getLogs(50),
    };
  }

  function deleteCatalogItem(id) {
    db.prepare("DELETE FROM product_catalog WHERE id = ?").run(id);
    return getCatalog();
  }

  function resetToDefault() {
    const seed = createDefaultState();
    const now = new Date().toISOString();
    const { activityLogs, ...coreState } = seed;
    db.prepare("DELETE FROM app_state WHERE id = 'primary'").run();
    db.prepare("DELETE FROM activity_logs").run();
    db.prepare("INSERT INTO app_state (id, state_json, updated_at) VALUES (?, ?, ?)").run(
      "primary",
      JSON.stringify(coreState),
      now
    );
    const insertLog = db.prepare(
      "INSERT INTO activity_logs (id, timestamp, actor, action, module) VALUES (?, ?, ?, ?, ?)"
    );
    for (const log of activityLogs || []) {
      insertLog.run(log.id, log.timestamp || now, log.actor, log.action, log.module);
    }
    addLog({
      actor: coreState.business?.ownerName || "ADMIN RCRAFT",
      action: "Memuat ulang data awal Tas Tutup Botol Upcycled",
      module: "Sistem",
    });
    return getState();
  }

  function close() {
    db.close();
  }

  return {
    getState,
    saveState,
    getLogs,
    addLog,
    clearLogs,
    getCatalog,
    saveCatalogSnapshot,
    deleteCatalogItem,
    resetToDefault,
    close,
  };
}
