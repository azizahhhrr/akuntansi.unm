import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDatabase, DEFAULT_DB_PATH } from "./db.mjs";
import { calculatePortfolio } from "../src/calculator.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_ROOT = path.resolve(__dirname, "..");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".csv": "text/csv; charset=utf-8",
};

const STAGE_POOL_MAP = {
  stage1: "pool-pencucian",
  stage2: "pool-pelubangan",
  stage3: "pool-penyambungan",
  stage4: "pool-finishing",
};

const STAGE_LABEL_MAP = {
  stage1: "Tutup botol + pencucian",
  stage2: "Pelubangan tutup botol",
  stage3: "Penyambungan",
  stage4: "Finishing",
  pricing: "Penentuan Harga Jual",
};

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(Object.assign(new Error("Payload melebihi batas ukuran maksimum."), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) return resolve({});
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw.trim() ? JSON.parse(raw) : {});
      } catch {
        reject(Object.assign(new Error("Format JSON tidak valid."), { statusCode: 400 }));
      }
    });
    req.on("error", reject);
  });
}

function serveStaticFile(reqPath, res) {
  const cleanPath = reqPath === "/" ? "/index.html" : reqPath;
  const resolved = path.resolve(PUBLIC_ROOT, `.${cleanPath}`);
  if (!resolved.startsWith(PUBLIC_ROOT) || resolved.includes(`${path.sep}backend${path.sep}`)) {
    sendJson(res, 403, { error: "Akses ditolak." });
    return;
  }

  fs.stat(resolved, (err, stats) => {
    if (err || !stats.isFile()) {
      sendJson(res, 404, { error: "Berkas tidak ditemukan." });
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    const mime = MIME_TYPES[ext] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": mime });
    fs.createReadStream(resolved).pipe(res);
  });
}

export function createServerApp(db = createDatabase(DEFAULT_DB_PATH)) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = decodeURIComponent(url.pathname);
    const method = (req.method || "GET").toUpperCase();

    if (method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      });
      res.end();
      return;
    }

    try {
      // Health check
      if (method === "GET" && pathname === "/api/health") {
        sendJson(res, 200, {
          status: "ok",
          service: "rcraft-abc-backend",
          database: "sqlite",
          timestamp: new Date().toISOString(),
        });
        return;
      }

      // Full state + calculations + catalog
      if (method === "GET" && pathname === "/api/state") {
        const state = db.getState();
        const calculated = calculatePortfolio(state);
        const catalog = db.getCatalog();
        sendJson(res, 200, {
          state,
          calculated,
          catalog,
          serverTime: new Date().toISOString(),
        });
        return;
      }

      // Replace/update full state
      if (method === "PUT" && pathname === "/api/state") {
        const body = await readJsonBody(req);
        const incomingState = body.state || body;
        const saved = db.saveState(incomingState);
        if (body.logAction) {
          db.addLog({
            actor: saved.business?.ownerName || "ADMIN RCRAFT",
            action: body.logAction,
            module: body.logModule || "Sistem",
          });
        }
        const finalState = db.getState();
        const calculated = calculatePortfolio(finalState);
        sendJson(res, 200, { ok: true, state: finalState, calculated });
        return;
      }

      // Save specific stage (stage1..stage4, pricing)
      if (method === "PATCH" && pathname.startsWith("/api/stages/")) {
        const stageId = pathname.slice("/api/stages/".length);
        if (!STAGE_LABEL_MAP[stageId]) {
          sendJson(res, 404, { error: `Tahap '${stageId}' tidak dikenal.` });
          return;
        }
        const body = await readJsonBody(req);
        const current = db.getState();
        if (body.state) {
          db.saveState(body.state);
        } else {
          const activeProd =
            current.products.find((p) => p.id === current.activeProductId) || current.products[0];
          const poolId = STAGE_POOL_MAP[stageId];
          if (poolId && Array.isArray(body.materials)) {
            activeProd.materials = [
              ...activeProd.materials.filter((m) => m.poolId !== poolId),
              ...body.materials.map((m) => ({ ...m, poolId })),
            ];
          }
          if (poolId && Array.isArray(body.overheads)) {
            activeProd.overheads = [
              ...activeProd.overheads.filter((o) => o.poolId !== poolId),
              ...body.overheads.map((o) => ({ ...o, poolId })),
            ];
          }
          if (poolId && Array.isArray(body.labor)) {
            activeProd.labor = [
              ...activeProd.labor.filter((l) => l.poolId !== poolId),
              ...body.labor.map((l) => ({ ...l, poolId })),
            ];
          }
          if (stageId === "pricing") {
            if (body.pricing) activeProd.pricing = { ...activeProd.pricing, ...body.pricing };
            if (body.profitPlan) activeProd.profitPlan = { ...activeProd.profitPlan, ...body.profitPlan };
            if (typeof body.monthlySoldUnits === "number") {
              activeProd.monthlySoldUnits = body.monthlySoldUnits;
            }
          }
          db.saveState(current);
        }

        const latest = db.getState();
        db.addLog({
          actor: latest.business?.ownerName || "ADMIN RCRAFT",
          action: body.logAction || `Menyimpan data ${STAGE_LABEL_MAP[stageId]}`,
          module: STAGE_LABEL_MAP[stageId],
        });

        const refreshed = db.getState();
        const calculated = calculatePortfolio(refreshed);
        sendJson(res, 200, { ok: true, stageId, state: refreshed, calculated });
        return;
      }

      // Stateless / stateful calculate endpoint
      if (method === "POST" && pathname === "/api/calculate") {
        const body = await readJsonBody(req);
        const targetState = body && Array.isArray(body.products) ? body : db.getState();
        const calculated = calculatePortfolio(targetState);
        sendJson(res, 200, { ok: true, calculated });
        return;
      }

      // Logs
      if (method === "GET" && pathname === "/api/logs") {
        sendJson(res, 200, { logs: db.getLogs(50) });
        return;
      }
      if (method === "POST" && pathname === "/api/logs") {
        const body = await readJsonBody(req);
        const entry = db.addLog(body);
        sendJson(res, 201, { ok: true, entry, logs: db.getLogs(50) });
        return;
      }
      if (method === "DELETE" && pathname === "/api/logs") {
        db.clearLogs();
        sendJson(res, 200, { ok: true, logs: [] });
        return;
      }

      // Catalog
      if (method === "GET" && pathname === "/api/catalog") {
        sendJson(res, 200, { catalog: db.getCatalog() });
        return;
      }
      if (method === "POST" && pathname === "/api/catalog") {
        const body = await readJsonBody(req);
        if (body.state) {
          db.saveState(body.state);
        }
        const result = db.saveCatalogSnapshot(body.productId);
        sendJson(res, 201, { ok: true, ...result });
        return;
      }
      if (method === "DELETE" && pathname.startsWith("/api/catalog/")) {
        const id = pathname.slice("/api/catalog/".length);
        const catalog = db.deleteCatalogItem(id);
        sendJson(res, 200, { ok: true, catalog });
        return;
      }

      // Reset seed
      if (method === "POST" && pathname === "/api/reset") {
        const state = db.resetToDefault();
        const calculated = calculatePortfolio(state);
        sendJson(res, 200, { ok: true, state, calculated });
        return;
      }

      // CSV Export
      if (method === "GET" && pathname === "/api/export/csv") {
        const state = db.getState();
        const portfolio = calculatePortfolio(state);
        const { product, calc } = portfolio.activeEntry;
        const lines = [
          "Produk,Tahap,Komponen,Biaya Per Unit (Rp),Simulasi Bulanan (Rp)",
          ...calc.profitPlan.stageBreakdown.map(
            (s) =>
              `"${product.name}","Tahap ${s.stepNumber}: ${s.name}","HPP Tahap",${s.costPerUnit},${s.simulatedTotal}`
          ),
          `"${product.name}","Total HPP (ABC)","Akumulasi 4 Tahap",${calc.abc.totalPerUnitRounded},${calc.profitPlan.monthlyHppTotal}`,
          `"${product.name}","Harga Jual","Rekomendasi (${product.pricing.pricingModel})",${calc.pricing.activeSellingPrice},${calc.profitPlan.monthlyRevenue}`,
          `"${product.name}","Laba Bersih","Simulasi ${calc.soldUnits} ${product.unitName}/bln",${Math.round(calc.pricing.activeNetProfitPerUnit)},${Math.round(calc.profitPlan.monthlyNetProfit)}`,
        ];
        res.writeHead(200, {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="rcraft-hpp-${product.sku || "produk"}.csv"`,
        });
        res.end(lines.join("\n"));
        return;
      }

      // Static files fallback
      if (method === "GET" && !pathname.startsWith("/api/")) {
        serveStaticFile(pathname, res);
        return;
      }

      sendJson(res, 404, { error: "Endpoint tidak ditemukan." });
    } catch (err) {
      const code = err?.statusCode || 500;
      sendJson(res, code, { error: err?.message || "Terjadi kesalahan server." });
    }
  });

  return server;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT || 8080);
  const host = process.env.HOST || "127.0.0.1";
  const db = createDatabase(DEFAULT_DB_PATH);
  const server = createServerApp(db);
  server.listen(port, host, () => {
    console.log(`RCRAFT UMKM ABC Backend & UI berjalan di http://${host}:${port}`);
    console.log(`SQLite Database: ${DEFAULT_DB_PATH}`);
  });
}
