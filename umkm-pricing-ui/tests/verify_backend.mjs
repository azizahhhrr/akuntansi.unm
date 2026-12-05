import assert from "node:assert/strict";
import { createDatabase } from "../backend/db.mjs";
import { createServerApp } from "../backend/server.mjs";

const db = createDatabase(":memory:");
const server = createServerApp(db);

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

try {
  // 1. Health check
  const healthRes = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.status, "ok");
  assert.equal(health.database, "sqlite");

  // 2. Initial state & server-side calculation
  const stateRes = await fetch(`${baseUrl}/api/state`);
  assert.equal(stateRes.status, 200);
  const stateData = await stateRes.json();
  assert.equal(stateData.calculated.activeEntry.calc.abc.totalPerUnitRounded, 61303);
  assert.equal(stateData.calculated.activeEntry.calc.pricing.activeSellingPrice, 73600);

  // 3. Stage 1 update via PATCH /api/stages/stage1
  const updatedState = structuredClone(stateData.state);
  const tutupBotol = updatedState.products[0].materials.find((m) => m.id === "mat-tutup-botol");
  tutupBotol.purchasePrice = 2000;

  const patchRes = await fetch(`${baseUrl}/api/stages/stage1`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ state: updatedState, logAction: "Ubah harga tutup botol jadi Rp 2.000" }),
  });
  assert.equal(patchRes.status, 200);
  const patchData = await patchRes.json();
  assert.equal(patchData.calculated.activeEntry.calc.abc.totalPerUnitRounded, 61803);

  // 4. Verify persistence across fresh GET /api/state
  const stateAfterRes = await fetch(`${baseUrl}/api/state`);
  const stateAfter = await stateAfterRes.json();
  assert.equal(stateAfter.calculated.activeEntry.calc.abc.totalPerUnitRounded, 61803);
  assert.ok(stateAfter.state.activityLogs.some((l) => l.action.includes("Rp 2.000")));

  // 5. Catalog snapshot save & delete
  const catPostRes = await fetch(`${baseUrl}/api/catalog`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productId: "prod-tas-tutup-botol" }),
  });
  assert.equal(catPostRes.status, 201);
  const catPost = await catPostRes.json();
  assert.equal(catPost.catalog.length, 1);
  assert.equal(catPost.catalog[0].hppAbc, 61803);

  const catDelRes = await fetch(`${baseUrl}/api/catalog/${catPost.catalog[0].id}`, {
    method: "DELETE",
  });
  assert.equal(catDelRes.status, 200);
  const catDel = await catDelRes.json();
  assert.equal(catDel.catalog.length, 0);

  // 6. Reset back to default seed
  const resetRes = await fetch(`${baseUrl}/api/reset`, { method: "POST" });
  assert.equal(resetRes.status, 200);
  const resetData = await resetRes.json();
  assert.equal(resetData.calculated.activeEntry.calc.abc.totalPerUnitRounded, 61303);

  // 7. Static HTML serving check & backend directory protection
  const htmlRes = await fetch(`${baseUrl}/`);
  assert.equal(htmlRes.status, 200);
  const html = await htmlRes.text();
  assert.ok(html.includes("RCRAFT"));

  const forbiddenRes = await fetch(`${baseUrl}/backend/db.mjs`);
  assert.equal(forbiddenRes.status, 403);

  console.log("All RCRAFT backend SQLite & REST API tests passed!");
} finally {
  server.close();
  db.close();
}
