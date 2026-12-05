/**
 * Frontend API client untuk backend RCRAFT (SQLite + REST API).
 * Jatuh ke localStorage secara aman jika dibuka tanpa server.
 */

const JSON_HEADERS = { "Content-Type": "application/json" };

async function requestJson(url, options = {}) {
  const res = await fetch(url, {
    headers: JSON_HEADERS,
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data;
}

export async function fetchInitialState() {
  return requestJson("/api/state", { method: "GET" });
}

export async function saveFullState(state, logAction = null, logModule = "Sistem") {
  return requestJson("/api/state", {
    method: "PUT",
    body: JSON.stringify({ state, logAction, logModule }),
  });
}

export async function saveStageState(stageId, state, logAction = null) {
  return requestJson(`/api/stages/${encodeURIComponent(stageId)}`, {
    method: "PATCH",
    body: JSON.stringify({ state, logAction }),
  });
}

export async function saveCatalogSnapshot(productId, state) {
  return requestJson("/api/catalog", {
    method: "POST",
    body: JSON.stringify({ productId, state }),
  });
}

export async function deleteCatalogSnapshot(id) {
  return requestJson(`/api/catalog/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function clearBackendLogs() {
  return requestJson("/api/logs", { method: "DELETE" });
}

export async function resetBackendState() {
  return requestJson("/api/reset", { method: "POST" });
}
