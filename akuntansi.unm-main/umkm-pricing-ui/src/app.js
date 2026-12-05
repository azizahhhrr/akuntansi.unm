import { createDefaultState } from "./data.js";
import { calculatePortfolio, safeNumber } from "./calculator.js";
import {
  clearBackendLogs,
  deleteCatalogSnapshot,
  fetchInitialState,
  resetBackendState,
  saveCatalogSnapshot,
  saveFullState,
  saveStageState,
} from "./api.js";

const STORAGE_KEY = "rcraft_abc_v4_fallback";

let state = loadFallbackState();
let catalogItems = [];
let activeRoute = "stage1"; // stage1 | stage2 | stage3 | stage4 | pricing
let drawerMode = null; // null | 'log' | 'catalog'
let backendConnected = false;
let autoSaveTimer = null;

function loadFallbackState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.products) && Array.isArray(parsed?.costPools)) {
        parsed.products.forEach((p) => {
          if (p.pricing) p.pricing.channelFeePercent = 0;
        });
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return createDefaultState();
}

function persistLocalFallback() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

function setBackendIndicator(connected) {
  backendConnected = connected;
  const dot = document.getElementById("backend-sync-dot");
  if (!dot) return;
  dot.className = connected
    ? "w-2 h-2 rounded-full bg-emerald-500 shrink-0"
    : "w-2 h-2 rounded-full bg-amber-400 shrink-0";
  dot.title = connected
    ? "Tersinkronisasi dengan Backend SQLite"
    : "Mode Lokal (Backend tidak terhubung)";
}

function scheduleAutoSave() {
  persistLocalFallback();
  clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(async () => {
    try {
      const res = await saveFullState(state);
      if (res?.state) {
        state.activityLogs = res.state.activityLogs || state.activityLogs;
        updateBadges();
      }
      setBackendIndicator(true);
    } catch {
      setBackendIndicator(false);
    }
  }, 350);
}

async function persistStageAction(stageId, toastMsg, logAction) {
  persistLocalFallback();
  try {
    const res = await saveStageState(stageId, state, logAction);
    if (res?.state) {
      state = res.state;
      persistLocalFallback();
    }
    setBackendIndicator(true);
    render();
    showToast(toastMsg);
  } catch {
    setBackendIndicator(false);
    logLocalActivity(logAction, stageId);
    render();
    showToast(`${toastMsg} (Lokal)`);
  }
}

function logLocalActivity(action, moduleName = "Sistem") {
  if (!Array.isArray(state.activityLogs)) state.activityLogs = [];
  state.activityLogs.unshift({
    id: uid("log"),
    timestamp: new Date().toISOString(),
    actor: state.business?.ownerName || "ADMIN RCRAFT",
    action,
    module: moduleName,
  });
  state.activityLogs = state.activityLogs.slice(0, 50);
  persistLocalFallback();
  updateBadges();
}

function updateBadges() {
  const logBadge = document.getElementById("log-count-badge");
  if (logBadge) logBadge.textContent = String(state.activityLogs?.length || 0);
  const catBadge = document.getElementById("catalog-count-badge");
  if (catBadge) catBadge.textContent = String(catalogItems.length);
}

function esc(val) {
  return String(val ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function rp(num, decimals = 0) {
  const n = Number(num) || 0;
  const abs = Math.abs(n);
  const formatted = abs.toLocaleString("id-ID", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return n < 0 ? `-Rp ${formatted}` : `Rp ${formatted}`;
}

function rpCompact(num) {
  const n = Math.round(Number(num) || 0);
  const abs = Math.abs(n);
  const formatted = abs.toLocaleString("id-ID");
  return n < 0 ? `-Rp ${formatted}` : `Rp ${formatted}`;
}

function fmt(num, decimals = 2) {
  return (Number(num) || 0).toLocaleString("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  });
}

function uid(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function showToast(msg) {
  const el = document.getElementById("app-toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.add("hidden"), 2600);
}

function getActiveProduct() {
  return (
    state.products.find((p) => p.id === state.activeProductId) ||
    state.products[0]
  );
}

/* ---------------- REALTIME CLOCK ---------------- */
function startRealtimeCalendar() {
  const dateEl = document.getElementById("cal-date-text");
  const timeEl = document.getElementById("cal-time-text");
  const mobileTimeEl = document.getElementById("mobile-header-time");
  const update = () => {
    const now = new Date();
    if (dateEl) {
      dateEl.textContent = now.toLocaleDateString("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      });
    }
    const h = String(now.getHours()).padStart(2, "0");
    const m = String(now.getMinutes()).padStart(2, "0");
    const s = String(now.getSeconds()).padStart(2, "0");
    if (timeEl) {
      timeEl.textContent = `(${h}.${m}.${s} Real-time)`;
    }
    if (mobileTimeEl) {
      const shortDate = now.toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
      });
      mobileTimeEl.textContent = `${shortDate} • ${h}.${m}`;
    }
  };
  update();
  setInterval(update, 1000);
}

function renderMobileStepActions(prevRoute, nextRoute, nextLabel) {
  return `
    <div class="lg:hidden grid ${prevRoute && nextRoute ? "grid-cols-2" : "grid-cols-1"} gap-2.5 pt-1">
      ${prevRoute
      ? `<button type="button" data-route-jump="${prevRoute}" class="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-[0.99]">
               <span>&larr; Sebelumnya</span>
             </button>`
      : ""
    }
      ${nextRoute
      ? `<button type="button" data-route-jump="${nextRoute}" class="px-3.5 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-brand-primary text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.99]">
               <span>${nextLabel || "Tahap Berikutnya"} &rarr;</span>
             </button>`
      : ""
    }
    </div>
  `;
}

function renderMobileStageStrip(portfolio) {
  const strip = document.getElementById("mobile-stage-strip");
  if (!strip) return;
  const { product, calc } = portfolio.activeEntry;
  const stages = [
    { id: "stage1", num: 1, label: "Pencucian" },
    { id: "stage2", num: 2, label: "Pelubangan" },
    { id: "stage3", num: 3, label: "Penyambungan" },
    { id: "stage4", num: 4, label: "Finishing" },
    { id: "pricing", num: 5, label: "Harga Jual" },
  ];
  const currentIdx = Math.max(1, stages.findIndex((s) => s.id === activeRoute) + 1);

  strip.innerHTML = `
    <div class="flex items-center justify-between gap-2 text-[11px]">
      <div class="flex items-center gap-1.5 min-w-0">
        <span class="px-1.5 py-0.5 rounded bg-emerald-100 text-brand-primary font-bold shrink-0">Tahap ${currentIdx}/5</span>
        <span class="font-semibold text-slate-700 truncate">${esc(product.name)}</span>
      </div>
      <button
        type="button"
        data-route-jump="pricing"
        class="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#046A38] text-white font-bold text-[10.5px] shadow-2xs"
      >
        <span>HPP ${rpCompact(calc.abc.totalPerUnitRounded)}</span>
        <span class="opacity-60">&bull;</span>
        <span>${rpCompact(calc.pricing.activeSellingPrice)}</span>
      </button>
    </div>

    <div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
      ${stages
      .map((st) => {
        const active = st.id === activeRoute;
        return `
          <button
            type="button"
            data-route-jump="${st.id}"
            class="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold border transition-colors ${active
            ? "bg-[#046A38] text-white border-[#046A38] shadow-2xs"
            : "bg-slate-50 text-slate-600 border-slate-200/80 hover:bg-slate-100"
          }"
          >
            <span>${st.num}. ${st.label}</span>
          </button>
        `;
      })
      .join("")}
    </div>
  `;
}

/* ---------------- STAGE 1: PENCUCIAN ---------------- */
function renderStage1(portfolio) {
  const { product, calc } = portfolio.activeEntry;
  const unit = esc(product.unitName || "tas");
  const poolId = "pool-pencucian";

  const materials = calc.traditional.materialRows.filter((m) => m.poolId === poolId);
  const overheads = calc.traditional.overheadRows.filter((o) => o.poolId === poolId);

  const matSubtotal = materials.reduce((s, m) => s + m.exactCost, 0);
  const ovhSubtotal = overheads.reduce((s, o) => s + o.computedCostPerUnit, 0);

  return `
    <div class="p-4 sm:p-6 lg:p-8 max-w-5xl w-full mx-auto space-y-5">
      <!-- Breadcrumb & Header with Stage Asset -->
      <div class="flex items-center gap-4">
        <img src="./assets/stage-pencucian.svg" alt="Ikon Pencucian" class="w-12 h-12 shrink-0 rounded-2xl shadow-2xs" />
        <div class="space-y-0.5 min-w-0">
          <div class="flex items-center gap-1.5 text-xs font-medium text-slate-400">
            <span>RCRAFT</span>
            <span>&rsaquo;</span>
            <span class="text-slate-700 font-semibold">Pencucian</span>
          </div>
          <h1 class="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">Pencucian</h1>
          <p class="text-xs sm:text-sm text-slate-500">Input Bahan Baku (Tutup Botol Bekas) &amp; Biaya Produksi Air</p>
        </div>
      </div>

      <!-- Card 1: Komponen Biaya -->
      <section class="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-5">
        <div class="flex items-center justify-between gap-3">
          <h2 class="text-base font-bold text-slate-900 flex items-center gap-2">
            <span class="w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center text-sm" aria-hidden="true">🧴</span>
            <span>Komponen Biaya</span>
          </h2>
          <button
            type="button"
            data-add-stage-mat="${poolId}"
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-brand-primary bg-white border border-emerald-200 rounded-xl hover:bg-emerald-50 transition-colors"
          >
            <span>+ Tambah Input</span>
          </button>
        </div>

        <div class="space-y-4">
          ${materials
      .map(
        (m, idx) => `
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1.5">Bahan Baku</label>
                <input
                  type="text"
                  class="rcraft-input w-full text-sm font-medium text-slate-800 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5"
                  data-mat-id="${esc(m.id)}"
                  data-field="name"
                  data-focus-key="s1-mat-name-${esc(m.id)}"
                  value="${esc(m.name)}"
                />
              </div>
              <div class="flex items-end gap-2">
                <div class="flex-1">
                  <label class="block text-xs font-medium text-slate-500 mb-1.5">Harga</label>
                  <div class="flex items-center border border-slate-200 rounded-xl bg-white overflow-hidden focus-within:border-brand-primary focus-within:ring-2 focus-within:ring-emerald-600/10">
                    <span class="px-3 py-2.5 text-xs font-medium text-slate-400 select-none">Rp</span>
                    <input
                      type="text"
                      inputmode="decimal"
                      autocomplete="off"
                      min="0"
                      class="w-full text-sm font-semibold text-slate-800 border-0 bg-transparent py-2.5 pr-3.5 pl-0 focus:ring-0"
                      data-mat-id="${esc(m.id)}"
                      data-field="purchasePrice"
                      data-focus-key="s1-mat-price-${esc(m.id)}"
                      value="${m.purchasePrice}"
                    />
                  </div>
                </div>
                ${materials.length > 1 || idx > 0
            ? `<button type="button" data-del-mat="${esc(m.id)}" title="Hapus baris" class="mb-1 p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors">&times;</button>`
            : ""
          }
              </div>
            </div>
          `
      )
      .join("")}
        </div>

        <div class="flex justify-end pt-1">
          <div class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-50/80 border border-emerald-100 text-xs">
            <span class="text-slate-600">Subtotal Bahan Baku Langsung:</span>
            <strong class="font-bold text-brand-primary">${rpCompact(matSubtotal)} / ${unit}</strong>
          </div>
        </div>
      </section>

      <!-- Card 2: Biaya Produksi (BOP Air) -->
      <section class="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 class="text-base font-bold text-slate-900 flex items-center gap-2">
            <span class="w-7 h-7 rounded-lg bg-sky-50 border border-sky-100 flex items-center justify-center text-sm" aria-hidden="true">💧</span>
            <span>Biaya Produksi</span>
          </h2>
          <div class="flex items-center gap-2">
            <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200/70 text-[11px] font-semibold text-brand-primary">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              Auto Synced
            </span>
            <button
              type="button"
              data-add-stage-ovh="${poolId}"
              data-ovh-cat="water"
              class="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-brand-primary bg-white border border-emerald-200 rounded-xl hover:bg-emerald-50 transition-colors"
            >
              <span>+ Tambah Input</span>
            </button>
          </div>
        </div>

        <div class="space-y-5">
          ${overheads
      .map(
        (o, idx) => `
            <div class="space-y-4 ${idx > 0 ? "pt-4 border-t border-slate-100" : ""}">
              <div class="flex items-end gap-2">
                <div class="flex-1">
                  <label class="block text-xs font-medium text-slate-500 mb-1.5">Nama Aktivitas / Proses</label>
                  <input
                    type="text"
                    class="rcraft-input w-full text-sm font-medium text-slate-800 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5"
                    data-ovh-id="${esc(o.id)}"
                    data-field="name"
                    data-focus-key="s1-ovh-name-${esc(o.id)}"
                    value="${esc(o.name)}"
                  />
                </div>
                ${overheads.length > 1 || idx > 0
            ? `<button type="button" data-del-ovh="${esc(o.id)}" title="Hapus aktivitas" class="mb-1 p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors">&times;</button>`
            : ""
          }
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label class="block text-xs font-medium text-slate-500 mb-1.5">Penggunaan Air / ${unit}</label>
                  <input
                    type="text"
                    inputmode="decimal"
                    autocomplete="off"
                    min="0"
                    class="rcraft-input w-full text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5"
                    data-ovh-id="${esc(o.id)}"
                    data-field="usageVolume"
                    data-focus-key="s1-ovh-vol-${esc(o.id)}"
                    value="${o.usageVolume ?? 20}"
                  />
                </div>
                <div>
                  <label class="block text-xs font-medium text-slate-500 mb-1.5">Satuan</label>
                  <input
                    type="text"
                    class="rcraft-input w-full text-sm font-medium text-slate-800 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5"
                    data-ovh-id="${esc(o.id)}"
                    data-field="unitLabel"
                    data-focus-key="s1-ovh-unit-${esc(o.id)}"
                    value="${esc(o.unitLabel || "liter")}"
                  />
                </div>
              </div>

              <div>
                <label class="block text-xs font-medium text-slate-500 mb-1.5">Tagihan / Biaya per Bulan (Rp)</label>
                <div class="flex items-center border border-slate-200 rounded-xl bg-white overflow-hidden focus-within:border-brand-primary focus-within:ring-2 focus-within:ring-emerald-600/10">
                  <span class="px-3 py-2.5 text-xs font-medium text-slate-400 select-none">Rp</span>
                  <input
                    type="text"
                    inputmode="decimal"
                    autocomplete="off"
                    min="0"
                    class="w-full text-sm font-semibold text-slate-800 border-0 bg-transparent py-2.5 pr-3.5 pl-0 focus:ring-0"
                    data-ovh-id="${esc(o.id)}"
                    data-field="monthlyBill"
                    data-focus-key="s1-ovh-bill-${esc(o.id)}"
                    value="${o.monthlyBill}"
                  />
                </div>
              </div>
            </div>
          `
      )
      .join("")}
        </div>

        <div class="flex justify-end pt-1">
          <div class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-50/80 border border-emerald-100 text-xs">
            <span class="text-slate-600">Biaya BOP Air:</span>
            <strong class="font-bold text-brand-primary">${rpCompact(ovhSubtotal)} / ${unit}</strong>
          </div>
        </div>
      </section>

      <div class="flex flex-col sm:flex-row sm:justify-end gap-2.5">
        <button
          type="button"
          data-save-stage="stage1"
          class="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 sm:py-2.5 rounded-xl bg-[#046A38] hover:bg-[#055830] text-white text-xs font-bold shadow-sm transition-colors"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M5 13l4 4L19 7"></path>
          </svg>
          <span>Simpan Data</span>
        </button>
      </div>
      ${renderMobileStepActions(null, "stage2", "Tahap 2: Pelubangan")}
    </div>
  `;
}

/* ---------------- STAGE 2: PELUBANGAN TUTUP BOTOL ---------------- */
function renderStage2(portfolio) {
  const { calc } = portfolio.activeEntry;
  const poolId = "pool-pelubangan";
  const overheads = calc.traditional.overheadRows.filter((o) => o.poolId === poolId);

  return `
    <div class="p-4 sm:p-6 lg:p-8 max-w-5xl w-full mx-auto space-y-5">
      <!-- Breadcrumb & Header with Stage Asset -->
      <div class="flex items-center gap-4">
        <img src="./assets/stage-pelubangan.svg" alt="Ikon Pelubangan Tutup Botol" class="w-12 h-12 shrink-0 rounded-2xl shadow-2xs" />
        <div class="space-y-0.5 min-w-0">
          <div class="flex items-center gap-1.5 text-xs font-medium text-slate-400">
            <span>RCRAFT</span>
            <span>&rsaquo;</span>
            <span class="text-slate-700 font-semibold">Pelubangan Tutup Botol</span>
          </div>
          <h1 class="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">Pelubangan Tutup Botol</h1>
          <p class="text-xs sm:text-sm text-slate-500">Input Biaya Overhead Pabrik (BOP) &mdash; Listrik</p>
        </div>
      </div>

      <!-- Main Card -->
      <section class="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-5">
        <div class="flex justify-end">
          <button
            type="button"
            data-add-stage-ovh="${poolId}"
            data-ovh-cat="electricity"
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-brand-primary bg-white border border-slate-200 rounded-xl hover:bg-emerald-50 hover:border-emerald-200 transition-colors"
          >
            <span>+ Tambah Input</span>
          </button>
        </div>

        <div class="space-y-6">
          ${overheads
      .map((o, idx) => {
        const kwh = o.computedKwh || 0;
        const costPerUnit = Math.round(o.computedCostPerUnit || 0);
        return `
              <div class="space-y-4 ${idx > 0 ? "pt-6 border-t border-slate-100" : ""}">
                <div class="flex items-end gap-2">
                  <div class="flex-1">
                    <label class="block text-xs font-medium text-slate-500 mb-1.5">Nama Aktivitas/Proses</label>
                    <input
                      type="text"
                      class="rcraft-input w-full text-sm font-medium text-slate-800 bg-slate-50/70 border border-slate-200 rounded-xl px-3.5 py-2.5"
                      data-ovh-id="${esc(o.id)}"
                      data-field="name"
                      data-focus-key="s2-ovh-name-${esc(o.id)}"
                      value="${esc(o.name)}"
                    />
                  </div>
                  ${overheads.length > 1 || idx > 0
            ? `<button type="button" data-del-ovh="${esc(o.id)}" title="Hapus input listrik" class="mb-1 p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors">&times;</button>`
            : ""
          }
                </div>

                <div>
                  <label class="block text-xs font-medium text-slate-500 mb-1.5">Daya Listrik (Watt)</label>
                  <div class="flex items-stretch border border-slate-200 rounded-xl bg-white overflow-hidden focus-within:border-brand-primary focus-within:ring-2 focus-within:ring-emerald-600/10">
                    <input
                      type="text"
                      inputmode="decimal"
                      autocomplete="off"
                      min="0"
                      class="w-full text-sm font-semibold text-slate-800 border-0 bg-transparent px-3.5 py-2.5 focus:ring-0"
                      data-ovh-id="${esc(o.id)}"
                      data-field="watt"
                      data-focus-key="s2-ovh-watt-${esc(o.id)}"
                      value="${o.watt}"
                    />
                    <span class="px-3.5 flex items-center text-xs font-semibold text-slate-500 bg-slate-50 border-l border-slate-200 select-none">W</span>
                  </div>
                </div>

                <div>
                  <label class="block text-xs font-medium text-slate-500 mb-1.5">Waktu Pemakaian (Jam)</label>
                  <div class="flex items-stretch border border-slate-200 rounded-xl bg-white overflow-hidden focus-within:border-brand-primary focus-within:ring-2 focus-within:ring-emerald-600/10">
                    <input
                      type="text"
                      inputmode="decimal"
                      autocomplete="off"
                      min="0"
                      class="w-full text-sm font-semibold text-slate-800 border-0 bg-transparent px-3.5 py-2.5 focus:ring-0"
                      data-ovh-id="${esc(o.id)}"
                      data-field="hoursPerUnit"
                      data-focus-key="s2-ovh-hrs-${esc(o.id)}"
                      value="${o.hoursPerUnit}"
                    />
                    <span class="px-3.5 flex items-center text-xs font-semibold text-slate-500 bg-slate-50 border-l border-slate-200 select-none">Jam</span>
                  </div>
                </div>

                <div>
                  <label class="block text-xs font-medium text-slate-500 mb-1.5">Tarif Listrik (Rp / kWh)</label>
                  <div class="flex items-stretch border border-slate-200 rounded-xl bg-white overflow-hidden focus-within:border-brand-primary focus-within:ring-2 focus-within:ring-emerald-600/10">
                    <span class="px-3.5 flex items-center text-xs font-semibold text-slate-500 bg-slate-50 border-r border-slate-200 select-none">Rp</span>
                    <input
                      type="text"
                      inputmode="decimal"
                      autocomplete="off"
                      min="0"
                      class="w-full text-sm font-semibold text-slate-800 border-0 bg-transparent px-3.5 py-2.5 focus:ring-0"
                      data-ovh-id="${esc(o.id)}"
                      data-field="ratePerKwh"
                      data-focus-key="s2-ovh-rate-${esc(o.id)}"
                      value="${o.ratePerKwh}"
                    />
                  </div>
                </div>

                <!-- Ringkasan Perhitungan Otomatis -->
                <div class="bg-slate-50/90 border border-slate-200/80 rounded-xl p-4 space-y-3">
                  <div class="text-[11px] font-bold tracking-wider uppercase text-slate-500">
                    RINGKASAN PERHITUNGAN OTOMATIS
                  </div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div class="bg-white border border-slate-200/70 rounded-xl p-3.5 flex items-center justify-between gap-3">
                      <div>
                        <span class="block text-[11px] font-medium text-slate-500">Konsumsi Listrik</span>
                        <span class="mt-1 block text-base font-bold text-slate-900">${fmt(kwh, 2)} kWh</span>
                      </div>
                      <span class="w-9 h-9 rounded-xl bg-amber-50 border border-amber-100 flex items-center justify-center text-base" aria-hidden="true">🔌</span>
                    </div>
                    <div class="bg-white border border-slate-200/70 rounded-xl p-3.5 flex items-center justify-between gap-3">
                      <div>
                        <span class="block text-[11px] font-medium text-slate-500">Biaya Listrik per Unit</span>
                        <span class="mt-1 block text-base font-bold text-slate-900">${rpCompact(costPerUnit)}</span>
                      </div>
                      <span class="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-center text-base" aria-hidden="true">💡</span>
                    </div>
                  </div>
                </div>
              </div>
              `;
      })
      .join("")}
        </div>

        <div class="flex justify-end pt-2">
          <button
            type="button"
            data-save-stage="stage2"
            class="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 sm:py-2.5 rounded-xl bg-[#046A38] hover:bg-[#055830] text-white text-xs font-bold shadow-sm transition-colors"
          >
            <span>Simpan Data</span>
          </button>
        </div>
      </section>
      ${renderMobileStepActions("stage1", "stage3", "Tahap 3: Penyambungan")}
    </div>
  `;
}

/* ---------------- STAGE 3: PENYAMBUNGAN ---------------- */
function renderStage3(portfolio) {
  const { calc } = portfolio.activeEntry;
  const poolId = "pool-penyambungan";
  const materials = calc.traditional.materialRows.filter((m) => m.poolId === poolId);
  const labors = calc.traditional.laborRows.filter((l) => l.poolId === poolId);
  const totalLaborPerUnit = labors.reduce((s, l) => s + l.costPerUnit, 0);

  return `
    <div class="p-4 sm:p-6 lg:p-8 max-w-5xl w-full mx-auto space-y-5">
      <!-- Breadcrumb & Header with Stage Asset -->
      <div class="flex items-center gap-4">
        <img src="./assets/stage-penyambungan.svg" alt="Ikon Penyambungan" class="w-12 h-12 shrink-0 rounded-2xl shadow-2xs" />
        <div class="space-y-0.5 min-w-0">
          <div class="flex items-center gap-1.5 text-xs font-medium text-slate-400">
            <span>RCRAFT</span>
            <span>&rsaquo;</span>
            <span class="text-slate-700 font-semibold">Penyambungan</span>
          </div>
          <h1 class="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">Penyambungan</h1>
          <p class="text-xs sm:text-sm text-slate-500">Input Biaya Bahan Baku Langsung (Tali Lis) &amp; Tenaga Kerja</p>
        </div>
      </div>

      <!-- Card Gabungan -->
      <section class="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-6">
        <!-- Komponen Biaya -->
        <div class="space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h2 class="text-base font-bold text-slate-900 flex items-center gap-2">
              <span class="w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center text-sm" aria-hidden="true">🧵</span>
              <span>Komponen Biaya</span>
            </h2>
            <div class="flex items-center gap-2">
              <button
                type="button"
                data-add-stage-mat="${poolId}"
                class="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-emerald-50 hover:text-brand-primary hover:border-emerald-200 transition-colors"
              >
                <span>+ Tambah Input</span>
              </button>
              <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200/70 text-[11px] font-semibold text-brand-primary">
                <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                Material Pengikat
              </span>
            </div>
          </div>

          <div class="space-y-4">
            ${materials
      .map(
        (m, idx) => `
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div>
                  <label class="block text-xs font-medium text-slate-500 mb-1.5">Bahan Baku</label>
                  <input
                    type="text"
                    class="rcraft-input w-full text-sm font-medium text-slate-800 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5"
                    data-mat-id="${esc(m.id)}"
                    data-field="name"
                    data-focus-key="s3-mat-name-${esc(m.id)}"
                    value="${esc(m.name)}"
                  />
                </div>
                <div class="flex items-end gap-2">
                  <div class="flex-1">
                    <label class="block text-xs font-medium text-slate-500 mb-1.5">Harga</label>
                    <div class="flex items-stretch border border-slate-200 rounded-xl bg-white overflow-hidden focus-within:border-brand-primary focus-within:ring-2 focus-within:ring-emerald-600/10">
                      <span class="px-3.5 flex items-center text-xs font-semibold text-slate-500 bg-slate-50 border-r border-slate-200 select-none">Rp</span>
                      <input
                        type="text"
                        inputmode="decimal"
                        autocomplete="off"
                        min="0"
                        class="w-full text-sm font-semibold text-slate-800 border-0 bg-transparent px-3.5 py-2.5 text-right focus:ring-0"
                        data-mat-id="${esc(m.id)}"
                        data-field="purchasePrice"
                        data-focus-key="s3-mat-price-${esc(m.id)}"
                        value="${m.purchasePrice}"
                      />
                    </div>
                  </div>
                  ${materials.length > 1 || idx > 0
            ? `<button type="button" data-del-mat="${esc(m.id)}" title="Hapus bahan" class="mb-1 p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors">&times;</button>`
            : ""
          }
                </div>
              </div>
            `
      )
      .join("")}
          </div>
        </div>

        <hr class="border-slate-100" />

        <!-- Biaya Tenaga Kerja -->
        <div class="space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h2 class="text-base font-bold text-slate-900 flex items-center gap-2">
              <span class="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200/80 flex items-center justify-center text-sm" aria-hidden="true">👷</span>
              <span>Biaya Tenaga Kerja</span>
            </h2>
            <div class="flex items-center gap-2">
              <button
                type="button"
                data-add-stage-labor="${poolId}"
                class="inline-flex items-center gap-1.5 px-3 py-1 text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors"
              >
                + Tambah Peran
              </button>
              <span class="inline-flex items-center px-3 py-1 rounded-full bg-slate-100 text-[11px] font-semibold text-slate-600">
                Upah Perakitan
              </span>
            </div>
          </div>

          <div class="space-y-4">
            ${labors
      .map(
        (l, idx) => `
              <div class="space-y-4 ${idx > 0 ? "pt-4 border-t border-slate-100" : ""}">
                <div class="flex items-end gap-2">
                  <div class="flex-1">
                    <label class="block text-xs font-medium text-slate-500 mb-1.5">Bagian / Peran</label>
                    <input
                      type="text"
                      class="rcraft-input w-full text-sm font-medium text-slate-800 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5"
                      data-lab-id="${esc(l.id)}"
                      data-field="name"
                      data-focus-key="s3-lab-name-${esc(l.id)}"
                      value="${esc(l.name)}"
                    />
                  </div>
                  ${labors.length > 1 || idx > 0
            ? `<button type="button" data-del-lab="${esc(l.id)}" title="Hapus tenaga kerja" class="mb-1 p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors">&times;</button>`
            : ""
          }
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label class="block text-xs font-medium text-slate-500 mb-1.5">Jumlah Orang</label>
                    <input
                      type="text"
                      inputmode="decimal"
                      autocomplete="off"
                      min="1"
                      class="rcraft-input w-full text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5"
                      data-lab-id="${esc(l.id)}"
                      data-field="workerCount"
                      data-focus-key="s3-lab-count-${esc(l.id)}"
                      value="${l.workerCount}"
                    />
                  </div>
                  <div>
                    <label class="block text-xs font-medium text-slate-500 mb-1.5">Sistem Bayaran</label>
                    <select
                      class="rcraft-input w-full text-sm font-medium text-slate-800 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5"
                      data-lab-id="${esc(l.id)}"
                      data-field="payType"
                    >
                      <option value="per_product" ${l.payType === "per_product" ? "selected" : ""}>Per Produk</option>
                      <option value="per_hour" ${l.payType === "per_hour" ? "selected" : ""}>Per Jam</option>
                      <option value="per_day" ${l.payType === "per_day" ? "selected" : ""}>Per Hari</option>
                    </select>
                  </div>
                </div>

                ${l.payType !== "per_product"
            ? `
                  <div>
                    <label class="block text-xs font-medium text-slate-500 mb-1.5">
                      Durasi Kerja / Tas (${l.payType === "per_hour" ? "Jam" : "Hari"})
                    </label>
                    <input
                      type="text"
                      inputmode="decimal"
                      autocomplete="off"
                      min="0"
                      class="rcraft-input w-full text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-xl px-3.5 py-2.5"
                      data-lab-id="${esc(l.id)}"
                      data-field="workAmountPerUnit"
                      data-focus-key="s3-lab-amt-${esc(l.id)}"
                      value="${l.workAmountPerUnit}"
                    />
                  </div>
                `
            : ""
          }

                <div>
                  <label class="block text-xs font-medium text-slate-500 mb-1.5">Nominal</label>
                  <div class="flex items-stretch border border-slate-200 rounded-xl bg-white overflow-hidden focus-within:border-brand-primary focus-within:ring-2 focus-within:ring-emerald-600/10">
                    <span class="px-3.5 flex items-center text-xs font-semibold text-slate-500 bg-slate-50 border-r border-slate-200 select-none">Rp</span>
                    <input
                      type="text"
                      inputmode="decimal"
                      autocomplete="off"
                      min="0"
                      class="w-full text-sm font-semibold text-slate-800 border-0 bg-transparent px-3.5 py-2.5 text-right focus:ring-0"
                      data-lab-id="${esc(l.id)}"
                      data-field="rate"
                      data-focus-key="s3-lab-rate-${esc(l.id)}"
                      value="${l.rate}"
                    />
                  </div>
                </div>
              </div>
            `
      )
      .join("")}
          </div>

          <div class="bg-slate-50 border border-slate-200/80 rounded-xl px-4 py-3 flex items-center justify-between text-xs">
            <span class="text-slate-600 font-medium">Total Biaya Tenaga Kerja per Unit:</span>
            <strong class="text-sm font-bold text-slate-900">${rpCompact(totalLaborPerUnit)}</strong>
          </div>
        </div>

        <div class="pt-1">
          <button
            type="button"
            data-save-stage="stage3"
            class="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 sm:py-2.5 rounded-xl bg-[#046A38] hover:bg-[#055830] text-white text-xs font-bold shadow-sm transition-colors"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4"></path>
            </svg>
            <span>Simpan Data</span>
          </button>
        </div>
      </section>
      ${renderMobileStepActions("stage2", "stage4", "Tahap 4: Finishing")}
    </div>
  `;
}

/* ---------------- STAGE 4: FINISHING ---------------- */
function renderStage4(portfolio) {
  const { calc } = portfolio.activeEntry;
  const poolId = "pool-finishing";
  const materials = calc.traditional.materialRows.filter((m) => m.poolId === poolId);
  const totalFinishing = materials.reduce((s, m) => s + m.exactCost, 0);

  const finishingIcon = (name = "") => {
    const lower = name.toLowerCase();
    if (lower.includes("kain")) return "🧶";
    if (lower.includes("pegangan")) return "👜";
    if (lower.includes("resleting")) return "🗜️";
    if (lower.includes("kancing")) return "🔘";
    return "🧩";
  };

  return `
    <div class="p-4 sm:p-6 lg:p-8 max-w-5xl w-full mx-auto space-y-5">
      <!-- Breadcrumb & Header with Stage Asset -->
      <div class="flex items-center gap-4">
        <img src="./assets/stage-finishing.svg" alt="Ikon Finishing Tas" class="w-12 h-12 shrink-0 rounded-2xl shadow-2xs" />
        <div class="space-y-0.5 min-w-0">
          <div class="flex items-center gap-1.5 text-xs font-medium text-slate-400">
            <span>RCRAFT</span>
            <span>&rsaquo;</span>
            <span class="text-slate-700 font-semibold">Finishing</span>
          </div>
          <h1 class="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">Finishing</h1>
          <p class="text-xs sm:text-sm text-slate-500">Input Biaya Bahan Baku Langsung (Kain, Pegangan Tas, Resleting, Kancing)</p>
        </div>
      </div>

      <!-- Main Card -->
      <section class="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h2 class="text-base font-bold text-slate-900 flex items-center gap-2">
            <span class="w-7 h-7 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center text-sm" aria-hidden="true">👜</span>
            <span>Komponen Biaya</span>
          </h2>
          <div class="flex items-center gap-2">
            <button
              type="button"
              data-add-stage-mat="${poolId}"
              class="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-emerald-50 hover:text-brand-primary hover:border-emerald-200 transition-colors"
            >
              <span>+ Tambah Input</span>
            </button>
            <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200/70 text-[11px] font-semibold text-brand-primary">
              <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              Material Finishing
            </span>
          </div>
        </div>

        <div class="space-y-3">
          <div class="hidden sm:grid sm:grid-cols-12 gap-4 px-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <div class="sm:col-span-8">BAHAN BAKU</div>
            <div class="sm:col-span-4 text-right">HARGA</div>
          </div>

          ${materials
      .map(
        (m, idx) => `
            <div class="grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-4 items-center">
              <div class="sm:col-span-8 flex items-center gap-2.5">
                <span class="w-9 h-9 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-center text-base shrink-0" aria-hidden="true">${finishingIcon(m.name)}</span>
                <input
                  type="text"
                  aria-label="Nama Bahan Baku"
                  class="rcraft-input w-full text-sm font-medium text-slate-800 bg-slate-50/70 border border-slate-200 rounded-xl px-3.5 py-2.5"
                  data-mat-id="${esc(m.id)}"
                  data-field="name"
                  data-focus-key="s4-mat-name-${esc(m.id)}"
                  value="${esc(m.name)}"
                />
              </div>
              <div class="sm:col-span-4 flex items-center gap-2">
                <div class="flex-1 flex items-stretch border border-slate-200 rounded-xl bg-white overflow-hidden focus-within:border-brand-primary focus-within:ring-2 focus-within:ring-emerald-600/10">
                  <span class="px-3 flex items-center text-xs font-semibold text-slate-500 bg-slate-50 border-r border-slate-200 select-none">Rp</span>
                  <input
                    type="text"
                    inputmode="decimal"
                    autocomplete="off"
                    min="0"
                    aria-label="Harga ${esc(m.name)}"
                    class="w-full text-sm font-semibold text-slate-800 border-0 bg-transparent px-3 py-2.5 text-right focus:ring-0"
                    data-mat-id="${esc(m.id)}"
                    data-field="purchasePrice"
                    data-focus-key="s4-mat-price-${esc(m.id)}"
                    value="${m.purchasePrice}"
                  />
                </div>
                ${materials.length > 1 || idx > 0
            ? `<button type="button" data-del-mat="${esc(m.id)}" title="Hapus komponen" class="p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors">&times;</button>`
            : ""
          }
              </div>
            </div>
          `
      )
      .join("")}
        </div>

        <div class="bg-slate-50 border border-slate-200/80 rounded-xl px-4 py-3.5 flex items-center justify-between">
          <span class="text-xs sm:text-sm font-medium text-slate-600">Total Biaya Bahan Baku Finishing per Unit:</span>
          <strong class="text-base sm:text-lg font-bold text-slate-900">${rpCompact(totalFinishing)}</strong>
        </div>

        <div class="flex justify-end pt-1">
          <button
            type="button"
            data-save-stage="stage4"
            class="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 sm:py-2.5 rounded-xl bg-[#046A38] hover:bg-[#055830] text-white text-xs font-bold shadow-sm transition-colors"
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4"></path>
            </svg>
            <span>Simpan Data</span>
          </button>
        </div>
      </section>
      ${renderMobileStepActions("stage3", "pricing", "Penentuan Harga Jual")}
    </div>
  `;
}

/* ---------------- STAGE 5: PENENTUAN HARGA JUAL ---------------- */
function renderPricingPage(portfolio) {
  const { product, calc } = portfolio.activeEntry;
  const unit = esc(product.unitName || "tas");
  const isCostPlus = product.pricing.pricingModel !== "value_based";
  const marginPctInput = Math.min(100, Math.max(0, safeNumber(product.pricing.marginPercent, 20)));
  const grossMarginPct = (calc.pricing.activeGrossMarginRatio * 100).toFixed(1).replace(".", ",");
  const ps = calc.pricing.priceStructure;
  const soldUnits = calc.soldUnits;

  const toneBadge =
    calc.healthTone === "good"
      ? "bg-emerald-100 text-brand-primary"
      : calc.healthTone === "warn"
        ? "bg-amber-100 text-amber-800"
        : "bg-red-100 text-red-700";

  const stageNavRoutes = ["stage1", "stage2", "stage3", "stage4"];
  const stageIcons = [
    `<svg class="w-3.5 h-3.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3.5c-3.5 4.3-6 7.5-6 10.5a6 6 0 1012 0c0-3-2.5-6.2-6-10.5z"></path></svg>`,
    `<svg class="w-3.5 h-3.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"></path></svg>`,
    `<svg class="w-3.5 h-3.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"></path></svg>`,
    `<svg class="w-3.5 h-3.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z"></path></svg>`,
  ];

  const bepUnits = calc.profitPlan.bepUnits;
  const targetUnits = calc.profitPlan.targetSalesUnits;
  const fixedCostVal = calc.profitPlan.fixedCost;
  const buildSimRow = (qty, badgeLabel, rowType) => {
    const rev = qty * calc.pricing.activeSellingPrice;
    const totCost = qty * (calc.pricing.selectedCostPerUnit + calc.pricing.activeChannelFeeRp) + fixedCostVal;
    return {
      qty,
      revenue: rev,
      totalCost: totCost,
      netProfit: rev - totCost,
      badgeLabel,
      rowType,
    };
  };

  const simRows = [buildSimRow(soldUnits, "Input Aktif", "active")];
  if (bepUnits !== null && bepUnits > 0 && bepUnits !== soldUnits) {
    simRows.push(buildSimRow(bepUnits, "Titik Impas (BEP)", "bep"));
  }
  if (targetUnits !== null && targetUnits > 0 && targetUnits !== soldUnits && targetUnits !== bepUnits) {
    simRows.push(buildSimRow(targetUnits, "Target Laba", "target"));
  }
  const activeSimRow = simRows[0];

  return `
    <div class="p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-5">
      <!-- Top Header with Stage Asset -->
      <div class="flex flex-col md:flex-row md:items-end justify-between gap-3">
        <div class="flex items-start gap-4">
          <img src="./assets/stage-harga.svg" alt="Ikon Penentuan Harga Jual" class="w-12 h-12 shrink-0 rounded-2xl shadow-2xs mt-1" />
          <div class="space-y-1.5">
            <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100/80 text-brand-primary text-[10px] font-bold uppercase tracking-wider">
              <span class="w-1.5 h-1.5 rounded-full bg-brand-primary"></span>
              MODUL AKUNTANSI ABC &amp; PRICING
            </div>
            <h1 class="text-2xl sm:text-[26px] font-bold text-slate-900 tracking-tight">Penentuan Harga Jual</h1>
            <p class="text-xs sm:text-sm text-slate-500">
              Rekapitulasi HPP dari seluruh tahap produksi dan simulasi penetapan harga jual produk RCRAFT.
            </p>
          </div>
        </div>
        <div class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-white border border-slate-200/80 text-xs text-slate-600 shadow-2xs self-start md:self-auto">
          <span aria-hidden="true">👜</span>
          <span>Produk: <strong class="text-slate-900">${esc(product.name)}</strong></span>
        </div>
      </div>

      <!-- Card 1: Ringkasan HPP Terintegrasi -->
      <section class="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-4">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 class="text-base font-bold text-slate-900 flex items-center gap-2">
              <span aria-hidden="true">🧮</span>
              <span>Ringkasan HPP Terintegrasi</span>
            </h2>
            <p class="text-xs text-slate-500 mt-0.5">
              Akumulasi biaya per unit ${unit} dari 4 tahap produksi sebelumnya (Metode Activity-Based Costing).
            </p>
          </div>
          <span class="inline-flex items-center px-3 py-1 rounded-lg bg-slate-100 border border-slate-200/80 text-[10.5px] font-bold uppercase tracking-wider text-slate-600">
            BATCH: ${esc(product.packLabel || "1 TAS STANDAR")}
          </span>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3">
          ${calc.profitPlan.stageBreakdown
      .map(
        (st, idx) => `
            <button
              type="button"
              data-route-jump="${stageNavRoutes[idx] || "stage1"}"
              class="text-left bg-slate-50/70 hover:bg-emerald-50/40 border border-slate-200/80 hover:border-emerald-200 rounded-xl p-3 sm:p-3.5 flex flex-col justify-between transition-colors"
            >
              <div class="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <span>TAHAP ${st.stepNumber}</span>
                ${stageIcons[idx] || ""}
              </div>
              <div class="text-xs font-medium text-slate-600 mt-1.5 leading-snug">${esc(st.name)}</div>
              <div class="text-sm sm:text-base font-bold text-slate-900 mt-2.5 sm:mt-3">${rpCompact(st.costPerUnit)}</div>
            </button>
          `
      )
      .join("")}

          <div class="col-span-2 lg:col-span-1 bg-[#046A38] text-white rounded-xl p-3.5 flex flex-col justify-between shadow-sm">
            <div class="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-emerald-200">
              <span>TOTAL HPP (ABC)</span>
              <span class="text-sm leading-none" aria-hidden="true">💎</span>
            </div>
            <div class="text-xs font-medium text-emerald-100 mt-1.5">Total HPP per Tas</div>
            <div class="text-xl font-bold text-white mt-2.5">${rpCompact(calc.abc.totalPerUnitRounded)}</div>
          </div>
        </div>
      </section>

      <!-- Middle Row: Pengaturan Target Keuntungan + Rekomendasi Harga Jual -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <!-- Left: Pengaturan Target Keuntungan -->
        <section class="lg:col-span-7 bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-5">
          <div>
            <h2 class="text-base font-bold text-slate-900 flex items-center gap-2">
              <span aria-hidden="true">🎯</span>
              <span>Pengaturan Target Keuntungan</span>
            </h2>
            <p class="text-xs text-slate-500 mt-0.5">
              Sesuaikan metode penetapan harga dan persentase target keuntungan.
            </p>
          </div>

          <div class="space-y-2">
            <label class="block text-xs font-semibold text-slate-700">Metode Penetapan Harga</label>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                data-pricing-model="cost_plus"
                class="text-left p-3.5 rounded-xl border transition-all flex items-start gap-2.5 ${isCostPlus
      ? "bg-emerald-50/70 border-brand-primary ring-1 ring-brand-primary/30"
      : "bg-white border-slate-200 hover:border-slate-300"
    }"
              >
                <span class="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${isCostPlus ? "bg-brand-primary" : "bg-slate-300"}"></span>
                <div>
                  <div class="text-xs font-bold text-slate-900 leading-snug">Harga Berbasis Biaya (Cost-Plus)</div>
                  <div class="text-[11px] text-slate-500 mt-0.5">HPP + Target Keuntungan %</div>
                </div>
              </button>

              <button
                type="button"
                data-pricing-model="value_based"
                class="text-left p-3.5 rounded-xl border transition-all flex items-start gap-2.5 ${!isCostPlus
      ? "bg-emerald-50/70 border-brand-primary ring-1 ring-brand-primary/30"
      : "bg-white border-slate-200 hover:border-slate-300"
    }"
              >
                <span class="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${!isCostPlus ? "bg-brand-primary" : "bg-slate-300"}"></span>
                <div>
                  <div class="text-xs font-bold text-slate-900 leading-snug">Nilai Tambah</div>
                  <div class="text-[11px] text-slate-500 mt-0.5">Berdasarkan nilai persepsi eco-craft</div>
                </div>
              </button>
            </div>
          </div>

          ${isCostPlus
      ? `
            <div class="bg-slate-50/80 border border-slate-200/80 rounded-xl p-4 space-y-3.5">
              <div class="flex items-center justify-between gap-3">
                <span class="text-xs font-semibold text-slate-700">Target Keuntungan (%)</span>
                <div class="flex items-center border border-slate-200 rounded-lg bg-white overflow-hidden">
                  <input
                    type="text"
                    inputmode="decimal"
                    autocomplete="off"
                    min="0"
                    max="300"
                    id="calc-margin-num"
                    data-focus-key="p-margin-num"
                    class="w-16 text-center text-xs font-bold text-slate-800 border-0 py-1.5 px-2 focus:ring-0"
                    value="${product.pricing.marginPercent}"
                  />
                  <span class="px-2.5 py-1.5 text-xs font-semibold text-slate-500 bg-slate-50 border-l border-slate-200">%</span>
                </div>
              </div>

              <div>
                <input
                  type="range"
                  id="calc-margin-range"
                  min="0"
                  max="100"
                  step="1"
                  value="${marginPctInput}"
                  style="background: linear-gradient(to right, #046A38 ${marginPctInput}%, #e2e8f0 ${marginPctInput}%);"
                  class="rcraft-range w-full"
                />
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <span class="text-xs text-slate-500 mr-1">Cepat:</span>
                ${[10, 20, 35, 50]
        .map(
          (pct) => `
                  <button
                    type="button"
                    data-set-margin="${pct}"
                    class="px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${Number(product.pricing.marginPercent) === pct
              ? "bg-emerald-100 text-brand-primary border-emerald-300"
              : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
            }"
                  >
                    ${pct}%
                  </button>
                `
        )
        .join("")}
              </div>
            </div>
          `
      : `
            <div class="bg-slate-50/80 border border-slate-200/80 rounded-xl p-4 space-y-3">
              <div class="flex items-center justify-between text-xs">
                <span class="font-semibold text-slate-700">Faktor Nilai Tambah Eco-Craft</span>
                <span class="font-bold text-brand-primary">+${fmt(calc.pricing.valueBased.activePercentTotal, 0)}% (${rpCompact(calc.pricing.valueBased.activeAddedTotal)})</span>
              </div>
              <div class="space-y-2">
                ${calc.pricing.valueBased.factors
        .map(
          (f) => `
                  <label class="flex items-center justify-between gap-3 bg-white border border-slate-200/80 rounded-lg px-3 py-2 text-xs cursor-pointer">
                    <span class="flex items-center gap-2.5">
                      <input
                        type="checkbox"
                        data-vf-toggle="${esc(f.id)}"
                        class="rounded border-slate-300 text-brand-primary focus:ring-brand-primary"
                        ${f.enabled ? "checked" : ""}
                      />
                      <span class="font-medium text-slate-700">${esc(f.label)}</span>
                    </span>
                    <span class="flex items-center gap-1">
                      <input
                        type="text"
                        inputmode="decimal"
                        min="0"
                        max="100"
                        data-vf-pct="${esc(f.id)}"
                        data-focus-key="vf-pct-${esc(f.id)}"
                        class="w-12 text-right text-xs font-bold border border-slate-200 rounded px-1.5 py-0.5"
                        value="${f.percent}"
                      />
                      <span class="text-slate-400 font-semibold">%</span>
                    </span>
                  </label>
                `
        )
        .join("")}
              </div>
            </div>
          `
    }
        </section>

        <!-- Right: Rekomendasi Harga Jual -->
        <section class="lg:col-span-5 bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-col justify-between space-y-5">
          <div class="space-y-4">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <span aria-hidden="true">💰</span>
                <span>REKOMENDASI HARGA JUAL</span>
              </span>
              <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold ${toneBadge}">
                ${esc(calc.healthStatus)}
              </span>
            </div>

            <div class="flex items-baseline gap-1.5">
              <span class="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">${rpCompact(calc.pricing.activeSellingPrice)}</span>
              <span class="text-xs font-medium text-slate-400">/ ${unit}</span>
            </div>

            <div class="grid grid-cols-2 gap-3 bg-slate-50/90 border border-slate-200/70 rounded-xl p-3.5">
              <div>
                <span class="block text-[11px] text-slate-500">Laba Bersih / ${unit}</span>
                <strong class="mt-0.5 block text-sm font-bold text-brand-primary">${rpCompact(calc.pricing.activeNetProfitPerUnit)}</strong>
              </div>
              <div>
                <span class="block text-[11px] text-slate-500">Margin Keuntungan</span>
                <strong class="mt-0.5 block text-sm font-bold text-slate-900">${grossMarginPct}%</strong>
              </div>
            </div>

            <!-- Struktur Harga Stacked Bar -->
            <div class="space-y-2.5">
              <div class="flex items-center justify-between text-xs">
                <span class="font-semibold text-slate-700">Struktur Harga</span>
                <span class="text-slate-400 text-[11px]">100% Harga Jual</span>
              </div>

              <div class="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden flex">
                <div style="width: ${ps.materialPct.toFixed(2)}%" class="bg-[#046A38] h-full" title="Bahan Baku: ${rpCompact(ps.materialAmount)}"></div>
                <div style="width: ${ps.laborPct.toFixed(2)}%" class="bg-[#15803d] h-full" title="Tenaga Kerja: ${rpCompact(ps.laborAmount)}"></div>
                <div style="width: ${ps.overheadPct.toFixed(2)}%" class="bg-[#86efac] h-full" title="BOP: ${rpCompact(ps.overheadAmount)}"></div>
                <div style="width: ${ps.profitPct.toFixed(2)}%" class="bg-[#4ade80] h-full" title="Laba: ${rpCompact(ps.profitAmount)}"></div>
                ${ps.channelFeePct > 0 ? `<div style="width: ${ps.channelFeePct.toFixed(2)}%" class="bg-amber-400 h-full" title="Biaya Kanal: ${rpCompact(ps.channelFeeAmount)}"></div>` : ""}
              </div>

              <div class="grid grid-cols-2 gap-y-1.5 text-[11px] text-slate-500">
                <span class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-[#046A38]"></span> Bahan Baku</span>
                <span class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-[#15803d]"></span> Tenaga Kerja</span>
                <span class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-[#86efac]"></span> BOP</span>
                <span class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-[#4ade80]"></span> Laba</span>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 pt-1">
            <button
              type="button"
              id="btn-save-apply-price"
              class="px-3.5 py-3 sm:py-2.5 rounded-xl bg-[#046A38] hover:bg-[#055830] text-white text-xs font-bold leading-snug text-center shadow-sm transition-colors"
            >
              Simpan &amp; Terapkan Harga
            </button>
            <button
              type="button"
              id="btn-save-to-catalog"
              class="px-3.5 py-3 sm:py-2.5 rounded-xl bg-white border border-emerald-200 hover:bg-emerald-50 text-brand-primary text-xs font-bold leading-snug text-center transition-colors"
            >
              Simpan ke Katalog
            </button>
          </div>
        </section>
      </div>

      <!-- Rekapitulasi -->
      <section class="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-5">
        <div>
          <h2 class="text-base font-bold text-slate-900 flex items-center gap-2">
            <span aria-hidden="true">📊</span>
            <span>Rekapitulasi</span>
          </h2>
          <p class="text-xs text-slate-500 mt-0.5">
            Simulasi penginputan jumlah ${unit} per bulan beserta rincian biaya 4 tahap produksi, target laba, dan titik impas (BEP).
          </p>
        </div>

        <!-- Penjualan / Bulan Input -->
        <div class="max-w-sm">
          <label for="pp-sold-units" class="block text-[11px] font-semibold text-slate-600 mb-1.5">Penjualan / Bulan</label>
          <div class="flex items-stretch border border-slate-200 rounded-xl bg-white overflow-hidden focus-within:border-brand-primary focus-within:ring-2 focus-within:ring-emerald-600/10">
            <input
              type="text"
              inputmode="decimal"
              min="1"
              id="pp-sold-units"
              data-focus-key="pp-sold-units"
              class="w-full text-sm font-bold text-slate-900 border-0 bg-transparent px-3.5 py-2.5 focus:ring-0"
              value="${soldUnits}"
            />
            <span class="px-3.5 flex items-center text-xs font-medium text-slate-500 bg-slate-50 border-l border-slate-200 select-none">${unit}</span>
          </div>
        </div>

        <!-- Rincian Biaya 4 Tahap Produksi -->
        <div class="bg-slate-50/80 border border-slate-200/80 rounded-xl p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span class="font-bold uppercase tracking-wider text-slate-500">
              RINCIAN BIAYA 4 TAHAP PRODUKSI (SIMULASI ${soldUnits} ${unit.toUpperCase()} / BULAN)
            </span>
            <span class="font-bold text-brand-primary">Total HPP: ${rpCompact(calc.profitPlan.monthlyHppTotal)}</span>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            ${calc.profitPlan.stageBreakdown
      .map(
        (st) => `
              <div class="bg-white border border-slate-200/80 rounded-xl p-3.5 space-y-1">
                <div class="text-[10px] font-bold uppercase tracking-wider text-slate-400 truncate">
                  TAHAP ${st.stepNumber} &bull; ${esc(st.name)}
                </div>
                <div class="text-[11px] text-slate-500">${rpCompact(st.costPerUnit)} / ${unit}</div>
                <div class="text-sm font-bold text-slate-900 pt-1">${rpCompact(st.simulatedTotal)}</div>
              </div>
            `
      )
      .join("")}
          </div>
        </div>

        <!-- Simulasi Volume Penjualan -->
        <div class="space-y-2.5">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-[11px] font-bold uppercase tracking-wider text-slate-500">SIMULASI VOLUME PENJUALAN</span>
            <span class="px-2.5 py-0.5 rounded-full bg-emerald-100 text-brand-primary text-[10.5px] font-bold">
              Otomatis dari Penjualan / Bulan
            </span>
          </div>

          <!-- Mobile Card View -->
          <div class="sm:hidden border border-emerald-200 bg-emerald-50/60 rounded-xl p-3.5 space-y-2.5">
            <div class="flex items-center justify-between">
              <span class="text-sm font-bold text-slate-900">${activeSimRow.qty} ${unit}</span>
              <span class="px-2.5 py-0.5 rounded-full bg-emerald-100 text-brand-primary text-[10px] font-bold">
                Input Aktif
              </span>
            </div>
            <div class="grid grid-cols-2 gap-2.5 text-xs bg-white/90 border border-slate-200/70 rounded-lg p-3">
              <div>
                <span class="block text-[10.5px] text-slate-500">Omzet</span>
                <strong class="font-bold text-slate-900">${rpCompact(activeSimRow.revenue)}</strong>
              </div>
              <div>
                <span class="block text-[10.5px] text-slate-500">Total Biaya</span>
                <strong class="font-bold text-slate-900">${rpCompact(activeSimRow.totalCost)}</strong>
              </div>
              <div class="col-span-2 pt-1.5 border-t border-slate-100 flex items-center justify-between">
                <span class="text-[11px] font-semibold text-slate-600">Laba Bersih</span>
                <strong class="text-sm font-extrabold ${activeSimRow.netProfit >= 0 ? "text-brand-primary" : "text-red-600"}">
                  ${rpCompact(activeSimRow.netProfit)}
                </strong>
              </div>
            </div>
          </div>

          <!-- Desktop/Tablet Table View -->
          <div class="hidden sm:block border border-slate-200/80 rounded-xl overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-xs">
                <thead class="bg-slate-50 border-b border-slate-200/80 text-[10.5px] uppercase tracking-wider text-slate-400 font-bold">
                  <tr>
                    <th class="text-left px-4 py-2.5">TERJUAL / BULAN</th>
                    <th class="text-right px-4 py-2.5">OMZET</th>
                    <th class="text-right px-4 py-2.5">TOTAL BIAYA</th>
                    <th class="text-right px-4 py-2.5">LABA BERSIH</th>
                  </tr>
                </thead>
                <tbody>
                  <tr class="bg-emerald-50/70">
                    <td class="px-4 py-3 font-bold text-slate-900">
                      <span>${activeSimRow.qty} ${unit}</span>
                      <span class="ml-2 px-2 py-0.5 rounded-full bg-emerald-100 text-brand-primary text-[10px] font-bold">
                        Input Aktif
                      </span>
                    </td>
                    <td class="px-4 py-3 text-right font-semibold text-slate-800">${rpCompact(activeSimRow.revenue)}</td>
                    <td class="px-4 py-3 text-right font-semibold text-slate-800">${rpCompact(activeSimRow.totalCost)}</td>
                    <td class="px-4 py-3 text-right font-bold ${activeSimRow.netProfit >= 0 ? "text-brand-primary" : "text-red-600"}">
                      ${rpCompact(activeSimRow.netProfit)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      <!-- Analisis Titik Impas (BEP) -->
      <section class="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.03)] space-y-5">
        <div>
          <h2 class="text-base font-bold text-slate-900">Analisis Titik Impas (BEP)</h2>
          <p class="text-xs text-slate-500 mt-0.5">
            Perhitungan jumlah minimal ${unit} yang harus terjual setiap bulan untuk menutup seluruh biaya tetap dan mencapai target laba.
          </p>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <!-- Left: BEP Result + Formula Breakdown -->
          <div class="lg:col-span-7 bg-slate-50/50 border border-slate-200/80 rounded-xl p-4 sm:p-5 flex flex-col justify-between space-y-4">
            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-bold uppercase tracking-wider text-slate-400">TITIK IMPAS (BEP)</span>
                <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              </div>
              <div class="flex items-baseline gap-2">
                <span class="text-3xl font-extrabold text-brand-primary tracking-tight">
                  ${calc.profitPlan.bepUnits !== null ? `${calc.profitPlan.bepUnits} ${unit}` : "N/A"}
                </span>
                <span class="text-xs font-medium text-slate-500">terjual / bulan</span>
              </div>
            </div>

            <div class="border-t border-slate-200/80 pt-3.5 space-y-1.5 text-xs text-slate-600 leading-relaxed">
              <div class="font-bold text-slate-700">Rincian Perhitungan BEP:</div>
              <p>
                Harga Jual per ${unit.charAt(0).toUpperCase() + unit.slice(1)} (<strong class="text-slate-800">${rpCompact(calc.pricing.activeSellingPrice)}</strong>)
                &minus; HPP per ${unit.charAt(0).toUpperCase() + unit.slice(1)} (<strong class="text-slate-800">${rpCompact(calc.pricing.selectedCostPerUnit)}</strong>)
                = Margin Kontribusi per ${unit.charAt(0).toUpperCase() + unit.slice(1)} (<strong class="text-brand-primary">${rpCompact(calc.pricing.activeNetProfitPerUnit)}</strong>).
              </p>
              <p>
                Kemudian Biaya Tetap / Bulan (<strong class="text-slate-800">${rpCompact(calc.profitPlan.fixedCost)}</strong>)
                &divide; <strong class="text-brand-primary">${rpCompact(calc.pricing.activeNetProfitPerUnit)}</strong>
                = <strong class="text-slate-900">${calc.profitPlan.bepUnits !== null ? `${calc.profitPlan.bepUnits} ${unit}` : "N/A"}</strong> (Titik Impas).
              </p>
            </div>
          </div>

          <!-- Right: Target Laba & Target Penjualan -->
          <div class="lg:col-span-5 flex flex-col justify-between gap-3">
            <div class="bg-slate-50/50 border border-slate-200/80 rounded-xl p-4 space-y-2">
              <label for="pp-target" class="block text-xs font-medium text-slate-600">Target Laba / Bulan (Rp)</label>
              <div class="flex items-stretch border border-slate-200 rounded-xl bg-white overflow-hidden focus-within:border-brand-primary focus-within:ring-2 focus-within:ring-emerald-600/10">
                <span class="px-3 flex items-center text-xs font-semibold text-slate-400 bg-slate-50 border-r border-slate-200 select-none">Rp</span>
                <input
                  type="text"
                  inputmode="decimal"
                  min="0"
                  id="pp-target"
                  data-focus-key="pp-target"
                  class="w-full text-sm font-bold text-slate-900 border-0 bg-transparent px-3 py-2.5 focus:ring-0"
                  value="${product.profitPlan.monthlyTargetProfit}"
                />
              </div>
            </div>

            <div class="bg-slate-50/50 border border-slate-200/80 rounded-xl p-4 flex items-center justify-between gap-3 flex-1">
              <div class="space-y-1">
                <span class="block text-xs font-medium text-slate-500">Target Penjualan / Bulan</span>
                <div class="text-2xl font-extrabold text-slate-900 tracking-tight">
                  ${calc.profitPlan.targetSalesUnits !== null ? `${calc.profitPlan.targetSalesUnits} ${unit}` : "N/A"}
                </div>
              </div>
              <span class="text-slate-300 font-bold select-none">&bull;</span>
            </div>
          </div>
        </div>
      </section>
      ${renderMobileStepActions("stage4", null, null)}
    </div>
  `;
}

/* ---------------- DRAWERS: LOG / PROFILE & KATALOG ---------------- */
function renderDrawer() {
  const backdrop = document.getElementById("drawer-backdrop");
  const content = document.getElementById("drawer-content");

  if (!drawerMode) {
    backdrop.classList.add("hidden");
    backdrop.setAttribute("aria-hidden", "true");
    content.innerHTML = "";
    return;
  }

  backdrop.classList.remove("hidden");
  backdrop.setAttribute("aria-hidden", "false");

  if (drawerMode === "catalog") {
    content.innerHTML = `
      <div class="px-6 py-5 border-b border-slate-200 bg-white flex items-center justify-between shrink-0">
        <div>
          <span class="inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-brand-primary border border-emerald-200">
            KATALOG PRODUK &amp; HARGA
          </span>
          <h2 id="drawer-title" class="mt-1.5 text-lg font-bold text-slate-900">Katalog Tersimpan (${catalogItems.length})</h2>
        </div>
        <button type="button" id="btn-close-drawer" class="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 text-xl leading-none">&times;</button>
      </div>

      <div class="flex-1 overflow-y-auto p-6 space-y-4 bg-slate-50/50">
        ${catalogItems.length === 0
        ? `<div class="bg-white border border-slate-200 rounded-2xl p-6 text-center text-xs text-slate-500">
                 Belum ada produk yang disimpan ke katalog. Buka <strong>Penentuan Harga Jual</strong> lalu klik <strong>Simpan ke Katalog</strong>.
               </div>`
        : catalogItems
          .map(
            (c) => `
              <div class="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-2xs">
                <div class="flex items-start justify-between gap-3">
                  <div>
                    <span class="text-[10.5px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-50 text-brand-primary border border-emerald-200">
                      ${esc(c.sku)}
                    </span>
                    <h3 class="text-sm font-bold text-slate-900 mt-1.5">${esc(c.name)}</h3>
                    <p class="text-[11px] text-slate-400 mt-0.5">Disimpan ${new Date(c.savedAt).toLocaleString("id-ID")}</p>
                  </div>
                  <button type="button" data-del-catalog="${esc(c.id)}" class="text-xs font-semibold text-slate-400 hover:text-red-600 px-2 py-1 rounded hover:bg-red-50">
                    Hapus
                  </button>
                </div>
                <div class="grid grid-cols-3 gap-2 text-xs bg-slate-50 border border-slate-100 rounded-xl p-3">
                  <div>
                    <span class="text-[10.5px] text-slate-500 block">HPP (ABC)</span>
                    <strong class="font-bold text-slate-800">${rpCompact(c.hppAbc)}</strong>
                  </div>
                  <div>
                    <span class="text-[10.5px] text-slate-500 block">Harga Jual</span>
                    <strong class="font-bold text-brand-primary">${rpCompact(c.sellingPrice)}</strong>
                  </div>
                  <div>
                    <span class="text-[10.5px] text-slate-500 block">Laba / Margin</span>
                    <strong class="font-bold text-slate-800">${rpCompact(c.netProfit)} (${c.marginPercent}%)</strong>
                  </div>
                </div>
              </div>
            `
          )
          .join("")
      }
      </div>

      <footer class="p-4 bg-white border-t border-slate-200 flex justify-between items-center shrink-0">
        <a href="/api/export/csv" class="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">
          Unduh Ringkasan CSV
        </a>
        <button type="button" id="btn-close-drawer-footer" class="px-4 py-2 rounded-xl bg-[#046A38] text-white text-xs font-bold hover:bg-[#055830]">
          Tutup
        </button>
      </footer>
    `;
    return;
  }

  // drawerMode === 'log'
  const logs = state.activityLogs || [];
  content.innerHTML = `
    <div class="px-6 py-5 border-b border-slate-200 bg-white flex items-center justify-between shrink-0">
      <div>
        <span class="inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-brand-primary border border-emerald-200">
          AKSES &amp; RIWAYAT SISTEM
        </span>
        <h2 id="drawer-title" class="mt-1.5 text-lg font-bold text-slate-900">Masuk &amp; Log Aktivitas</h2>
      </div>
      <button type="button" id="btn-close-drawer" class="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 text-xl leading-none">&times;</button>
    </div>

    <div class="flex-1 overflow-y-auto p-6 space-y-5 bg-slate-50/40">
      <div class="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-2xs">
        <div class="flex items-center justify-between">
          <h3 class="text-xs font-bold uppercase tracking-wider text-slate-500">Profil Pengelola &amp; Unit RCRAFT</h3>
          <span class="text-[10.5px] font-semibold px-2 py-0.5 rounded-full ${backendConnected ? "bg-emerald-100 text-brand-primary" : "bg-amber-100 text-amber-800"}">
            ${backendConnected ? "Backend SQLite Aktif" : "Mode Lokal"}
          </span>
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Unit Usaha</label>
          <input type="text" class="w-full text-xs font-semibold rounded-lg border-slate-300 py-2 px-3" id="login-unit-name" value="${esc(state.business.unitName)}" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Pengelola / Akun</label>
          <input type="text" class="w-full text-xs font-semibold rounded-lg border-slate-300 py-2 px-3" id="login-owner-name" value="${esc(state.business.ownerName)}" />
        </div>
        <div>
          <label class="block text-xs font-semibold text-slate-600 mb-1">Peran</label>
          <input type="text" class="w-full text-xs font-semibold rounded-lg border-slate-300 py-2 px-3" id="login-owner-role" value="${esc(state.business.ownerRole)}" />
        </div>
        <div class="flex flex-wrap gap-2 pt-1">
          <button type="button" id="btn-apply-login" class="flex-1 px-4 py-2 rounded-xl bg-[#046A38] hover:bg-[#055830] text-white text-xs font-bold">
            Perbarui Pengelola
          </button>
          <a href="/api/export/csv" class="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold">
            Unduh CSV
          </a>
        </div>
      </div>

      <div class="space-y-3">
        <div class="flex justify-between items-center">
          <span class="text-xs font-bold uppercase tracking-wider text-slate-500">Riwayat Log Aktivitas (${logs.length})</span>
          <button type="button" id="btn-clear-logs" class="text-xs font-semibold text-brand-primary hover:underline">Bersihkan Log</button>
        </div>
        ${logs.length === 0
      ? `<p class="text-xs text-slate-500">Belum ada aktivitas tercatat.</p>`
      : logs
        .map(
          (l) => `
              <div class="border border-slate-200 bg-white rounded-xl p-3 text-xs space-y-1">
                <div class="flex justify-between gap-2 text-[11px] text-slate-400">
                  <strong class="text-slate-700">${esc(l.actor)} &bull; ${esc(l.module)}</strong>
                  <span>${new Date(l.timestamp).toLocaleString("id-ID")}</span>
                </div>
                <div class="text-slate-700 font-medium">${esc(l.action)}</div>
              </div>`
        )
        .join("")
    }
      </div>
    </div>
  `;
}

/* ---------------- FOCUS PRESERVATION & RENDER ---------------- */
function captureFocus() {
  const el = document.activeElement;
  if (!el || !el.dataset || !el.dataset.focusKey) return null;
  const info = { key: el.dataset.focusKey, start: null, end: null, raw: null };
  if (el.tagName === "INPUT" && (el.type === "text" || el.type === "search")) {
    info.start = el.selectionStart;
    info.end = el.selectionEnd;
  }
  if (el.inputMode === "decimal") info.raw = el.value;
  return info;
}

function restoreFocus(info) {
  if (!info) return;
  const el = document.querySelector(`[data-focus-key="${CSS.escape(info.key)}"]`);
  if (!el) return;
  if (info.raw !== null && el.value !== info.raw) el.value = info.raw;
  el.focus();
  if (info.start !== null && typeof el.setSelectionRange === "function") {
    try {
      el.setSelectionRange(info.start, info.end);
    } catch {
      // ignore
    }
  }
}

function updateNavStyles() {
  document.querySelectorAll(".stage-nav-item").forEach((el) => {
    const r = el.dataset.route;
    const isActive = r === activeRoute;
    el.classList.remove("active-solid", "active-soft");
    if (isActive) {
      el.classList.add(r === "stage1" ? "active-solid" : "active-soft");
    }
  });

  document.querySelectorAll(".mobile-nav-item").forEach((el) => {
    const isActive = el.dataset.mobileRoute === activeRoute;
    el.classList.toggle("mobile-active", isActive);
    el.classList.toggle("text-brand-primary", isActive);
    el.classList.toggle("text-slate-400", !isActive);
  });
}

function render() {
  const focusInfo = captureFocus();
  const portfolio = calculatePortfolio(state);
  const pageBody = document.getElementById("page-body");

  const ownerName = state.business?.ownerName || "ADMIN RCRAFT";
  const ownerRole = state.business?.ownerRole || "Admin & Pengelola Sistem";
  const initials = ownerName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");

  document.getElementById("label-owner-name").textContent = ownerName;
  document.getElementById("label-owner-role").textContent = ownerRole;
  document.getElementById("sidebar-owner-name").textContent = ownerName;
  document.getElementById("user-avatar-initials").textContent = initials || "AR";
  updateBadges();

  if (activeRoute === "stage1") {
    pageBody.innerHTML = renderStage1(portfolio);
  } else if (activeRoute === "stage2") {
    pageBody.innerHTML = renderStage2(portfolio);
  } else if (activeRoute === "stage3") {
    pageBody.innerHTML = renderStage3(portfolio);
  } else if (activeRoute === "stage4") {
    pageBody.innerHTML = renderStage4(portfolio);
  } else {
    pageBody.innerHTML = renderPricingPage(portfolio);
  }

  renderMobileStageStrip(portfolio);
  updateNavStyles();
  if (drawerMode) renderDrawer();
  restoreFocus(focusInfo);
}

/* ---------------- MOBILE DRAWER MENU ---------------- */
const sidebarEl = document.getElementById("sidebar");
const sidebarBackdrop = document.getElementById("sidebar-backdrop");
const mobileMenuBtn = document.getElementById("btn-mobile-menu");
const closeMobileMenuBtn = document.getElementById("btn-close-mobile-menu");

function openMobileMenu() {
  sidebarEl?.classList.remove("-translate-x-full");
  sidebarBackdrop?.classList.remove("hidden");
  mobileMenuBtn?.setAttribute("aria-expanded", "true");
}

function closeMobileMenu() {
  sidebarEl?.classList.add("-translate-x-full");
  sidebarBackdrop?.classList.add("hidden");
  mobileMenuBtn?.setAttribute("aria-expanded", "false");
}

mobileMenuBtn?.addEventListener("click", openMobileMenu);
closeMobileMenuBtn?.addEventListener("click", closeMobileMenu);
sidebarBackdrop?.addEventListener("click", closeMobileMenu);

/* ---------------- GLOBAL NAVIGATION & HEADER EVENTS ---------------- */
document.querySelectorAll("[data-route]").forEach((btn) => {
  btn.addEventListener("click", () => {
    activeRoute = btn.dataset.route;
    closeMobileMenu();
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
});

document.getElementById("btn-open-log")?.addEventListener("click", () => {
  drawerMode = "log";
  renderDrawer();
});

document.getElementById("btn-open-login")?.addEventListener("click", () => {
  drawerMode = "log";
  renderDrawer();
});

document.getElementById("btn-sidebar-profile")?.addEventListener("click", () => {
  drawerMode = "log";
  closeMobileMenu();
  renderDrawer();
});

document.getElementById("btn-open-catalog")?.addEventListener("click", () => {
  drawerMode = "catalog";
  closeMobileMenu();
  renderDrawer();
});

document.getElementById("btn-reset-demo")?.addEventListener("click", async () => {
  try {
    const res = await resetBackendState();
    state = res.state;
    setBackendIndicator(true);
  } catch {
    state = createDefaultState();
    setBackendIndicator(false);
  }
  persistLocalFallback();
  drawerMode = null;
  render();
  showToast("Data awal Tas Tutup Botol Upcycled dikembalikan.");
});

document.getElementById("mobile-stage-strip")?.addEventListener("click", (e) => {
  const jump = e.target.closest("[data-route-jump]");
  if (!jump) return;
  activeRoute = jump.dataset.routeJump;
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

/* ---------------- PAGE BODY EVENTS ---------------- */
const pageBody = document.getElementById("page-body");

pageBody.addEventListener("click", async (e) => {
  const routeJump = e.target.closest("[data-route-jump]");
  if (routeJump) {
    activeRoute = routeJump.dataset.routeJump;
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }

  const addMatBtn = e.target.closest("[data-add-stage-mat]");
  if (addMatBtn) {
    const poolId = addMatBtn.dataset.addStageMat;
    const p = getActiveProduct();
    p.materials.push({
      id: uid("mat"),
      name: "Bahan Baku Tambahan",
      purchasePrice: 0,
      purchaseUnit: "tas",
      calcMode: "per_unit",
      packQuantity: 1,
      usagePerUnit: 1,
      usageUnit: "tas",
      roundToThousand: false,
      includeInAbc: true,
      poolId,
    });
    scheduleAutoSave();
    render();
    return;
  }

  const delMatBtn = e.target.closest("[data-del-mat]");
  if (delMatBtn) {
    const p = getActiveProduct();
    p.materials = p.materials.filter((m) => m.id !== delMatBtn.dataset.delMat);
    scheduleAutoSave();
    render();
    return;
  }

  const addOvhBtn = e.target.closest("[data-add-stage-ovh]");
  if (addOvhBtn) {
    const poolId = addOvhBtn.dataset.addStageOvh;
    const cat = addOvhBtn.dataset.ovhCat || "electricity";
    const p = getActiveProduct();
    p.overheads.push({
      id: uid("ovh"),
      name: cat === "water" ? "Aktivitas Pencucian Tambahan" : "Aktivitas Listrik Tambahan",
      category: cat,
      watt: cat === "electricity" ? 100 : 0,
      hoursPerUnit: cat === "electricity" ? 1 : 0,
      ratePerKwh: cat === "electricity" ? 1500 : 0,
      useMonthlyBill: cat !== "electricity",
      usageVolume: cat === "water" ? 10 : undefined,
      unitLabel: cat === "water" ? "liter" : "kWh",
      monthlyBill: 0,
      poolId,
    });
    scheduleAutoSave();
    render();
    return;
  }

  const delOvhBtn = e.target.closest("[data-del-ovh]");
  if (delOvhBtn) {
    const p = getActiveProduct();
    p.overheads = p.overheads.filter((o) => o.id !== delOvhBtn.dataset.delOvh);
    scheduleAutoSave();
    render();
    return;
  }

  const addLaborBtn = e.target.closest("[data-add-stage-labor]");
  if (addLaborBtn) {
    const poolId = addLaborBtn.dataset.addStageLabor;
    const p = getActiveProduct();
    p.labor.push({
      id: uid("lab"),
      name: "Pengrajin Tambahan",
      workerCount: 1,
      payType: "per_product",
      rate: 0,
      workAmountPerUnit: 1,
      poolId,
    });
    scheduleAutoSave();
    render();
    return;
  }

  const delLaborBtn = e.target.closest("[data-del-lab]");
  if (delLaborBtn) {
    const p = getActiveProduct();
    p.labor = p.labor.filter((l) => l.id !== delLaborBtn.dataset.delLab);
    scheduleAutoSave();
    render();
    return;
  }

  const saveStageBtn = e.target.closest("[data-save-stage]");
  if (saveStageBtn) {
    const st = saveStageBtn.dataset.saveStage;
    const names = {
      stage1: "Pencucian",
      stage2: "Pelubangan tutup botol",
      stage3: "Penyambungan",
      stage4: "Finishing",
    };
    await persistStageAction(
      st,
      `Data ${names[st] || st} berhasil disimpan!`,
      `Menyimpan data tahap ${names[st] || st}`
    );
    return;
  }

  const pricingModelBtn = e.target.closest("[data-pricing-model]");
  if (pricingModelBtn) {
    getActiveProduct().pricing.pricingModel = pricingModelBtn.dataset.pricingModel;
    scheduleAutoSave();
    render();
    return;
  }

  const setMarginBtn = e.target.closest("[data-set-margin]");
  if (setMarginBtn) {
    getActiveProduct().pricing.marginPercent = safeNumber(setMarginBtn.dataset.setMargin, 20);
    scheduleAutoSave();
    render();
    return;
  }

  if (e.target.closest("#btn-save-apply-price")) {
    await persistStageAction(
      "pricing",
      "Harga jual disimpan & diterapkan ke sistem!",
      "Menyimpan & menerapkan penentuan harga jual"
    );
    return;
  }

  if (e.target.closest("#btn-save-to-catalog")) {
    const p = getActiveProduct();
    persistLocalFallback();
    try {
      const res = await saveCatalogSnapshot(p.id, state);
      catalogItems = res.catalog || catalogItems;
      if (res.logs) state.activityLogs = res.logs;
      setBackendIndicator(true);
      render();
      showToast(`${p.name} disimpan ke Katalog!`);
    } catch {
      setBackendIndicator(false);
      const calc = calculatePortfolio(state).activeEntry.calc;
      catalogItems.unshift({
        id: uid("cat"),
        productId: p.id,
        sku: p.sku,
        name: p.name,
        hppAbc: calc.abc.totalPerUnitRounded,
        sellingPrice: calc.pricing.activeSellingPrice,
        netProfit: Math.round(calc.pricing.activeNetProfitPerUnit),
        marginPercent: Number((calc.pricing.activeGrossMarginRatio * 100).toFixed(1)),
        savedAt: new Date().toISOString(),
      });
      render();
      showToast(`${p.name} disimpan ke Katalog (Lokal)!`);
    }
  }
});

function handleFieldUpdate(e) {
  const t = e.target;
  const p = getActiveProduct();

  if (t.dataset.matId && t.dataset.field) {
    const item = p.materials.find((m) => m.id === t.dataset.matId);
    if (item) {
      item[t.dataset.field] =
        t.inputMode === "decimal" ? safeNumber(t.value, 0) : t.value;
      scheduleAutoSave();
      render();
    }
    return;
  }

  if (t.dataset.ovhId && t.dataset.field) {
    const item = p.overheads.find((o) => o.id === t.dataset.ovhId);
    if (item) {
      item[t.dataset.field] =
        t.inputMode === "decimal" ? safeNumber(t.value, 0) : t.value;
      scheduleAutoSave();
      render();
    }
    return;
  }

  if (t.dataset.labId && t.dataset.field) {
    const item = p.labor.find((l) => l.id === t.dataset.labId);
    if (item) {
      item[t.dataset.field] =
        t.inputMode === "decimal" ? safeNumber(t.value, 0) : t.value;
      if (t.dataset.field === "workerCount" && item.workerCount < 1) {
        item.workerCount = 1;
      }
      scheduleAutoSave();
      render();
    }
    return;
  }

  if (t.id === "calc-margin-range" || t.id === "calc-margin-num") {
    p.pricing.marginPercent = Math.max(0, safeNumber(t.value, 0));
    scheduleAutoSave();
    render();
    return;
  }

  if (t.dataset.vfToggle) {
    const f = p.pricing.valueAddFactors.find((x) => x.id === t.dataset.vfToggle);
    if (f) {
      f.enabled = t.checked;
      scheduleAutoSave();
      render();
    }
    return;
  }

  if (t.dataset.vfPct) {
    const f = p.pricing.valueAddFactors.find((x) => x.id === t.dataset.vfPct);
    if (f) {
      f.percent = Math.max(0, safeNumber(t.value, 0));
      scheduleAutoSave();
      render();
    }
    return;
  }

  if (t.id === "pp-fixed") {
    p.profitPlan.monthlyFixedCost = Math.max(0, safeNumber(t.value, 0));
    scheduleAutoSave();
    render();
    return;
  }

  if (t.id === "pp-target") {
    p.profitPlan.monthlyTargetProfit = Math.max(0, safeNumber(t.value, 0));
    scheduleAutoSave();
    render();
    return;
  }

  if (t.id === "pp-sold-units") {
    p.monthlySoldUnits = Math.max(1, Math.round(safeNumber(t.value, 1)));
    scheduleAutoSave();
    render();
  }
}

pageBody.addEventListener("input", (e) => {
  if (e.target.tagName === "SELECT" || e.target.type === "checkbox") return;
  handleFieldUpdate(e);
});
pageBody.addEventListener("change", (e) => {
  if (e.target.tagName === "SELECT" || e.target.type === "checkbox") {
    handleFieldUpdate(e);
  }
});

/* ---------------- DRAWER EVENTS ---------------- */
const drawerBackdrop = document.getElementById("drawer-backdrop");
drawerBackdrop?.addEventListener("click", async (e) => {
  if (
    e.target === drawerBackdrop ||
    e.target.closest("#btn-close-drawer") ||
    e.target.closest("#btn-close-drawer-footer")
  ) {
    drawerMode = null;
    renderDrawer();
    return;
  }

  if (e.target.closest("#btn-apply-login")) {
    const newUnit = document.getElementById("login-unit-name")?.value.trim();
    const newName = document.getElementById("login-owner-name")?.value.trim();
    const newRole = document.getElementById("login-owner-role")?.value.trim();
    if (newUnit) state.business.unitName = newUnit;
    if (newName) state.business.ownerName = newName;
    if (newRole) state.business.ownerRole = newRole;
    try {
      const res = await saveFullState(state, `Masuk sebagai ${state.business.ownerName}`, "Akses");
      state = res.state;
      setBackendIndicator(true);
    } catch {
      logLocalActivity(`Masuk sebagai ${state.business.ownerName}`, "Akses");
      setBackendIndicator(false);
    }
    persistLocalFallback();
    render();
    showToast(`Masuk sebagai ${state.business.ownerName}`);
    return;
  }

  if (e.target.closest("#btn-clear-logs")) {
    try {
      await clearBackendLogs();
      setBackendIndicator(true);
    } catch {
      setBackendIndicator(false);
    }
    state.activityLogs = [];
    persistLocalFallback();
    renderDrawer();
    updateBadges();
    return;
  }

  const delCatBtn = e.target.closest("[data-del-catalog]");
  if (delCatBtn) {
    const id = delCatBtn.dataset.delCatalog;
    try {
      const res = await deleteCatalogSnapshot(id);
      catalogItems = res.catalog || [];
      setBackendIndicator(true);
    } catch {
      catalogItems = catalogItems.filter((c) => c.id !== id);
    }
    updateBadges();
    renderDrawer();
    showToast("Item katalog dihapus.");
  }
});

/* ---------------- DECIMAL INPUT SANITIZER ---------------- */
document.addEventListener(
  "input",
  (e) => {
    const t = e.target;
    if (t.inputMode !== "decimal") return;
    let clean = t.value.replace(/,/g, ".").replace(/[^\d.]/g, "");
    const dot = clean.indexOf(".");
    if (dot !== -1) clean = clean.slice(0, dot + 1) + clean.slice(dot + 1).replace(/\./g, "");
    if (clean !== t.value) {
      const pos = Math.max(0, (t.selectionStart ?? clean.length) - (t.value.length - clean.length));
      t.value = clean;
      t.setSelectionRange(pos, pos);
    }
  },
  true
);

document.addEventListener("focusout", (e) => {
  const t = e.target;
  if (t.inputMode !== "decimal") return;
  const min = t.hasAttribute("min") ? Number(t.getAttribute("min")) : 0;
  const empty = t.value.trim() === "" || !Number.isFinite(Number(t.value));
  const n = empty ? min : Number(t.value);
  if (String(n) === t.value) return;
  t.value = String(n);
  if (empty && n !== 0) t.dispatchEvent(new Event("input", { bubbles: true }));
});

/* ---------------- BOOTSTRAP ---------------- */
async function boot() {
  startRealtimeCalendar();
  render();

  try {
    const data = await fetchInitialState();
    if (data?.state) {
      state = data.state;
      persistLocalFallback();
    }
    if (Array.isArray(data?.catalog)) {
      catalogItems = data.catalog;
    }
    setBackendIndicator(true);
    render();
  } catch {
    setBackendIndicator(false);
  }
}

boot();
