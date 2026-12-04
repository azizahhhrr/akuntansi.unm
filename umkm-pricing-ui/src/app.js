import { createDefaultState } from "./data.js";
import {
  calculatePortfolio,
  calculateProduct,
  safeNumber,
} from "./calculator.js";

const STORAGE_KEY = "artha_abc_single_umkm_v3";

let state = loadState();
let activeRoute = sessionStorage.getItem("rcraft_entered") === "1" ? "dashboard" : "welcome"; // welcome | dashboard | calculator | costpools | profit
let calcMenuOpen = true;
let drawerMode = null; // null | 'formula' | 'log' | 'daily'
let drawerProductId = null;
let selectedCalendarDay = new Date().getDate();
let calendarYear = new Date().getFullYear();
let calendarMonth = new Date().getMonth();
let poolModalOpen = false;
const expandedElectricityIds = new Set();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.products)) {
        parsed.products.forEach((prod) => {
          if (Array.isArray(prod.overheads)) {
            prod.overheads.forEach((ovh) => {
              if (
                ovh.category === "electricity" &&
                Number(ovh.watt) > 0 &&
                Number(ovh.watt) < 1 &&
                Number(ovh.hoursPerUnit) === 0
              ) {
                ovh.watt = Math.round(Number(ovh.watt) * 1000);
                ovh.hoursPerUnit = 1;
                delete ovh.usageVolume;
              }
            });
          }
        });
      }
      return parsed;
    }
  } catch {
    // fallback
  }
  return createDefaultState();
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function logActivity(action, moduleName = "Kalkulator") {
  if (!Array.isArray(state.activityLogs)) state.activityLogs = [];
  state.activityLogs.unshift({
    id: uid("log"),
    timestamp: new Date().toISOString(),
    actor: state.business.ownerName || "ADMIN RCRAFT",
    action,
    module: moduleName,
  });
  state.activityLogs = state.activityLogs.slice(0, 40);
  saveState();
  updateLogBadge();
}

function updateLogBadge() {
  const badge = document.getElementById("log-count-badge");
  if (badge) badge.textContent = String(state.activityLogs?.length || 0);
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
  return (
    "Rp " +
    n.toLocaleString("id-ID", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })
  );
}

function rpCompact(num) {
  const n = Math.round(Number(num) || 0);
  return "Rp " + n.toLocaleString("id-ID");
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
  showToast._timer = setTimeout(() => el.classList.add("hidden"), 2500);
}

function getActiveProduct() {
  return (
    state.products.find((p) => p.id === state.activeProductId) || state.products[0]
  );
}

function poolOptionsHtml(selectedId) {
  return state.costPools
    .map(
      (p) =>
        `<option value="${esc(p.id)}" ${p.id === selectedId ? "selected" : ""}>${esc(
          p.name
        )}</option>`
    )
    .join("");
}

function productArtSvg(variant = 0) {
  const palettes = [
    ["#046A38", "#10B981", "#0EA5E9", "#F59E0B"],
    ["#065F46", "#34D399", "#2563EB", "#F97316"],
    ["#0F766E", "#14B8A6", "#6366F1", "#EAB308"],
  ];
  const [c1, c2, c3, c4] = palettes[variant % palettes.length];
  return `
    <svg viewBox="0 0 240 150" class="w-full h-full object-cover" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect width="240" height="150" fill="#F1F5F9"/>
      <circle cx="42" cy="30" r="24" fill="${c2}" opacity="0.12"/>
      <circle cx="204" cy="122" r="30" fill="${c3}" opacity="0.12"/>
      <path d="M92 52 C92 28, 148 28, 148 52" fill="none" stroke="#1E293B" stroke-width="5" stroke-linecap="round"/>
      <rect x="66" y="50" width="108" height="76" rx="14" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="2"/>
      <rect x="74" y="58" width="92" height="60" rx="10" fill="#F8FAFC"/>
      <circle cx="92" cy="74" r="7" fill="${c1}"/>
      <circle cx="110" cy="74" r="7" fill="${c2}"/>
      <circle cx="128" cy="74" r="7" fill="${c3}"/>
      <circle cx="146" cy="74" r="7" fill="${c4}"/>
      <circle cx="92" cy="92" r="7" fill="${c3}"/>
      <circle cx="110" cy="92" r="7" fill="${c4}"/>
      <circle cx="128" cy="92" r="7" fill="${c1}"/>
      <circle cx="146" cy="92" r="7" fill="${c2}"/>
      <circle cx="101" cy="108" r="6" fill="${c2}"/>
      <circle cx="119" cy="108" r="6" fill="${c1}"/>
      <circle cx="137" cy="108" r="6" fill="${c3}"/>
    </svg>`;
}

/* ---------------- LOADING PAGE & REALTIME CALENDAR ---------------- */
function initLoadingScreen() {
  const screen = document.getElementById("loading-screen");
  if (!screen) return;
  const closeSplash = () => {
    screen.classList.add("fade-out");
    setTimeout(() => screen.classList.add("hidden"), 320);
  };
  const skipBtn = document.getElementById("btn-skip-loading");
  if (skipBtn) skipBtn.addEventListener("click", closeSplash);
  setTimeout(closeSplash, 900);
}

function startRealtimeCalendar() {
  const dateEl = document.getElementById("cal-date-text");
  const timeEl = document.getElementById("cal-time-text");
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
    if (timeEl) {
      const h = String(now.getHours()).padStart(2, "0");
      const m = String(now.getMinutes()).padStart(2, "0");
      const s = String(now.getSeconds()).padStart(2, "0");
      timeEl.textContent = `(${h}.${m}.${s} Real-time)`;
    }
  };
  update();
  setInterval(update, 1000);
}

/* ---------------- CALENDAR DATA HELPER ---------------- */
function getBatchEventsForMonth(portfolio, year, month) {
  const { product, calc } = portfolio.activeEntry;
  const totalSold = Math.max(1, calc.soldUnits);
  const price = calc.pricing.activeSellingPrice;
  const hpp = calc.abc.totalPerUnitRounded;

  // Distribute monthly volume across realistic batch dates
  const d1 = Math.max(1, Math.round(totalSold * 0.4));
  const d2 = Math.max(1, Math.round(totalSold * 0.3));
  const d3 = Math.max(0, totalSold - d1 - d2);

  const events = new Map();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const candidates = [
    { day: 1, units: d1, code: "#BATCH-2026-11", status: "Selesai / Terkirim" },
    { day: Math.min(8, daysInMonth), units: d2, code: "#BATCH-2026-12", status: "Produksi Selesai" },
    { day: Math.min(15, daysInMonth), units: d3 || Math.max(1, Math.round(totalSold * 0.25)), code: "#BATCH-2026-13", status: "Terjadwal Kirim" },
  ];

  candidates.forEach((c) => {
    if (c.units > 0) {
      events.set(c.day, {
        ...c,
        productName: product.name,
        revenue: c.units * price,
        hppTotal: c.units * hpp,
        profit: c.units * Math.round(calc.pricing.activeNetProfitPerUnit),
      });
    }
  });
  return events;
}

/* ---------------- MENU 1: TAMPILAN / DASHBOARD ---------------- */
function renderDashboard(portfolio) {
  const { product, calc } = portfolio.activeEntry;
  const unit = esc(product.unitName || "tas");
  const marginPct = (calc.pricing.activeGrossMarginRatio * 100).toFixed(1);
  const tradDiff = Math.round(calc.traditional.totalPerUnit - calc.abc.totalPerUnitRounded);
  const monthNames = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember",
  ];
  const shortMonths = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

  const firstDay = new Date(calendarYear, calendarMonth, 1);
  const startWeekday = (firstDay.getDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(calendarYear, calendarMonth + 1, 0).getDate();
  const prevMonthDays = new Date(calendarYear, calendarMonth, 0).getDate();
  const eventsMap = getBatchEventsForMonth(portfolio, calendarYear, calendarMonth);

  const cells = [];
  for (let i = startWeekday - 1; i >= 0; i--) {
    cells.push({ day: prevMonthDays - i, outside: true });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ day: d, outside: false, event: eventsMap.get(d) || null });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ day: cells.length - (startWeekday + daysInMonth) + 1, outside: true });
  }

  const clampedSelectedDay = Math.min(selectedCalendarDay, daysInMonth);
  const selectedEvent = eventsMap.get(clampedSelectedDay);
  const scheduledTotalUnits = Array.from(eventsMap.values()).reduce((s, e) => s + e.units, 0);
  const projectedRevenue = scheduledTotalUnits * calc.pricing.activeSellingPrice;

  return `
    <div class="p-3.5 sm:p-6 md:p-8 space-y-5 sm:space-y-6 max-w-7xl w-full mx-auto">
      <!-- Hero Section & Quick Actions -->
      <section class="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/90 shadow-2xs">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-5">
          <div class="space-y-2 max-w-3xl">
            <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200/80 text-brand-primary text-[10px] sm:text-[11px] font-bold uppercase tracking-wider">
              <span class="w-2 h-2 rounded-full bg-brand-primary"></span>
              Ringkasan Statistik Usaha
            </div>
            <h1 class="font-display text-xl sm:text-[26px] font-bold text-slate-900 tracking-tight leading-snug">
              Dashboard Statistik &amp; Ringkasan Biaya
            </h1>
            <p class="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Pantau kondisi HPP saat ini, total penjualan bulanan, laba bersih, dan aktivitas penjualan untuk produk
              <strong class="text-slate-900 font-semibold">${esc(product.name)}</strong>.
            </p>
          </div>
          <div class="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3 shrink-0">
            <button
              type="button"
              id="btn-export-csv"
              class="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 hover:border-slate-400 transition-colors shadow-2xs"
            >
              <svg class="w-4 h-4 text-slate-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path>
              </svg>
              <span>Unduh CSV</span>
            </button>
            <button
              type="button"
              data-goto="calculator"
              class="inline-flex items-center justify-center gap-1.5 px-3 sm:px-5 py-2.5 text-xs font-bold text-white bg-brand-primary hover:bg-brand-700 rounded-xl shadow-sm shadow-emerald-900/20 transition-all"
            >
              <span>Buka Kalkulator</span>
              <svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path d="M14 5l7 7m0 0l-7 7m7-7H3" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path>
              </svg>
            </button>
          </div>
        </div>
      </section>

      <!-- 4 Key Metrics Grid (2x2 on mobile) -->
      <section class="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <!-- Total Penjualan -->
        <article class="bg-white rounded-xl p-3.5 sm:p-5 border border-slate-200/90 shadow-2xs flex flex-col justify-between hover:border-emerald-300 transition-colors">
          <div>
            <div class="flex items-center justify-between gap-1 text-[10px] sm:text-xs text-slate-500 font-semibold mb-1.5 sm:mb-2">
              <span class="uppercase tracking-wider truncate">Total Penjualan</span>
              <span class="inline-flex items-center px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold bg-emerald-50 text-brand-primary border border-emerald-200 shrink-0">
                ${calc.soldUnits} ${unit}
              </span>
            </div>
            <div class="font-mono text-base sm:text-2xl font-extrabold text-slate-900 tracking-tight truncate">
              ${rpCompact(calc.profitPlan.monthlyRevenue)}
            </div>
          </div>
          <div class="mt-3 sm:mt-4 pt-2.5 sm:pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] sm:text-xs text-slate-600">
            <span class="truncate">Vol: <strong class="font-semibold text-slate-800">${calc.monthlyUnits} ${unit}</strong></span>
            <span class="text-brand-primary font-bold inline-flex items-center gap-0.5 shrink-0">
              <svg class="w-3 h-3 sm:w-3.5 sm:h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path>
              </svg>
              Aktif
            </span>
          </div>
        </article>

        <!-- Harga Jual -->
        <article class="bg-white rounded-xl p-3.5 sm:p-5 border border-slate-200/90 shadow-2xs flex flex-col justify-between hover:border-emerald-300 transition-colors">
          <div>
            <div class="flex items-center justify-between gap-1 text-[10px] sm:text-xs text-slate-500 font-semibold mb-1.5 sm:mb-2">
              <span class="uppercase tracking-wider truncate">Harga Jual</span>
              <span class="inline-flex items-center px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                /${unit}
              </span>
            </div>
            <div class="font-mono text-base sm:text-2xl font-extrabold text-slate-900 tracking-tight truncate">
              ${rpCompact(calc.pricing.activeSellingPrice)}
            </div>
          </div>
          <div class="mt-3 sm:mt-4 pt-2.5 sm:pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] sm:text-xs text-slate-600">
            <span class="truncate">Markup: <strong class="font-semibold text-slate-800">${calc.pricing.costPlus.marginPct}%</strong></span>
            <span class="text-slate-400 text-[10px] sm:text-[11px] shrink-0">${product.pricing.pricingModel === "value_based" ? "Nilai+" : "Cost+"}</span>
          </div>
        </article>

        <!-- Total Biaya (HPP) -->
        <article class="bg-white rounded-xl p-3.5 sm:p-5 border border-slate-200/90 shadow-2xs flex flex-col justify-between hover:border-emerald-300 transition-colors">
          <div>
            <div class="flex items-center justify-between gap-1 text-[10px] sm:text-xs text-slate-500 font-semibold mb-1.5 sm:mb-2">
              <span class="uppercase tracking-wider truncate">HPP / Bulan</span>
              <span class="inline-flex items-center px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                ${rpCompact(calc.abc.totalPerUnitRounded)}
              </span>
            </div>
            <div class="font-mono text-base sm:text-2xl font-extrabold text-slate-900 tracking-tight truncate">
              ${rpCompact(calc.abc.totalMonthlyExact)}
            </div>
          </div>
          <div class="mt-3 sm:mt-4 pt-2.5 sm:pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] sm:text-xs gap-1">
            <span class="text-slate-500 truncate hidden sm:inline">Tradisional: <span class="line-through text-slate-400">${rpCompact(calc.traditional.totalPerUnit)}</span></span>
            <span class="text-slate-500 truncate sm:hidden">Trad: ${rpCompact(calc.traditional.totalPerUnit)}</span>
            <span class="text-brand-primary font-bold bg-emerald-50 px-1.5 py-0.5 rounded text-[10px] sm:text-[11px] shrink-0">
              ${tradDiff >= 0 ? `Hemat ${rpCompact(tradDiff)}` : `+${rpCompact(Math.abs(tradDiff))}`}
            </span>
          </div>
        </article>

        <!-- Keuntungan (Laba) -->
        <article class="bg-gradient-to-b from-white to-emerald-50/40 rounded-xl p-3.5 sm:p-5 border border-slate-200/90 shadow-2xs flex flex-col justify-between hover:border-emerald-300 transition-colors">
          <div>
            <div class="flex items-center justify-between gap-1 text-[10px] sm:text-xs text-slate-500 font-semibold mb-1.5 sm:mb-2">
              <span class="uppercase tracking-wider truncate">Laba Bersih</span>
              <span class="inline-flex items-center px-1.5 sm:px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold bg-emerald-100 text-brand-primary border border-emerald-300 shrink-0">
                ${marginPct}%
              </span>
            </div>
            <div class="font-mono text-base sm:text-2xl font-extrabold ${calc.profitPlan.monthlyNetProfit >= 0 ? "text-brand-primary" : "text-rose-600"} tracking-tight truncate">
              ${rpCompact(calc.profitPlan.monthlyNetProfit)}
            </div>
          </div>
          <div class="mt-3 sm:mt-4 pt-2.5 sm:pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] sm:text-xs text-slate-600">
            <span class="truncate"><strong class="font-semibold text-slate-800">${rpCompact(calc.pricing.activeNetProfitPerUnit)}</strong>/${unit}</span>
            <span class="${calc.healthTone === "good" ? "text-emerald-700" : calc.healthTone === "warn" ? "text-amber-600" : "text-rose-600"} font-semibold text-[10px] sm:text-[11px] shrink-0">
              ${esc(calc.healthStatus)}
            </span>
          </div>
        </article>
      </section>

      <!-- Calendar & Aktivitas ABC Aktif -->
      <section class="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6">
        <!-- Kalender Penjualan & Jadwal Batch -->
        <div class="lg:col-span-2 bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/90 shadow-2xs space-y-4 sm:space-y-5">
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <h2 class="text-sm sm:text-base font-bold text-slate-900">Kalender Penjualan &amp; Jadwal Batch</h2>
                <span class="px-2 py-0.5 text-[11px] font-bold rounded-md bg-emerald-100 text-brand-primary border border-emerald-200">
                  ${monthNames[calendarMonth]} ${calendarYear}
                </span>
              </div>
              <p class="text-xs text-slate-500 mt-0.5">Klik tanggal untuk melihat rincian penjualan &amp; jadwal produksi batch UMKM</p>
            </div>
            <div class="flex items-center gap-1.5 self-start sm:self-auto">
              <button type="button" id="btn-cal-prev" class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors" title="Bulan Sebelumnya">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7"></path>
                </svg>
              </button>
              <span class="text-xs font-bold text-slate-800 px-2 font-mono">${shortMonths[calendarMonth]} ${calendarYear}</span>
              <button type="button" id="btn-cal-next" class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors" title="Bulan Berikutnya">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"></path>
                </svg>
              </button>
            </div>
          </div>

          <div class="space-y-2">
            <div class="grid grid-cols-7 text-center text-[10px] sm:text-[11px] font-bold text-slate-400 uppercase tracking-wider py-1 border-b border-slate-100">
              <div>Sen</div><div>Sel</div><div>Rab</div><div>Kam</div><div>Jum</div>
              <div class="text-emerald-700">Sab</div><div>Min</div>
            </div>
            <div class="grid grid-cols-7 gap-1 sm:gap-1.5 text-xs text-center">
              ${cells
                .map((c) => {
                  if (c.outside) {
                    return `<div class="p-1.5 sm:p-2 rounded-lg bg-slate-50/50 text-slate-300 font-medium min-h-[42px] sm:min-h-[48px] flex items-start justify-center">${c.day}</div>`;
                  }
                  const isSelected = c.day === clampedSelectedDay;
                  const hasEv = Boolean(c.event);
                  const cls = isSelected
                    ? "bg-brand-primary text-white font-bold shadow-xs"
                    : hasEv
                    ? "bg-emerald-50/80 border border-emerald-200/80 hover:border-emerald-400 text-slate-800 font-bold"
                    : "border border-slate-100 hover:border-emerald-300 text-slate-700 font-medium";
                  return `
                    <button
                      type="button"
                      data-cal-day="${c.day}"
                      class="p-1.5 sm:p-2 rounded-lg transition-colors flex flex-col items-center justify-between min-h-[42px] sm:min-h-[48px] ${cls}"
                    >
                      <span class="text-[11px] sm:text-xs leading-none">${c.day}</span>
                      ${
                        hasEv
                          ? `<span class="text-[8px] sm:text-[9px] px-1 py-0.5 rounded leading-none mt-1 font-semibold ${
                              isSelected ? "bg-white/20 text-white" : "text-brand-primary"
                            }">${c.event.units}u</span>`
                          : ""
                      }
                    </button>`;
                })
                .join("")}
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <button
              type="button"
              data-open-daily="${clampedSelectedDay}"
              class="text-left p-3.5 bg-emerald-50/80 rounded-xl border border-emerald-200/80 hover:border-emerald-400 transition-colors"
            >
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-semibold text-brand-primary uppercase tracking-wider">Terpilih</span>
                <span class="w-2 h-2 rounded-full bg-brand-primary"></span>
              </div>
              <span class="text-sm font-extrabold text-slate-900 mt-1 block">${clampedSelectedDay} ${shortMonths[calendarMonth]} ${calendarYear}</span>
              <span class="text-[11px] text-slate-600">
                ${selectedEvent ? `${selectedEvent.code} (${selectedEvent.units} ${unit}) &bull; Lihat detail &rarr;` : `Ketuk untuk rincian harian &rarr;`}
              </span>
            </button>

            <div class="grid grid-cols-2 sm:contents gap-3">
              <div class="p-3.5 bg-slate-50 rounded-xl border border-slate-100">
                <span class="text-[10px] sm:text-[11px] font-semibold text-slate-500 block uppercase tracking-wider">Terjadwal</span>
                <span class="text-sm font-extrabold text-slate-900 mt-1 block">${scheduledTotalUnits} ${esc(product.unitName || "Tas")}</span>
                <span class="text-[11px] text-brand-primary font-semibold">${eventsMap.size} siklus batch</span>
              </div>

              <div class="p-3.5 bg-slate-50 rounded-xl border border-slate-100">
                <span class="text-[10px] sm:text-[11px] font-semibold text-slate-500 block uppercase tracking-wider">Proyeksi Omzet</span>
                <span class="text-sm font-extrabold text-slate-900 mt-1 block font-mono">${rpCompact(projectedRevenue)}</span>
                <span class="text-[11px] text-slate-500">Margin: ${marginPct}%</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Aktivitas ABC Aktif -->
        <div class="bg-white rounded-2xl p-6 border border-slate-200/90 shadow-2xs flex flex-col justify-between">
          <div>
            <div class="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 class="text-base font-bold text-slate-900">Aktivitas ABC Aktif</h2>
              <button type="button" data-goto="costpools" class="text-xs font-semibold text-brand-primary hover:underline">
                Detail &rarr;
              </button>
            </div>
            <ul class="mt-4 space-y-3.5 text-xs">
              ${calc.abc.activityRows
                .map(
                  (a) => `
                <li class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
                    <span class="font-medium text-slate-700 truncate">${esc(a.name)}</span>
                  </div>
                  <span class="font-mono font-bold text-slate-900 shrink-0">${rpCompact(a.costPerUnit)} / unit</span>
                </li>`
                )
                .join("")}
            </ul>
          </div>

          <div class="mt-6 p-3.5 bg-emerald-50/70 border border-emerald-200/60 rounded-xl">
            <div class="flex items-start gap-2.5">
              <svg class="w-4 h-4 text-brand-primary mt-0.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path>
              </svg>
              <p class="text-[11px] text-slate-700 leading-snug">
                <strong class="font-semibold text-brand-primary">Tips HPP:</strong> Gunakan menu <em>Kalkulator &gt; Aktivitas ABC</em> untuk simulasi jika ada kenaikan biaya listrik solder ataupun material daur ulang.
              </p>
            </div>
          </div>
        </div>
      </section>

      <!-- Catatan Aktivitas Batch & Penjualan Terakhir -->
      <section class="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
        <div class="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 class="text-base font-bold text-slate-900">Catatan Aktivitas Batch &amp; Penjualan Terakhir</h2>
            <p class="text-xs text-slate-500">Riwayat transaksi masuk dan perhitungan HPP batch berjalan</p>
          </div>
          <div class="flex items-center gap-2">
            <span class="text-xs font-semibold text-slate-500">Status Batch:</span>
            <span class="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-bold bg-green-100 text-green-800">
              Batch #26-B Aktif
            </span>
          </div>
        </div>
        <!-- Mobile Batch Cards -->
        <div class="sm:hidden p-4 space-y-3">
          ${Array.from(eventsMap.entries())
            .map(
              ([day, ev]) => `
            <button
              type="button"
              data-open-daily="${day}"
              class="w-full text-left p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 hover:border-emerald-300 transition-colors space-y-2"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="font-mono text-xs font-bold text-brand-primary">${esc(ev.code)}</span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">${ev.units} unit</span>
              </div>
              <div class="text-xs font-semibold text-slate-900">${esc(ev.productName)}</div>
              <div class="flex items-center justify-between pt-2 border-t border-slate-200/70 text-[11px] text-slate-500">
                <span>HPP: <strong class="font-mono text-slate-700">${rpCompact(calc.abc.totalPerUnitRounded)}</strong></span>
                <span>Total: <strong class="font-mono text-slate-900">${rpCompact(ev.revenue)}</strong></span>
              </div>
            </button>`
            )
            .join("")}
          <div class="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between text-xs font-bold">
            <span class="text-slate-700">Akumulasi (${calc.soldUnits} unit)</span>
            <span class="font-mono text-brand-primary">${rpCompact(calc.profitPlan.monthlyRevenue)}</span>
          </div>
        </div>

        <!-- Desktop Batch Table -->
        <div class="hidden sm:block overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider">
              <tr>
                <th class="py-3 px-5">Kode Batch</th>
                <th class="py-3 px-5">Nama Produk</th>
                <th class="py-3 px-5 text-center">Jumlah Output</th>
                <th class="py-3 px-5">HPP Realisasi / Unit</th>
                <th class="py-3 px-5">Harga Jual / Unit</th>
                <th class="py-3 px-5 text-right">Total Nilai</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 text-slate-700 font-medium">
              ${Array.from(eventsMap.entries())
                .map(
                  ([day, ev]) => `
                <tr class="hover:bg-slate-50/80 transition-colors cursor-pointer" data-open-daily="${day}">
                  <td class="py-3.5 px-5 font-mono font-bold text-brand-primary">${esc(ev.code)}</td>
                  <td class="py-3.5 px-5">${esc(ev.productName)}</td>
                  <td class="py-3.5 px-5 text-center font-semibold">${ev.units} unit</td>
                  <td class="py-3.5 px-5 font-mono">${rpCompact(calc.abc.totalPerUnitRounded)}</td>
                  <td class="py-3.5 px-5 font-mono">${rpCompact(calc.pricing.activeSellingPrice)}</td>
                  <td class="py-3.5 px-5 text-right font-mono font-bold text-slate-900">${rpCompact(ev.revenue)}</td>
                </tr>`
                )
                .join("")}
            </tbody>
            <tfoot class="bg-slate-50/70 border-t border-slate-200 text-xs font-bold text-slate-800">
              <tr>
                <td class="py-3 px-5" colspan="2">Akumulasi Bulan Ini</td>
                <td class="py-3 px-5 text-center text-brand-primary">${calc.soldUnits} unit</td>
                <td class="py-3 px-5 font-mono">${rpCompact(calc.abc.totalPerUnitRounded)} (Rata-rata)</td>
                <td class="py-3 px-5 font-mono">${rpCompact(calc.pricing.activeSellingPrice)}</td>
                <td class="py-3 px-5 text-right font-mono text-brand-primary font-extrabold text-sm">${rpCompact(calc.profitPlan.monthlyRevenue)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <!-- Katalog Produk & Varian Tas -->
      <section class="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-6 space-y-6">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div class="space-y-1">
            <div class="flex items-center gap-2.5 flex-wrap">
              <h2 class="text-base font-bold text-slate-900 tracking-tight">Katalog Produk &amp; Varian Tas</h2>
              <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-brand-primary border border-emerald-200">
                ${portfolio.productCalcs.length} Produk Aktif
              </span>
            </div>
            <p class="text-xs text-slate-500 max-w-2xl leading-relaxed">
              Daftar produk kerajinan daur ulang tutup botol, kode SKU, perbandingan HPP ABC vs Harga Jual, margin laba, serta simulasi BEP.
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              id="btn-add-product"
              class="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-brand-primary bg-emerald-50/80 border border-emerald-300 rounded-xl hover:bg-emerald-100/70 transition-colors"
            >
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"></path>
              </svg>
              <span>Tambah Produk Baru</span>
            </button>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          ${portfolio.productCalcs
            .map(
              ({ product: p, calc: c }, idx) => `
            <article class="rounded-xl border ${
              p.id === state.activeProductId ? "border-emerald-300 ring-1 ring-emerald-200/70" : "border-slate-200"
            } hover:border-emerald-400 transition-colors bg-white flex flex-col justify-between p-4 shadow-2xs">
              <div class="space-y-3">
                <div class="space-y-2.5">
                  <div class="w-full h-40 rounded-lg overflow-hidden bg-slate-100 border border-slate-200">
                    ${productArtSvg(idx)}
                  </div>
                  <div>
                    <span class="text-[10px] font-mono font-bold text-slate-400 block uppercase">SKU: ${esc(p.sku)} &bull; ${esc(p.packLabel)}</span>
                    <h3 class="text-sm font-bold text-slate-900 leading-snug truncate" title="${esc(p.name)}">${esc(p.name)}</h3>
                  </div>
                </div>
                <div class="p-3 bg-slate-50/80 rounded-lg border border-slate-100 space-y-2 text-xs">
                  <div class="flex items-center justify-between">
                    <span class="text-slate-500">HPP (Metode ABC):</span>
                    <span class="font-bold text-slate-800 font-mono">${rpCompact(c.abc.totalPerUnitRounded)} / ${esc(p.unitName)}</span>
                  </div>
                  <div class="flex items-center justify-between">
                    <span class="text-slate-500">Harga Jual:</span>
                    <span class="font-bold text-slate-900 font-mono">${rpCompact(c.pricing.activeSellingPrice)} / ${esc(p.unitName)}</span>
                  </div>
                  <div class="pt-1.5 border-t border-slate-200/80 flex items-center justify-between">
                    <span class="text-brand-primary font-semibold">Margin Laba:</span>
                    <span class="font-bold text-brand-primary font-mono">${rpCompact(c.pricing.activeNetProfitPerUnit)} (${(c.pricing.activeGrossMarginRatio * 100).toFixed(1)}%)</span>
                  </div>
                </div>
                <div class="flex items-center gap-1.5 text-[11px] text-slate-600">
                  <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                  <span class="font-medium">Produksi Aktif &bull; ${c.soldUnits} ${esc(p.unitName)}/bln</span>
                </div>
              </div>
              <div class="mt-4 pt-3 border-t border-slate-100 flex items-center gap-2">
                <button
                  type="button"
                  data-open-drawer="${esc(p.id)}"
                  class="flex-1 text-center py-2 px-2 rounded-lg text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 transition-colors"
                >
                  Edit Formula
                </button>
                <button
                  type="button"
                  data-open-calc="${esc(p.id)}"
                  class="flex-1 text-center py-2 px-2 rounded-lg text-xs font-semibold text-brand-primary bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200 transition-colors"
                >
                  Kalkulator
                </button>
              </div>
            </article>`
            )
            .join("")}
        </div>
      </section>
    </div>
  `;
}

/* ---------------- MENU 2: KALKULATOR > BIAYA PRODUKSI ---------------- */
function renderCalculator(portfolio) {
  const { product, calc } = portfolio.activeEntry;
  const unit = esc(product.unitName || "tas");
  const pr = calc.pricing;
  const totalAbcExact = Math.max(1, calc.abc.totalPerUnitExact);
  const bblAbcTotal = calc.traditional.totalDirectMaterialExact;
  const laborPlusOther = Math.max(0, totalAbcExact - bblAbcTotal - calc.traditional.totalOverhead);

  let elecCounter = 0;

  return `
    <!-- Top Header Title Bar -->
    <div class="px-4 sm:px-8 pt-6 pb-5 bg-white border-b border-slate-200/80">
      <div class="max-w-6xl mx-auto">
        <div class="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-emerald-50 text-brand-700 text-xs font-semibold mb-2">
          <svg class="w-3.5 h-3.5 text-brand-600" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24">
            <rect height="14" rx="2" ry="2" width="20" x="2" y="3"></rect>
            <line x1="8" x2="16" y1="21" y2="21"></line>
            <line x1="12" x2="12" y1="17" y2="21"></line>
          </svg>
          Kalkulator Biaya Produksi &amp; Harga Jual
        </div>
        <h1 class="font-display text-2xl font-bold text-slate-900 tracking-tight">Kalkulator HPP ABC &amp; Penentuan Harga Jual</h1>
        <p class="text-xs text-slate-500 mt-1 max-w-3xl leading-relaxed">
          Catat bahan baku langsung, overhead pabrik, tenaga kerja, aktivitas ABC, hingga rekomendasi harga jual secara otomatis.
        </p>
      </div>
    </div>

    <div class="p-3.5 sm:p-8 space-y-5 sm:space-y-6 max-w-6xl w-full mx-auto">
      <!-- SECTION 1: PRODUK TERSEDIA + VOLUME & PERIODE -->
      <section class="bg-white rounded-2xl p-4 sm:p-6 border border-slate-200/80 shadow-2xs space-y-4">
        <div class="grid grid-cols-2 lg:grid-cols-12 gap-3 sm:gap-4 items-end">
          <div class="col-span-2 lg:col-span-6">
            <label class="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2" for="calc-product-name-input">
              Produk Tersedia
            </label>
            <div class="relative">
              <input
                id="calc-product-name-input"
                type="text"
                data-focus-key="calc-prod-name"
                value="${esc(product.name)}"
                placeholder="CONTOH: TAS TUTUP BOTOL DAUR ULANG"
                class="w-full rounded-xl border border-slate-300 py-3 px-4 pr-10 text-sm font-semibold text-slate-800 placeholder-slate-400 focus:border-brand-600 focus:ring-2 focus:ring-brand-500/20 outline-none transition-all shadow-2xs uppercase"
              />
              <span class="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path>
                </svg>
              </span>
            </div>
          </div>

          <div class="lg:col-span-3">
            <label class="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2" for="calc-batch-size">
              Volume (${unit}/bulan)
            </label>
            <input
              type="text" inputmode="decimal" autocomplete="off"
              min="1"
              id="calc-batch-size"
              data-focus-key="calc-batch-size"
              value="${product.batchSize}"
              class="w-full font-mono rounded-xl border border-slate-300 py-3 px-4 text-sm font-bold text-slate-800 focus:border-brand-600 focus:ring-2 focus:ring-brand-500/20 outline-none text-left"
            />
          </div>

          <div class="lg:col-span-3">
            <label class="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2" for="calc-period-months">
              Periode (1&ndash;12 Bulan)
            </label>
            <select
              id="calc-period-months"
              class="w-full rounded-xl border border-slate-300 py-3 px-3 text-sm font-semibold text-slate-800 focus:border-brand-600 focus:ring-2 focus:ring-brand-500/20 outline-none"
            >
              ${Array.from({ length: 12 }, (_, i) => i + 1)
                .map(
                  (m) =>
                    `<option value="${m}" ${calc.periodMonths === m ? "selected" : ""}>${m} Bulan (${m * calc.monthlyUnits} ${unit})</option>`
                )
                .join("")}
            </select>
          </div>
        </div>

        ${
          state.products.length > 1
            ? `<div class="flex items-center gap-2 pt-2 border-t border-slate-100">
                 <span class="text-xs font-semibold text-slate-500">Pilih SKU lain:</span>
                 <select id="calc-product-select" class="text-xs font-semibold rounded-lg border-slate-300 py-1.5 px-3">
                   ${state.products
                     .map(
                       (p) =>
                         `<option value="${esc(p.id)}" ${p.id === product.id ? "selected" : ""}>${esc(p.name)} (${esc(p.sku)})</option>`
                     )
                     .join("")}
                 </select>
               </div>`
            : ""
        }
        <p class="text-[11px] text-slate-400">
          Kode SKU: <strong class="font-mono text-slate-600">${esc(product.sku)}</strong> &bull; Total produksi periode: <strong class="text-slate-600">${calc.totalPeriodUnits} ${unit}</strong>
        </p>
      </section>

      <!-- SECTION 2: a. BAHAN BAKU LANGSUNG -->
      <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
        <div class="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <div class="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path>
              </svg>
            </div>
            <div>
              <h2 class="text-sm font-bold text-slate-900">Biaya Produksi &mdash; a. Bahan Baku Langsung</h2>
              <p class="text-xs text-slate-500">Isi nama barang, volume pemakaian, satuan (kg, buah, meter, pcs, pax), dan harga beli.</p>
            </div>
          </div>
          <button
            type="button"
            id="btn-calc-add-mat"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-brand-700 hover:bg-brand-800 transition-colors shadow-2xs"
          >
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path d="M12 4v16m8-8H4" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path>
            </svg>
            Tambah Barang
          </button>
        </div>

        <div class="p-6 space-y-4">
          ${calc.traditional.materialRows
            .map(
              (m) => `
            <div class="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3 relative">
              <button
                type="button"
                title="Hapus baris"
                data-del-mat="${esc(m.id)}"
                class="absolute top-3 right-3 text-slate-400 hover:text-rose-500 transition-colors p-1"
              >
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path d="M6 18L18 6M6 6l12 12" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path>
                </svg>
              </button>

              <div class="pr-7">
                <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Nama Barang</label>
                <input
                  type="text"
                  data-mat-id="${esc(m.id)}"
                  data-field="name"
                  data-focus-key="cm-name-${esc(m.id)}"
                  value="${esc(m.name)}"
                  class="w-full text-xs font-semibold rounded-lg border-slate-300 py-2 px-3 bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-500 outline-none"
                />
              </div>

              <div class="grid grid-cols-2 md:grid-cols-12 gap-3">
                <div class="col-span-1 md:col-span-4">
                  <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    ${m.calcMode === "yield" ? `1 Beli Untuk (${unit})` : "Volume"}
                  </label>
                  ${
                    m.calcMode === "yield"
                      ? `<input type="text" inputmode="decimal" autocomplete="off" min="0.1" step="0.1" data-mat-id="${esc(m.id)}" data-field="packQuantity" data-focus-key="cm-p-${esc(m.id)}" value="${m.packQuantity}"
                           class="w-full font-mono text-xs font-semibold rounded-lg border-slate-300 py-2 px-3 bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-500 outline-none text-left" />`
                      : `<input type="text" inputmode="decimal" autocomplete="off" min="0" step="0.1" data-mat-id="${esc(m.id)}" data-field="usagePerUnit" data-focus-key="cm-u-${esc(m.id)}" value="${m.usagePerUnit}"
                           class="w-full font-mono text-xs font-semibold rounded-lg border-slate-300 py-2 px-3 bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-500 outline-none text-left" />`
                  }
                </div>
                <div class="col-span-1 md:col-span-4">
                  <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Satuan</label>
                  <input
                    type="text"
                    placeholder="kg/buah"
                    data-mat-id="${esc(m.id)}"
                    data-field="usageUnit"
                    data-focus-key="cm-uu-${esc(m.id)}"
                    value="${esc(m.usageUnit)}"
                    class="w-full text-xs font-medium rounded-lg border-slate-300 py-2 px-3 bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-500 outline-none"
                  />
                </div>
                <div class="col-span-2 md:col-span-4">
                  <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Harga Beli</label>
                  <div class="relative">
                    <span class="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">Rp</span>
                    <input
                      type="text" inputmode="decimal" autocomplete="off"
                      min="0"
                      step="100"
                      data-mat-id="${esc(m.id)}"
                      data-field="purchasePrice"
                      data-focus-key="cm-price-${esc(m.id)}"
                      value="${m.purchasePrice}"
                      class="w-full font-mono text-xs font-bold rounded-lg border-slate-300 py-2 pl-9 pr-3 bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-500 outline-none text-left"
                    />
                  </div>
                </div>
              </div>

              <div class="pt-2.5 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div class="flex flex-wrap items-center gap-2.5">
                  <select class="text-[11.5px] font-medium rounded-lg border-slate-300 py-1 px-2 bg-white" data-mat-id="${esc(m.id)}" data-field="calcMode">
                    <option value="per_unit" ${m.calcMode === "per_unit" ? "selected" : ""}>Harga langsung / ${unit}</option>
                    <option value="yield" ${m.calcMode === "yield" ? "selected" : ""}>1 beli &divide; Volume (${unit})</option>
                    <option value="usage" ${m.calcMode === "usage" ? "selected" : ""}>Volume &divide; Isi Kemasan</option>
                  </select>
                  ${
                    m.calcMode === "usage"
                      ? `<span class="text-slate-500">Isi/${esc(m.purchaseUnit)}:</span>
                         <input type="text" inputmode="decimal" autocomplete="off" min="0.1" step="1" class="w-16 font-mono text-[11.5px] font-semibold rounded-lg border-slate-300 py-1 px-2 bg-white text-left"
                           data-mat-id="${esc(m.id)}" data-field="packQuantity" data-focus-key="cm-pk-${esc(m.id)}" value="${m.packQuantity}" />`
                      : ""
                  }
                  <label class="inline-flex items-center gap-1.5 cursor-pointer text-slate-600">
                    <input type="checkbox" class="rounded border-slate-300 text-brand-600 focus:ring-brand-500 h-3.5 w-3.5"
                      data-mat-id="${esc(m.id)}" data-field="includeInAbc" ${m.includeInAbc ? "checked" : ""} />
                    <span>Masuk ABC</span>
                  </label>
                  <label class="inline-flex items-center gap-1.5 cursor-pointer text-slate-500">
                    <input type="checkbox" class="rounded border-slate-300 text-brand-600 focus:ring-brand-500 h-3.5 w-3.5"
                      data-mat-id="${esc(m.id)}" data-field="roundToThousand" ${m.roundToThousand ? "checked" : ""} />
                    <span>Bulat Rp1rb (Trad.)</span>
                  </label>
                </div>
                <div class="font-mono text-xs font-bold text-slate-800">
                  ${rpCompact(m.traditionalCost)} / ${unit}
                  ${
                    Math.abs(m.exactCost - m.traditionalCost) > 1
                      ? `<span class="text-brand-700 ml-1">(ABC: ${rpCompact(m.exactCost)})</span>`
                      : ""
                  }
                </div>
              </div>
            </div>`
            )
            .join("")}
        </div>

        <div class="bg-slate-50/80 px-6 py-3.5 border-t border-slate-200 flex items-center justify-between">
          <span class="text-xs font-bold text-slate-600">Subtotal Bahan Baku Langsung:</span>
          <span class="font-mono text-sm font-extrabold text-slate-900">
            ${rpCompact(calc.traditional.totalDirectMaterial)} <span class="text-xs font-normal text-slate-500">/ ${unit}</span>
          </span>
        </div>
      </section>

      <!-- SECTION 3: b. BIAYA OVERHEAD PABRIK (BOP) -->
      <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
        <div class="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <div class="w-9 h-9 rounded-xl bg-emerald-50 text-brand-700 flex items-center justify-center">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path>
              </svg>
            </div>
            <div>
              <div class="flex items-center gap-2 flex-wrap">
                <h2 class="text-sm font-bold text-slate-900">Biaya Produksi &mdash; b. Biaya Overhead Pabrik</h2>
                <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Auto Synced
                </span>
              </div>
              <p class="text-xs text-slate-500">Listrik (daya &times; waktu pemakaian), air, dan biaya overhead operasional lainnya.</p>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-1.5">
            <button type="button" data-add-ovh="electricity" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-2xs transition-colors">
              <svg class="w-3.5 h-3.5 text-emerald-600" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>
              + Listrik
            </button>
            <button type="button" data-add-ovh="water" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-2xs transition-colors">
              <svg class="w-3.5 h-3.5 text-sky-600" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"></path></svg>
              + Air
            </button>
            <button type="button" data-add-ovh="other" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-2xs transition-colors">
              + Lainnya
            </button>
          </div>
        </div>

        <div class="p-6 space-y-5">
          ${calc.traditional.overheadRows
            .map((o, idx) => {
              const modCode = `ID-MOD-${String(idx + 1).padStart(2, "0")}`;
              if (o.category === "electricity") {
                elecCounter += 1;
                const isExpanded = expandedElectricityIds.has(o.id);
                const rateVal = Math.round(safeNumber(o.ratePerKwh));
                const costVal = Math.round(o.computedCostPerUnit);
                const kwhFormatted = (Number(o.computedKwh) || 0).toLocaleString("id-ID", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                });
                const rateFmt = rateVal.toLocaleString("id-ID");
                const costFmt = costVal.toLocaleString("id-ID");

                return `
                <div class="rounded-xl border border-slate-200 p-5 bg-white space-y-4 shadow-2xs">
                  <div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div class="flex items-center gap-2 flex-1 min-w-0">
                      <span class="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0"></span>
                      <svg class="w-4 h-4 text-emerald-600 shrink-0" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24">
                        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
                      </svg>
                      <input
                        type="text"
                        aria-label="Nama komponen listrik"
                        data-ovh-id="${esc(o.id)}"
                        data-field="name"
                        data-focus-key="co-name-${esc(o.id)}"
                        value="${esc(o.name)}"
                        class="w-full min-w-0 text-xs font-bold text-slate-800 bg-transparent border border-transparent hover:bg-slate-50 focus:bg-white focus:border-brand-600 rounded-md px-2 py-1 outline-none"
                      />
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                      <span class="text-[10px] font-mono font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">${modCode}</span>
                      <button type="button" class="text-slate-400 hover:text-rose-500 transition-colors p-1" data-del-ovh="${esc(o.id)}" title="Hapus">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path d="M6 18L18 6M6 6l12 12" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path>
                        </svg>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1" for="ovh-pool-${esc(o.id)}">
                      Jenis Proses Produksi
                    </label>
                    <select
                      id="ovh-pool-${esc(o.id)}"
                      data-ovh-id="${esc(o.id)}"
                      data-field="poolId"
                      class="w-full text-xs font-semibold rounded-lg border-slate-300 py-2 px-3 bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-500 outline-none"
                    >
                      ${poolOptionsHtml(o.poolId)}
                    </select>
                  </div>

                  <div class="grid grid-cols-2 gap-3 sm:gap-4">
                    <div>
                      <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1" for="ovh-watt-${esc(o.id)}">
                        Daya Listrik (Watt)
                      </label>
                      <div class="relative">
                        <input
                          type="text" inputmode="decimal" autocomplete="off"
                          min="0"
                          step="1"
                          id="ovh-watt-${esc(o.id)}"
                          ${o.useMonthlyBill ? "disabled" : ""}
                          data-ovh-id="${esc(o.id)}"
                          data-field="watt"
                          data-focus-key="co-w-${esc(o.id)}"
                          value="${o.watt}"
                          class="w-full font-mono text-xs font-semibold rounded-lg border-slate-300 py-2 px-3 pr-8 bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-500 outline-none disabled:opacity-50 text-left"
                        />
                        <span class="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono font-medium text-slate-400">W</span>
                      </div>
                    </div>
                    <div>
                      <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1" for="ovh-hours-${esc(o.id)}">
                        Waktu Pemakaian (Jam)
                      </label>
                      <div class="relative">
                        <input
                          type="text" inputmode="decimal" autocomplete="off"
                          min="0"
                          step="0.1"
                          id="ovh-hours-${esc(o.id)}"
                          ${o.useMonthlyBill ? "disabled" : ""}
                          data-ovh-id="${esc(o.id)}"
                          data-field="hoursPerUnit"
                          data-focus-key="co-h-${esc(o.id)}"
                          value="${o.hoursPerUnit}"
                          class="w-full font-mono text-xs font-semibold rounded-lg border-slate-300 py-2 px-3 pr-10 bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-500 outline-none disabled:opacity-50 text-left"
                        />
                        <span class="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono font-medium text-slate-400">Jam</span>
                      </div>
                    </div>
                  </div>

                  <div class="rounded-lg bg-slate-50 p-3.5 border border-slate-200/80 space-y-2">
                    <div class="flex items-center justify-between text-xs font-bold text-slate-700">
                      <span>Hasil Perhitungan Otomatis:</span>
                      <span class="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                        ${o.useMonthlyBill ? "Mode Tagihan" : "Auto Synced"}
                      </span>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1">
                      <div class="flex justify-between text-slate-600">
                        <span>Konsumsi Listrik:</span>
                        <span class="font-mono font-bold text-slate-800">${kwhFormatted} kWh</span>
                      </div>
                      <div class="flex justify-between text-slate-600">
                        <span>Tarif Listrik:</span>
                        <span class="font-mono font-bold text-slate-800">Rp ${rateFmt}/kWh</span>
                      </div>
                    </div>
                  </div>

                  <div class="flex items-center justify-between pt-1">
                    <span class="text-xs font-semibold text-slate-700">Biaya Listrik per ${unit}:</span>
                    <span class="font-mono text-lg font-extrabold text-emerald-700 tracking-tight">Rp ${costFmt}</span>
                  </div>

                  <div class="flex justify-center">
                    <button
                      type="button"
                      data-toggle-ovh-detail="${esc(o.id)}"
                      aria-expanded="${isExpanded ? "true" : "false"}"
                      title="Lihat rincian kalkulasi &amp; pengaturan tarif"
                      class="w-7 h-7 rounded-full border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-500 flex items-center justify-center transition-colors"
                    >
                      <svg class="w-3.5 h-3.5 transition-transform ${isExpanded ? "rotate-180" : ""}" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
                        <path d="m19 9-7 7-7-7" stroke-linecap="round" stroke-linejoin="round"></path>
                      </svg>
                    </button>
                  </div>

                  <div class="${isExpanded ? "" : "hidden"} rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-3 text-xs">
                    <div class="font-mono text-[11px] text-slate-600 space-y-1">
                      <div class="flex justify-between gap-2">
                        <span>Formula:</span>
                        <span>${o.useMonthlyBill ? `Tagihan Bulanan &divide; ${calc.monthlyUnits} ${unit}` : "(Watt / 1000) &times; Jam &times; Tarif"}</span>
                      </div>
                      <div class="flex justify-between gap-2">
                        <span>Perhitungan:</span>
                        <strong class="text-emerald-700">${
                          o.useMonthlyBill
                            ? `${rpCompact(o.computedMonthlyBill)} &divide; ${calc.monthlyUnits} = Rp ${costFmt}`
                            : `(${fmt(o.watt, 0)}/1000) &times; ${fmt(o.hoursPerUnit, 2)} &times; ${rateFmt} = Rp ${costFmt}`
                        }</strong>
                      </div>
                      <div class="flex justify-between gap-2">
                        <span>Estimasi / bulan (${calc.monthlyUnits} ${unit}):</span>
                        <span>${rpCompact(o.computedMonthlyBill)}/bln</span>
                      </div>
                    </div>

                    <div class="pt-2.5 border-t border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1" for="ovh-rate-${esc(o.id)}">Tarif Listrik (Rp/kWh)</label>
                        <input
                          type="text" inputmode="decimal" autocomplete="off"
                          min="0"
                          step="50"
                          id="ovh-rate-${esc(o.id)}"
                          ${o.useMonthlyBill ? "disabled" : ""}
                          data-ovh-id="${esc(o.id)}"
                          data-field="ratePerKwh"
                          data-focus-key="co-r-${esc(o.id)}"
                          value="${o.ratePerKwh}"
                          class="w-full font-mono text-xs font-bold rounded-lg border-slate-300 py-1.5 px-2.5 bg-white text-left"
                        />
                      </div>
                      <div>
                        <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1" for="ovh-bill-${esc(o.id)}">Tagihan / Bulan (Rp)</label>
                        <input
                          type="text" inputmode="decimal" autocomplete="off"
                          min="0"
                          step="500"
                          id="ovh-bill-${esc(o.id)}"
                          ${!o.useMonthlyBill ? "disabled" : ""}
                          data-ovh-id="${esc(o.id)}"
                          data-field="monthlyBill"
                          data-focus-key="co-mb-${esc(o.id)}"
                          value="${Math.round(o.computedMonthlyBill)}"
                          class="w-full font-mono text-xs font-bold rounded-lg border-slate-300 py-1.5 px-2.5 bg-white text-left"
                        />
                      </div>
                    </div>

                    <label class="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                      <input type="checkbox" class="rounded border-slate-300 text-brand-600 focus:ring-brand-500 h-3.5 w-3.5"
                        data-ovh-id="${esc(o.id)}" data-field="useMonthlyBill" ${o.useMonthlyBill ? "checked" : ""} />
                      <span>Hitung dari tagihan per bulan (bukan daya &times; waktu)</span>
                    </label>
                  </div>
                </div>`;
              }

              const isWater = o.category === "water";
              return `
                <div class="rounded-xl border border-slate-200 p-5 bg-white space-y-4 shadow-2xs">
                  <div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div class="flex items-center gap-2 flex-1 min-w-0">
                      <span class="w-2.5 h-2.5 rounded-full ${isWater ? "bg-sky-500" : "bg-amber-500"} shrink-0"></span>
                      <svg class="w-4 h-4 ${isWater ? "text-sky-600" : "text-amber-600"} shrink-0" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" viewBox="0 0 24 24">
                        ${isWater ? `<path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"></path>` : `<circle cx="12" cy="12" r="9"></circle><path d="M12 8v4l3 3"></path>`}
                      </svg>
                      <input
                        type="text"
                        aria-label="Nama komponen overhead"
                        data-ovh-id="${esc(o.id)}"
                        data-field="name"
                        data-focus-key="co-name-${esc(o.id)}"
                        value="${esc(o.name)}"
                        class="w-full min-w-0 text-xs font-bold text-slate-800 bg-transparent border border-transparent hover:bg-slate-50 focus:bg-white focus:border-sky-600 rounded-md px-2 py-1 outline-none"
                      />
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                      <span class="text-[10px] font-mono font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">${modCode}</span>
                      <button type="button" class="text-slate-400 hover:text-rose-500 transition-colors p-1" data-del-ovh="${esc(o.id)}" title="Hapus">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path d="M6 18L18 6M6 6l12 12" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path>
                        </svg>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                      ${isWater ? "Aktivitas / Keperluan Penggunaan Air" : "Aktivitas / Alokasi Overhead"}
                    </label>
                    <select data-ovh-id="${esc(o.id)}" data-field="poolId"
                      class="w-full text-xs font-semibold rounded-lg border-slate-300 py-2 px-3 bg-white focus:border-sky-600 focus:ring-1 focus:ring-sky-500 outline-none">
                      ${poolOptionsHtml(o.poolId)}
                    </select>
                  </div>

                  <div class="grid grid-cols-12 gap-3">
                    <div class="col-span-8">
                      <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                        ${isWater ? `Meter Kubik (m³) / Pemakaian per ${unit}` : `Pemakaian per ${unit}`}
                      </label>
                      <input
                        type="text" inputmode="decimal" autocomplete="off"
                        min="0"
                        step="${isWater ? "0.01" : "0.1"}"
                        data-ovh-id="${esc(o.id)}"
                        data-field="usageVolume"
                        data-focus-key="co-uv-${esc(o.id)}"
                        value="${o.usageVolume}"
                        class="w-full font-mono text-xs font-semibold rounded-lg border-slate-300 py-2 px-3 bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-500 outline-none text-left"
                      />
                    </div>
                    <div class="col-span-4">
                      <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Satuan</label>
                      <input
                        type="text"
                        data-ovh-id="${esc(o.id)}"
                        data-field="unitLabel"
                        data-focus-key="co-ul-${esc(o.id)}"
                        value="${esc(o.unitLabel)}"
                        class="w-full text-xs font-medium rounded-lg border-slate-300 py-2 px-3 bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-500 outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                      ${isWater ? "Tagihan Air per Bulan (Rp)" : "Tagihan Overhead per Bulan (Rp)"}
                    </label>
                    <div class="relative">
                      <span class="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">Rp</span>
                      <input
                        type="text" inputmode="decimal" autocomplete="off"
                        min="0"
                        step="500"
                        data-ovh-id="${esc(o.id)}"
                        data-field="monthlyBill"
                        data-focus-key="co-mb-${esc(o.id)}"
                        value="${o.monthlyBill}"
                        class="w-full font-mono text-xs font-bold rounded-lg border-slate-300 py-2 pl-9 pr-3 bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-500 outline-none text-left"
                      />
                    </div>
                    <p class="text-[11px] text-slate-400 mt-1 italic">
                      Dibagi otomatis dengan volume produksi ${calc.monthlyUnits} ${unit}/bulan.
                    </p>
                  </div>

                  <div class="flex items-center justify-between pt-2 border-t border-slate-100">
                    <span class="text-xs font-semibold text-slate-700">${isWater ? `Biaya Air per ${unit}:` : `Biaya Lainnya per ${unit}:`}</span>
                    <span class="font-mono text-base font-extrabold ${isWater ? "text-sky-700" : "text-amber-700"} tracking-tight">
                      ${rpCompact(o.computedCostPerUnit)} <span class="text-xs font-normal text-slate-500">/ ${unit}</span>
                    </span>
                  </div>
                </div>`;
            })
            .join("")}
        </div>

        <div class="bg-slate-50/80 px-6 py-3.5 border-t border-slate-200 flex items-center justify-between">
          <span class="text-xs font-bold text-slate-600">Subtotal Biaya Overhead Pabrik (BOP):</span>
          <span class="font-mono text-sm font-extrabold text-slate-900">
            ${rpCompact(calc.traditional.totalOverhead)} <span class="text-xs font-normal text-slate-500">/ ${unit} (${rpCompact(calc.traditional.totalMonthlyOverheadBill)}/bln)</span>
          </span>
        </div>
      </section>

      <!-- SECTION 4: c. BIAYA TENAGA KERJA -->
      <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
        <div class="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-3">
            <div class="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
              <svg class="w-5 h-5 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"></path>
              </svg>
            </div>
            <div>
              <h2 class="text-sm font-bold text-slate-900">Biaya Produksi &mdash; c. Biaya Tenaga Kerja</h2>
              <p class="text-xs text-slate-500">Masukkan jumlah orang, sistem bayaran (per jam / per hari / per produk), dan nominal.</p>
            </div>
          </div>
          <button
            type="button"
            id="btn-calc-add-labor"
            class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 shadow-2xs transition-colors"
          >
            + Tambah Tenaga
          </button>
        </div>

        <div class="p-6 space-y-4">
          ${calc.traditional.laborRows
            .map(
              (l) => `
            <div class="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3 relative">
              <button type="button" data-del-lab="${esc(l.id)}" title="Hapus baris"
                class="absolute top-3 right-3 text-slate-400 hover:text-rose-500 transition-colors p-1">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>
                </svg>
              </button>

              <div class="pr-7">
                <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Bagian / Peran</label>
                <input
                  type="text"
                  data-lab-id="${esc(l.id)}"
                  data-field="name"
                  data-focus-key="cl-name-${esc(l.id)}"
                  value="${esc(l.name)}"
                  class="w-full text-xs font-semibold rounded-lg border-slate-300 py-2 px-3 bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-500 outline-none"
                />
              </div>

              <div class="grid grid-cols-2 gap-3 sm:gap-4">
                <div>
                  <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Jml Orang</label>
                  <input
                    type="text" inputmode="decimal" autocomplete="off"
                    min="1"
                    data-lab-id="${esc(l.id)}"
                    data-field="workerCount"
                    data-focus-key="cl-wc-${esc(l.id)}"
                    value="${l.workerCount}"
                    class="w-full font-mono text-xs font-semibold rounded-lg border-slate-300 py-2 px-3 bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-500 outline-none text-left"
                  />
                </div>
                <div>
                  <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Sistem Bayaran</label>
                  <select data-lab-id="${esc(l.id)}" data-field="payType"
                    class="w-full text-xs font-semibold rounded-lg border-slate-300 py-2 px-3 bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-500 outline-none">
                    <option value="per_product" ${l.payType === "per_product" ? "selected" : ""}>Per Produk</option>
                    <option value="per_hour" ${l.payType === "per_hour" ? "selected" : ""}>Per Jam</option>
                    <option value="per_day" ${l.payType === "per_day" ? "selected" : ""}>Per Hari</option>
                  </select>
                </div>
              </div>

              <div class="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                <div>
                  <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Nominal (Rp)</label>
                  <div class="relative">
                    <span class="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">Rp</span>
                    <input
                      type="text" inputmode="decimal" autocomplete="off"
                      min="0"
                      step="500"
                      data-lab-id="${esc(l.id)}"
                      data-field="rate"
                      data-focus-key="cl-rate-${esc(l.id)}"
                      value="${l.rate}"
                      class="w-full font-mono text-xs font-bold rounded-lg border-slate-300 py-2 pl-9 pr-3 bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-500 outline-none text-left"
                    />
                  </div>
                </div>
                <div>
                  <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Alokasi Aktivitas ABC</label>
                  <select data-lab-id="${esc(l.id)}" data-field="poolId"
                    class="w-full text-xs font-semibold rounded-lg border-slate-300 py-2 px-3 bg-white focus:border-brand-600 focus:ring-1 focus:ring-brand-500 outline-none">
                    ${poolOptionsHtml(l.poolId)}
                  </select>
                </div>
              </div>

              <div class="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 font-medium">
                <div class="flex items-center gap-2">
                  ${
                    l.payType !== "per_product"
                      ? `<span>Durasi/${unit}:</span>
                         <input type="text" inputmode="decimal" autocomplete="off" min="0.1" step="0.25" class="w-16 font-mono text-xs font-semibold rounded-lg border-slate-300 py-1 px-2 bg-white text-left"
                           data-lab-id="${esc(l.id)}" data-field="workAmountPerUnit" data-focus-key="cl-amt-${esc(l.id)}" value="${l.workAmountPerUnit}" />
                         <span>${l.payType === "per_hour" ? "jam" : "hari"}</span>`
                      : `<span>Upah langsung per 1 ${unit}</span>`
                  }
                </div>
                <div>
                  Total Gaji Sebulan: <span class="font-mono font-semibold text-slate-700">${rpCompact(l.monthlySalaryTotal)}</span> &bull;
                  <strong class="font-mono text-slate-900 ml-1">${rpCompact(l.costPerUnit)}/${unit}</strong>
                </div>
              </div>
            </div>`
            )
            .join("")}
        </div>

        <div class="bg-slate-50/80 px-6 py-3.5 border-t border-slate-200 flex items-center justify-between">
          <span class="text-xs font-bold text-slate-600">
            Total Gaji Tenaga Kerja Sebulan: <span class="font-mono text-slate-900 font-extrabold">${rpCompact(calc.traditional.totalMonthlyLaborSalary)}</span>
          </span>
          <span class="font-mono text-sm font-extrabold text-slate-900">
            ${rpCompact(calc.traditional.totalDirectLabor)}<span class="text-xs font-normal text-slate-500">/${unit}</span>
          </span>
        </div>
      </section>

      <!-- SECTION 5: REKAPITULASI BIAYA PER UNIT -->
      <section class="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-6 space-y-5">
        <div class="flex items-center gap-3">
          <div class="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"></path>
            </svg>
          </div>
          <div>
            <h2 class="text-sm font-bold text-slate-900">Biaya per Unit (Kebutuhan 1 ${esc(product.name)})</h2>
            <p class="text-xs text-slate-500">Rincian volume bahan dan total biaya yang dibutuhkan untuk membuat 1 ${unit} produk.</p>
          </div>
        </div>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div class="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
            <p class="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">HPP / Unit (ABC)</p>
            <p class="font-mono text-xl font-extrabold text-brand-700 mt-0.5">${rpCompact(calc.abc.totalPerUnitRounded)}</p>
          </div>
          <div class="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <p class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Margin / Unit</p>
            <p class="font-mono text-xl font-extrabold text-slate-800 mt-0.5">${rpCompact(pr.activeNetProfitPerUnit)}</p>
          </div>
          <div class="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <p class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Tenaga Kerja / Unit</p>
            <p class="font-mono text-xl font-extrabold text-slate-800 mt-0.5">${rpCompact(calc.traditional.totalDirectLabor)}</p>
          </div>
          <div class="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <p class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">BOP / Unit</p>
            <p class="font-mono text-xl font-extrabold text-slate-800 mt-0.5">${rpCompact(calc.traditional.totalOverhead)}</p>
          </div>
        </div>

        <div class="space-y-2 pt-1">
          <p class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Kebutuhan Volume &amp; Biaya per 1 ${unit.toUpperCase()}:</p>
          <div class="flex flex-wrap gap-2 text-xs">
            ${calc.traditional.materialRows
              .map(
                (m) => `
              <span class="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-medium">
                ${esc(m.name)}: <strong class="text-slate-900">${fmt(m.unitVolumeDisplay, 2)} ${esc(m.usageUnit)} (${rpCompact(m.exactCost)})</strong>
              </span>`
              )
              .join("")}
            ${calc.traditional.overheadRows
              .map(
                (o) => `
              <span class="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 font-medium">
                ${esc(o.name)}: <strong class="text-slate-900">${
                  o.category === "electricity"
                    ? `${fmt(o.computedKwh, 2)} kWh`
                    : `${fmt(o.usageVolume, 2)} ${esc(o.unitLabel)}`
                } (${rpCompact(o.computedCostPerUnit)})</strong>
              </span>`
              )
              .join("")}
          </div>
        </div>
      </section>

      <!-- SECTION 6: BOTTOM DARK FOREST GREEN HPP SUMMARY FOOTER -->
      <section class="bg-gradient-to-br from-brand-900 via-brand-800 to-emerald-950 text-white rounded-2xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
        <div class="absolute -right-10 -bottom-10 w-64 h-64 bg-emerald-500/15 rounded-full blur-3xl pointer-events-none"></div>
        <div class="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div class="space-y-3">
            <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md text-[11px] font-semibold text-emerald-200 tracking-wide">
              <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              Kalkulasi Akhir Berdasarkan Metode ABC
            </div>
            <div>
              <span class="text-xs font-semibold text-emerald-100 tracking-wider uppercase">HPP Unit (ABC)</span>
              <div class="font-mono text-3xl sm:text-4xl font-black text-white tracking-tight flex items-baseline gap-2 mt-0.5">
                ${rpCompact(calc.abc.totalPerUnitRounded)}
                <span class="font-sans text-sm font-normal text-emerald-200">/ ${unit}</span>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 pt-1 text-xs text-emerald-100/90">
              <div class="px-2.5 py-1 rounded-md bg-white/10">
                Bahan Baku: <span class="font-mono font-bold text-white">${rpCompact(bblAbcTotal)}</span>
              </div>
              <div class="px-2.5 py-1 rounded-md bg-white/10">
                Overhead (BOP): <span class="font-mono font-bold text-white">${rpCompact(calc.traditional.totalOverhead)}</span>
              </div>
              <div class="px-2.5 py-1 rounded-md bg-white/10">
                Tenaga Kerja: <span class="font-mono font-bold text-white">${rpCompact(laborPlusOther)}</span>
              </div>
            </div>
          </div>

          <div class="flex flex-col sm:flex-row items-stretch md:items-center gap-3 shrink-0">
            <button
              type="button"
              data-goto="costpools"
              class="px-5 py-3 rounded-xl border border-white/20 bg-white/10 hover:bg-white/15 text-white font-semibold text-xs tracking-wide transition-all flex items-center justify-center gap-2"
            >
              <span>Lihat Aktivitas ABC</span>
            </button>
            <button
              type="button"
              id="btn-calc-to-pricing"
              class="px-6 py-3 rounded-xl bg-white text-brand-900 hover:bg-emerald-50 font-bold text-xs tracking-wide transition-all shadow-lg shadow-black/20 flex items-center justify-center gap-2"
            >
              <span>Simpan &amp; Lanjutkan ke Rekomendasi Harga</span>
              <svg class="w-4 h-4 text-brand-800" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path d="M14 5l7 7m0 0l-7 7m7-7H3" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path>
              </svg>
            </button>
          </div>
        </div>
      </section>
    </div>
  `;
}

/* ---------------- MENU 3: KALKULATOR > AKTIVITAS ABC ---------------- */
function renderCostPools(portfolio) {
  const { product, calc } = portfolio.activeEntry;
  const unit = esc(product.unitName || "tas");
  const rows = calc.abc.activityRows;
  const topDriver = [...rows].sort((a, b) => b.costPerUnit - a.costPerUnit)[0];
  const topShare =
    calc.abc.totalPerUnitExact > 0 && topDriver
      ? ((topDriver.costPerUnit / calc.abc.totalPerUnitExact) * 100).toFixed(1)
      : "0.0";
  const tradDiff = Math.round(calc.traditional.totalPerUnit - calc.abc.totalPerUnitRounded);
  const tradDiffPct =
    calc.traditional.totalPerUnit > 0
      ? Math.round((tradDiff / calc.traditional.totalPerUnit) * 100)
      : 0;

  const badgePalette = [
    "text-sky-800 bg-sky-50 border-sky-200",
    "text-amber-800 bg-amber-50 border-amber-200",
    "text-indigo-800 bg-indigo-50 border-indigo-200",
    "text-teal-800 bg-teal-50 border-teal-200",
  ];

  return `
    <!-- Header Breadcrumb & Actions -->
    <div class="bg-white border-b border-slate-200 px-4 sm:px-8 py-5">
      <div class="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <nav aria-label="Breadcrumb" class="flex items-center gap-2 text-xs text-slate-500 mb-1 font-medium">
            <button type="button" data-goto="calculator" class="hover:text-slate-800">Kalkulator Biaya Produksi &amp; HPP</button>
            <span>&rsaquo;</span>
            <span class="text-brand-700 font-semibold bg-brand-50 px-2 py-0.5 rounded">Aktivitas ABC</span>
          </nav>
          <h1 class="font-display text-xl font-bold text-slate-900 tracking-tight">Aktivitas &amp; Overhead Pabrik (BOP) Berbasis ABC</h1>
          <p class="text-xs text-slate-500 mt-0.5">
            Rekapitulasi alokasi biaya overhead pabrik dan tenaga kerja per aktivitas (Cost Driver) berdasarkan konsumsi sumber daya produksi.
          </p>
        </div>
        <div class="flex items-center gap-2.5 self-start md:self-auto">
          <button
            type="button"
            id="btn-open-pool-modal"
            class="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition shadow-2xs flex items-center gap-1.5"
          >
            <svg class="w-3.5 h-3.5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path>
            </svg>
            Atur Ulang Aktivitas
          </button>
          <button
            type="button"
            id="btn-add-pool"
            class="px-3.5 py-2 text-xs font-semibold text-white bg-brand-700 rounded-lg hover:bg-brand-800 transition shadow-2xs flex items-center gap-1.5"
          >
            + Tambah Aktivitas
          </button>
        </div>
      </div>
    </div>

    <div class="px-4 sm:px-8 py-6 pb-28 space-y-6 max-w-7xl mx-auto w-full">
      <!-- Dark Context Card -->
      <section class="bg-gradient-to-r from-emerald-900 to-slate-900 text-white rounded-2xl p-5 shadow-sm">
        <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div>
            <div class="flex items-center gap-2 text-[11px] font-bold text-emerald-300 tracking-wider uppercase mb-1">
              <span class="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              Produk Terpilih
            </div>
            <div class="flex flex-wrap items-center gap-3">
              <h2 class="text-lg font-bold text-white tracking-tight uppercase">${esc(product.name)} (${esc(product.sku)})</h2>
              <span class="bg-emerald-800/80 border border-emerald-600/50 text-emerald-200 text-xs px-2.5 py-0.5 rounded-full font-medium">
                Volume: ${calc.monthlyUnits} ${unit} / bln
              </span>
            </div>
            <p class="text-xs text-slate-300 mt-1">
              Dihitung otomatis memakai model ABC Multistage (Alokasi Driver Sumber Daya langsung ke Objek Biaya Produk).
            </p>
          </div>
          <div class="grid grid-cols-3 gap-2 sm:gap-4 border-t lg:border-t-0 lg:border-l border-white/10 pt-4 lg:pt-0 lg:pl-6">
            <div>
              <p class="text-[10px] sm:text-[11px] text-slate-300">Total Biaya ABC</p>
              <p class="font-mono text-xs sm:text-base font-extrabold text-emerald-300">${rpCompact(calc.abc.totalPerUnitRounded)} <span class="text-[10px] sm:text-xs font-normal text-slate-200">/ ${unit}</span></p>
            </div>
            <div>
              <p class="text-[10px] sm:text-[11px] text-slate-300">Cost Driver</p>
              <p class="text-xs sm:text-base font-extrabold text-white">${rows.length} Aktivitas</p>
            </div>
            <div>
              <p class="text-[10px] sm:text-[11px] text-slate-300">Selisih Trad.</p>
              <p class="font-mono text-xs sm:text-base font-extrabold text-emerald-400">${tradDiff >= 0 ? `-${rpCompact(tradDiff)}` : `+${rpCompact(Math.abs(tradDiff))}`}</p>
            </div>
          </div>
        </div>
      </section>

      <!-- Activity Cards List -->
      <section class="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div class="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
          <div class="flex items-center gap-3">
            <div class="w-9 h-9 rounded-xl bg-brand-50 text-brand-700 flex items-center justify-center border border-brand-100">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path>
              </svg>
            </div>
            <div>
              <h3 class="text-sm font-bold text-slate-900">Aktivitas dan BOP Berbasis ABC (Activity Based Costing)</h3>
              <p class="text-xs text-slate-500">Rekapitulasi per aktivitas (Cost Driver) berdasarkan konsumsi sumber daya tiap proses produksi.</p>
            </div>
          </div>
          <button
            type="button"
            data-open-pool-modal="true"
            class="text-xs font-semibold text-brand-700 hover:text-brand-800 bg-brand-50 hover:bg-brand-100 px-3 py-1.5 rounded-lg border border-brand-200 transition self-start sm:self-auto"
          >
            Atur Ulang Aktivitas
          </button>
        </div>

        <div class="divide-y divide-slate-100">
          ${rows
            .map((a, idx) => {
              const compSummary =
                a.components.length > 0
                  ? a.components.map((c) => c.name).slice(0, 3).join(" + ")
                  : "Belum ada komponen dialokasikan";
              const badgeCls = badgePalette[idx % badgePalette.length];
              return `
              <article class="p-6 hover:bg-slate-50/70 transition-colors">
                <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                  <div class="space-y-2 flex-1">
                    <div class="flex flex-wrap items-center gap-2.5">
                      <h4 class="text-sm font-bold text-slate-900">Aktivitas ${idx + 1}: ${esc(a.name)}</h4>
                      <span class="text-[10px] font-semibold border px-2 py-0.5 rounded-full ${badgeCls}">
                        Alokasi: ${esc(compSummary)}
                      </span>
                    </div>
                    <p class="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                      <span>${esc(a.simpleQuestion)}</span>
                      <span class="text-slate-300">&bull;</span>
                      <span class="font-medium text-slate-700">Driver: ${esc(a.driverName)}</span>
                    </p>
                    <div class="flex items-center gap-3 pt-1">
                      <span class="text-xs text-slate-500 font-medium">Volume Driver/${unit}:</span>
                      <input
                        type="text" inputmode="decimal" autocomplete="off"
                        min="0.1"
                        step="1"
                        aria-label="Volume driver per ${unit}"
                        data-driver-pool="${esc(a.id)}"
                        data-focus-key="cd-${esc(a.id)}"
                        value="${a.driverPerUnit}"
                        class="w-20 h-8 font-mono text-xs font-bold text-slate-800 border-slate-300 rounded-lg focus:ring-brand-500 focus:border-brand-500 bg-white shadow-inner text-left"
                      />
                      <span class="text-xs text-slate-400 font-medium">(${fmt(a.driverPerMonth, 0)} ${esc(a.capacityUnit.toLowerCase())} / bln)</span>
                    </div>
                  </div>
                  <div class="text-left lg:text-right shrink-0 lg:min-w-[220px]">
                    <div class="font-mono text-lg font-bold text-slate-900 tracking-tight">
                      ${rpCompact(a.costPerUnit)} <span class="font-sans text-xs font-medium text-slate-500">/ ${unit}</span>
                    </div>
                    <div class="font-mono text-[11px] text-slate-400 mt-0.5">${rpCompact(a.monthlyCost)} / bulan</div>
                    <div class="mt-2 font-mono text-xs font-semibold text-brand-700 bg-emerald-50 inline-block px-2.5 py-1 rounded border border-emerald-100">
                      Tarif Driver: ${rp(a.ratePerDriver, 2)} / ${esc(a.capacityUnit.toLowerCase())}
                    </div>
                  </div>
                </div>
              </article>`;
            })
            .join("")}
        </div>
      </section>

      <!-- Rekapitulasi Konsumsi & Pembebanan Biaya per Unit -->
      <section class="bg-white rounded-2xl border border-slate-200 shadow-2xs p-6 space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div class="flex items-center gap-2.5">
            <span class="p-2 rounded-lg bg-slate-100 text-slate-700">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path>
              </svg>
            </span>
            <div>
              <h3 class="text-sm font-bold text-slate-900">Rekapitulasi Konsumsi &amp; Pembebanan Biaya per Unit</h3>
              <p class="text-xs text-slate-500">Rincian volume bahan dan total biaya yang dibutuhkan untuk membuat 1 ${unit} produk daur ulang.</p>
            </div>
          </div>
          <span class="text-xs font-medium text-slate-500 bg-slate-100 px-3 py-1 rounded-full">Unit Model: 1 ${esc(product.unitName || "Tas")}</span>
        </div>

        <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div class="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
            <p class="text-xs text-slate-500 font-medium">Total Biaya ABC / Unit</p>
            <p class="font-mono text-lg font-extrabold text-brand-700 mt-1">${rpCompact(calc.abc.totalPerUnitRounded)} <span class="font-sans text-xs font-normal text-slate-500">/ ${unit}</span></p>
            <p class="text-[11px] text-slate-400 mt-0.5">Biaya ${calc.monthlyUnits} ${unit}: ${rpCompact(calc.abc.totalMonthlyExact)}</p>
          </div>
          <div class="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
            <p class="text-xs text-slate-500 font-medium">Driver Utama Terbesar</p>
            <p class="text-sm font-bold text-slate-800 mt-1 truncate">${esc(topDriver?.name || "-")}</p>
            <p class="text-[11px] text-indigo-600 font-medium mt-0.5">Kontribusi ${topShare}%</p>
          </div>
          <div class="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
            <p class="text-xs text-slate-500 font-medium">Komponen Terlacak</p>
            <p class="text-lg font-bold text-slate-800 mt-1">${calc.traditional.materialRows.filter((m) => m.includeInAbc).length + calc.traditional.laborRows.length + calc.traditional.overheadRows.length} Item</p>
            <p class="text-[11px] text-slate-400 mt-0.5">Masuk alokasi ABC</p>
          </div>
          <div class="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
            <p class="text-xs text-slate-500 font-medium">Efisiensi vs Tradisional</p>
            <p class="font-mono text-lg font-bold text-emerald-600 mt-1">${tradDiffPct >= 0 ? `+${tradDiffPct}%` : `${tradDiffPct}%`} <span class="font-sans text-xs font-normal text-slate-500">Akurat</span></p>
            <p class="text-[11px] text-slate-400 mt-0.5">Tradisional: ${rpCompact(calc.traditional.totalPerUnit)}</p>
          </div>
        </div>

        <div class="pt-1">
          <p class="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">Komponen Biaya per 1 ${unit}:</p>
          <div class="flex flex-wrap gap-2">
            ${rows
              .flatMap((a) => a.components)
              .map(
                (c) => `
              <span class="inline-flex items-center px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-800 border border-slate-200">
                ${esc(c.name)}: <strong class="ml-1 font-mono text-slate-900">${rpCompact(c.costPerUnit)}</strong>
              </span>`
              )
              .join("")}
          </div>
        </div>
      </section>
    </div>

    <!-- Sticky Bottom Action Bar -->
    <div class="sticky bottom-16 lg:bottom-0 bg-white/95 backdrop-blur-md border-t border-slate-200 px-4 sm:px-8 py-3 sm:py-3.5 z-20 shadow-lg">
      <div class="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-xl bg-brand-100 text-brand-800 flex items-center justify-center shrink-0">
            <svg class="w-5 h-5 text-brand-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path>
            </svg>
          </div>
          <div>
            <div class="flex items-center gap-2">
              <span class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Kalkulasi Total Aktivitas ABC</span>
              <span class="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-brand-100 text-brand-800">Tersinkronisasi</span>
            </div>
            <div class="flex flex-wrap items-baseline gap-2">
              <span class="text-sm sm:text-base font-extrabold text-slate-900">
                Total Beban ABC: <span class="font-mono text-brand-700">${rpCompact(calc.abc.totalPerUnitRounded)}</span> / ${unit}
              </span>
              <span class="text-xs text-slate-400 font-medium">
                | Biaya Bulanan (${calc.monthlyUnits} ${unit}): ${rpCompact(calc.abc.totalMonthlyExact)}
              </span>
            </div>
          </div>
        </div>

        <div class="flex items-center gap-3 shrink-0 w-full sm:w-auto">
          <button type="button" data-goto="calculator" class="flex-1 sm:flex-none px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition shadow-2xs">
            Kembali ke Biaya Produksi
          </button>
          <button type="button" id="btn-sync-abc" class="flex-1 sm:flex-none px-5 py-2 text-xs font-semibold text-white bg-brand-700 hover:bg-brand-800 rounded-lg transition shadow-sm flex items-center justify-center gap-1.5">
            <span>&#10003; Simpan &amp; Lanjut Harga Jual</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

/* ---------------- MENU 4: PENENTUAN HARGA JUAL & SIMULASI BEP ---------------- */
function renderProfitView(portfolio) {
  const { product, calc } = portfolio.activeEntry;
  const pr = calc.pricing;
  const pp = calc.profitPlan;
  const unit = esc(product.unitName || "tas");

  const denom = Math.max(1, pr.activeSellingPrice);
  const bblPct = Math.round((calc.traditional.totalDirectMaterialExact / denom) * 100);
  const btklPct = Math.round((calc.traditional.totalDirectLabor / denom) * 100);
  const bopPct = Math.round((calc.traditional.totalOverhead / denom) * 100);
  const labaPct = Math.max(0, 100 - bblPct - btklPct - bopPct);

  const maxProfit = Math.max(1, ...pp.simulationRows.map((r) => Math.abs(r.netProfit)));
  const simRows = [...pp.simulationRows];
  if (pp.targetSalesUnits && !simRows.some((r) => r.qty === pp.targetSalesUnits)) {
    const qty = pp.targetSalesUnits;
    const revenue = qty * pr.activeSellingPrice;
    const totalCost = qty * (pr.selectedCostPerUnit + pr.activeChannelFeeRp) + pp.fixedCost;
    simRows.push({
      qty,
      revenue,
      totalCost,
      netProfit: revenue - totalCost,
      isCurrentTarget: false,
      isGoalRow: true,
    });
    simRows.sort((a, b) => a.qty - b.qty);
  }

  return `
    <div class="max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 pb-28 space-y-6">
      <!-- Page Header -->
      <header class="space-y-2">
        <nav class="flex items-center gap-2 text-xs font-semibold text-slate-400">
          <span>RCRAFT</span>
          <span>&rsaquo;</span>
          <span class="text-brand-700">Penentuan Harga Jual &amp; Simulasi BEP</span>
        </nav>
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 class="font-display text-2xl font-extrabold text-slate-900 tracking-tight">Penentuan Harga Jual &amp; Simulasi Keuntungan</h1>
            <p class="text-sm text-slate-600 mt-1 max-w-3xl leading-relaxed">
              Atur margin keuntungan, perhitungkan biaya kanal penjualan, serta proyeksikan titik impas (BEP) dan target volume penjualan produk <strong class="text-slate-800">${esc(product.name)}</strong>.
            </p>
          </div>
          <div class="shrink-0">
            <select id="calc-cost-basis" class="text-xs font-semibold bg-white border border-slate-300 rounded-xl px-3 py-2 text-slate-700">
              <option value="abc" ${product.pricing.costBasis === "abc" ? "selected" : ""}>Basis: HPP ABC (${rpCompact(calc.abc.totalPerUnitRounded)})</option>
              <option value="traditional" ${product.pricing.costBasis === "traditional" ? "selected" : ""}>Basis: Tradisional (${rpCompact(calc.traditional.totalPerUnit)})</option>
            </select>
          </div>
        </div>
      </header>

      <!-- Section 1: Target Keuntungan & Strategi Harga -->
      <section class="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-2xs space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 class="text-base font-bold text-slate-900">Target Keuntungan &amp; Strategi Harga</h2>
            <p class="text-xs text-slate-500">Pilih skema penentuan margin laba atas biaya pokok produk (Cost-Plus atau Nilai Tambah).</p>
          </div>
          <div class="inline-flex p-1 bg-slate-100 rounded-xl text-xs font-semibold text-slate-600 self-start">
            <button
              type="button"
              data-pricing-model="cost_plus"
              class="px-4 py-1.5 rounded-lg transition ${product.pricing.pricingModel === "cost_plus" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500 hover:text-slate-800"}"
            >
              Cost-Plus
            </button>
            <button
              type="button"
              data-pricing-model="value_based"
              class="px-4 py-1.5 rounded-lg transition ${product.pricing.pricingModel === "value_based" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500 hover:text-slate-800"}"
            >
              Nilai Tambah
            </button>
          </div>
        </div>

        ${
          product.pricing.pricingModel === "cost_plus"
            ? `<div class="space-y-4">
                <div class="flex items-center justify-between text-sm">
                  <label class="font-bold text-slate-800" for="calc-margin-range">Target Keuntungan (%)</label>
                  <span class="font-mono text-emerald-700 font-bold text-sm bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-100">
                    ${pr.costPlus.marginPct}% (+${rpCompact(pr.costPlus.profitRaw)} / ${unit})
                  </span>
                </div>
                <div class="flex items-center gap-4">
                  <input type="range" min="0" max="100" step="1" id="calc-margin-range" value="${pr.costPlus.marginPct}"
                    class="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer" />
                  <div class="w-20 shrink-0">
                    <input type="text" inputmode="decimal" autocomplete="off" min="0" max="300" id="calc-margin-num" data-focus-key="calc-margin-num" value="${pr.costPlus.marginPct}"
                      class="w-full font-mono font-bold text-sm bg-slate-50 border border-slate-300 rounded-lg py-1.5 px-2 focus:ring-brand-500 focus:border-brand-500 text-left" />
                  </div>
                </div>
                <div class="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div class="flex items-center gap-2">
                    ${[10, 20, 35, 50]
                      .map(
                        (pct) => `
                      <button type="button" data-set-margin="${pct}"
                        class="px-3.5 py-1 text-xs rounded-lg transition ${
                          pr.costPlus.marginPct === pct
                            ? "font-bold bg-brand-700 text-white shadow-2xs"
                            : "font-semibold border border-slate-200 hover:bg-slate-50 text-slate-600"
                        }">${pct}%</button>`
                      )
                      .join("")}
                  </div>
                  <div class="flex items-center gap-2 text-xs">
                    <span class="text-slate-500 font-medium">Aturan Pembulatan:</span>
                    <select id="calc-rounding" class="text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-slate-700">
                      <option value="1" ${product.pricing.roundingStep === 1 ? "selected" : ""}>Tanpa Pembulatan</option>
                      <option value="100" ${product.pricing.roundingStep === 100 ? "selected" : ""}>Bulat Rp 100</option>
                      <option value="500" ${product.pricing.roundingStep === 500 ? "selected" : ""}>Bulat Rp 500</option>
                      <option value="1000" ${product.pricing.roundingStep === 1000 ? "selected" : ""}>Bulat Rp 1.000</option>
                    </select>
                  </div>
                </div>
              </div>`
            : `<div class="space-y-3">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select id="calc-vb-mode" class="text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg px-3 py-2">
                    <option value="custom" ${product.pricing.valueBasedBaseMode === "custom" ? "selected" : ""}>Dasar Kustom</option>
                    <option value="cost_basis" ${product.pricing.valueBasedBaseMode === "cost_basis" ? "selected" : ""}>Dari HPP (${rpCompact(pr.selectedCostPerUnit)})</option>
                  </select>
                  <input type="text" inputmode="decimal" autocomplete="off" min="0" step="500" id="calc-vb-base" data-focus-key="calc-vb-base"
                    ${product.pricing.valueBasedBaseMode !== "custom" ? "disabled" : ""}
                    value="${pr.valueBased.basePrice}"
                    class="font-mono text-xs font-bold bg-white border border-slate-300 rounded-lg px-3 py-2 disabled:opacity-50 text-left" />
                </div>
                <div class="space-y-2">
                  ${pr.valueBased.factors
                    .map(
                      (f) => `
                    <div class="flex items-center justify-between gap-3 p-3 rounded-xl border ${f.enabled ? "bg-emerald-50/60 border-emerald-200" : "bg-slate-50 border-slate-200"}">
                      <label class="flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                        <input type="checkbox" class="rounded border-slate-300 text-brand-600 focus:ring-brand-500 h-4 w-4"
                          data-vf-toggle="${esc(f.id)}" ${f.enabled ? "checked" : ""} />
                        <span>${esc(f.label)}</span>
                      </label>
                      <div class="flex items-center gap-2 text-xs">
                        <input type="text" inputmode="decimal" autocomplete="off" min="0" max="50" class="w-16 font-mono text-xs font-bold rounded-lg border-slate-300 py-1 px-2 text-left"
                          data-vf-pct="${esc(f.id)}" data-focus-key="vf-${esc(f.id)}" value="${f.percent}" />
                        <span>%</span>
                        <span class="font-mono font-bold text-brand-700 min-w-[78px] text-right">+${rpCompact(f.addedAmount)}</span>
                      </div>
                    </div>`
                    )
                    .join("")}
                </div>
              </div>`
        }

        <div class="pt-4 border-t border-slate-100 space-y-3">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold uppercase tracking-wider text-slate-500">Biaya Kanal Penjualan (Opsional)</span>
            <span class="font-mono text-xs font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">Admin Fee: ${pr.channelFeePct}%</span>
          </div>
          <div class="flex flex-wrap items-center gap-2.5">
            ${[
              { label: "Jual Langsung (0%)", sub: "", val: 0 },
              { label: "Marketplace (5%)", sub: "Shopee/Tokopedia", val: 5 },
              { label: "Live Commerce (8.5%)", sub: "TikTok Shop", val: 8.5 },
            ]
              .map(
                (c) => `
              <button type="button" data-channel-fee="${c.val}"
                class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs transition ${
                  pr.channelFeePct === c.val
                    ? "font-bold bg-brand-700 text-white shadow-2xs"
                    : "font-medium bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200"
                }">
                <span>${c.label}</span>
                ${c.sub ? `<span class="text-[10px] ${pr.channelFeePct === c.val ? "text-emerald-100" : "text-slate-400"}">${c.sub}</span>` : ""}
              </button>`
              )
              .join("")}
          </div>
        </div>
      </section>

      <!-- Section 2: Rekomendasi & Penentuan Harga Jual Hero Card -->
      <section class="bg-gradient-to-br from-emerald-50/70 via-white to-slate-50 rounded-2xl border-2 border-emerald-500/20 p-6 shadow-2xs space-y-6">
        <div class="flex flex-col sm:flex-row sm:items-baseline justify-between gap-3">
          <div>
            <span class="text-xs font-bold text-brand-700 uppercase tracking-widest block mb-1">Rekomendasi &amp; Penentuan Harga Jual</span>
            <div class="flex items-baseline gap-2">
              <span class="font-mono text-4xl font-extrabold text-brand-800 tracking-tight">${rpCompact(pr.activeSellingPrice)}</span>
              <span class="text-slate-500 text-sm font-medium">/ ${unit}</span>
            </div>
          </div>
          <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
            calc.profitPlan.isProfitablePerUnit
              ? "bg-emerald-100/90 text-emerald-900 border-emerald-300"
              : "bg-rose-100 text-rose-900 border-rose-300"
          }">
            <span>${calc.profitPlan.isProfitablePerUnit ? `&#10003; Margin Aman (${(pr.activeGrossMarginRatio * 100).toFixed(1)}%)` : "Rugi / Unit"}</span>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div class="bg-white/90 p-4 rounded-xl border border-slate-200/80 shadow-2xs">
            <span class="text-xs text-slate-500 font-semibold block mb-1">HPP Dasar (${product.pricing.costBasis === "traditional" ? "Tradisional" : "ABC"}):</span>
            <p class="font-mono text-lg font-bold text-slate-900">${rpCompact(pr.selectedCostPerUnit)}</p>
            <p class="text-[11px] text-slate-400 mt-0.5">Biaya pokok riil per ${unit}</p>
          </div>
          <div class="bg-white/90 p-4 rounded-xl border border-slate-200/80 shadow-2xs">
            <span class="text-xs text-slate-500 font-semibold block mb-1">Laba Bersih / ${unit}:</span>
            <p class="font-mono text-lg font-bold ${pr.activeNetProfitPerUnit >= 0 ? "text-emerald-700" : "text-rose-600"}">${rpCompact(pr.activeNetProfitPerUnit)}</p>
            <p class="text-[11px] text-emerald-600 font-medium mt-0.5">Margin Laba: ${(pr.activeGrossMarginRatio * 100).toFixed(1)}%</p>
          </div>
          <div class="bg-white/90 p-4 rounded-xl border border-slate-200/80 shadow-2xs">
            <span class="text-xs text-slate-500 font-semibold block mb-1">Biaya Kanal / Admin:</span>
            <p class="font-mono text-lg font-bold text-slate-700">${rpCompact(pr.activeChannelFeeRp)}</p>
            <p class="text-[11px] text-slate-400 mt-0.5">${pr.channelFeePct > 0 ? `Admin fee ${pr.channelFeePct}%` : "Kanal Penjualan Langsung"}</p>
          </div>
        </div>

        <div class="space-y-2 pt-2 border-t border-slate-200/60">
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-600">
            <span>Struktur Komposisi Harga Jual</span>
            <span class="text-[11px] text-slate-500 font-mono">BBL ${bblPct}% &bull; BTKL ${btklPct}% &bull; BOP ${bopPct}% &bull; Laba ${labaPct}%</span>
          </div>
          <div class="h-3 w-full bg-slate-200 rounded-full overflow-hidden flex shadow-inner">
            <div class="bg-emerald-600 h-full" style="width:${bblPct}%"></div>
            <div class="bg-blue-600 h-full" style="width:${btklPct}%"></div>
            <div class="bg-amber-500 h-full" style="width:${bopPct}%"></div>
            <div class="bg-indigo-600 h-full" style="width:${labaPct}%"></div>
          </div>
          <div class="flex flex-wrap items-center gap-4 text-xs pt-1 text-slate-600">
            <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-emerald-600"></span> Bahan Baku (${bblPct}%)</span>
            <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-blue-600"></span> Tenaga Kerja (${btklPct}%)</span>
            <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-amber-500"></span> Overhead BOP (${bopPct}%)</span>
            <span class="inline-flex items-center gap-1.5"><span class="w-2.5 h-2.5 rounded-full bg-indigo-600"></span> Laba Bersih (${labaPct}%)</span>
          </div>
        </div>
      </section>

      <!-- Section 3: Simulasi Batch & Titik Impas (BEP) -->
      <section class="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-2xs space-y-6">
        <div>
          <h2 class="text-base font-bold text-slate-900">Simulasi Batch &amp; Titik Impas (BEP)</h2>
          <p class="text-xs text-slate-500">Hitung target penjualan bulanan yang diperlukan untuk menutup biaya tetap serta meraih laba yang diinginkan.</p>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 bg-slate-50/80 rounded-xl border border-slate-100">
          <div>
            <label class="block text-xs font-bold text-slate-700 uppercase tracking-wide" for="pp-fixed">Biaya Tetap Operasional / Bulan (Rp)</label>
            <div class="mt-1 relative">
              <span class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 font-semibold text-xs">Rp</span>
              <input type="text" inputmode="decimal" autocomplete="off" min="0" step="50000" id="pp-fixed" data-focus-key="pp-fixed" value="${product.profitPlan.monthlyFixedCost}"
                class="pl-10 w-full font-mono text-sm font-semibold bg-white border border-slate-300 rounded-lg py-2 focus:ring-brand-500 focus:border-brand-500 text-left" />
            </div>
            <p class="text-[11px] text-slate-400 mt-1">Misal: sewa workshop, kuota internet, promosi berbayar</p>
          </div>
          <div>
            <label class="block text-xs font-bold text-slate-700 uppercase tracking-wide" for="pp-target">Target Laba Bersih / Bulan (Rp)</label>
            <div class="mt-1 relative">
              <span class="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 font-semibold text-xs">Rp</span>
              <input type="text" inputmode="decimal" autocomplete="off" min="0" step="100000" id="pp-target" data-focus-key="pp-target" value="${product.profitPlan.monthlyTargetProfit}"
                class="pl-10 w-full font-mono text-sm font-bold text-slate-900 bg-white border border-slate-300 rounded-lg py-2 focus:ring-brand-500 focus:border-brand-500 text-left" />
            </div>
            <p class="text-[11px] text-slate-400 mt-1">Keuntungan bersih yang diharapkan per bulan</p>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div class="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <span class="text-xs font-medium text-slate-500 block">Laba Volume Batch (${product.batchSize} ${unit}/bln)</span>
            <p class="font-mono text-lg font-bold ${pp.monthlyNetProfit >= 0 ? "text-emerald-700" : "text-rose-600"} mt-0.5">${rpCompact(pp.monthlyNetProfit)}</p>
            <span class="text-[11px] text-slate-400">Omzet: ${rpCompact(pp.monthlyRevenue)}</span>
          </div>
          <div class="p-4 rounded-xl bg-slate-50 border border-slate-200">
            <span class="text-xs font-medium text-slate-500 block">Titik Impas (BEP)</span>
            <div class="flex items-baseline gap-1 mt-0.5">
              <span class="font-mono text-lg font-bold text-slate-900">${pp.bepUnits === null ? "N/A" : pp.bepUnits}</span>
              <span class="text-xs font-semibold text-slate-600">${unit}</span>
            </div>
            <span class="text-[11px] text-slate-400">Biaya tetap ${rpCompact(pp.fixedCost)}</span>
          </div>
          <div class="p-4 rounded-xl bg-emerald-700 text-white shadow-sm">
            <span class="text-xs font-medium text-emerald-100 block">Target Penjualan / Bln</span>
            <div class="flex items-baseline gap-1 mt-0.5">
              <span class="font-mono text-xl font-extrabold text-white">${pp.targetSalesUnits === null ? "N/A" : pp.targetSalesUnits}</span>
              <span class="text-xs font-semibold text-emerald-100">${unit} / bulan</span>
            </div>
            <span class="text-[11px] text-emerald-200">Untuk laba ${rpCompact(pp.targetProfit)}</span>
          </div>
        </div>

        <!-- Bar Chart -->
        <div class="space-y-3 pt-2">
          <h3 class="text-sm font-bold text-slate-800">Grafik Proyeksi Laba per Volume Penjualan</h3>
          <div class="space-y-3 bg-slate-50/60 p-4 rounded-xl border border-slate-100">
            ${simRows
              .map((r) => {
                const w = Math.min(100, Math.max(4, Math.round((Math.abs(r.netProfit) / maxProfit) * 100)));
                const isTarget = pp.targetSalesUnits && r.qty === pp.targetSalesUnits;
                return `
                <div class="space-y-1 ${isTarget ? "bg-amber-50/70 p-2 rounded-lg border border-amber-200/80" : ""}">
                  <div class="flex justify-between text-xs font-semibold">
                    <span class="${isTarget ? "text-amber-900 font-bold" : "text-slate-700"}">
                      ${isTarget ? `&#9733; ${r.qty} ${unit} <span class="bg-amber-200 text-amber-900 text-[10px] px-1.5 py-0.5 rounded font-extrabold uppercase ml-1">Target Laba Bersih</span>` : `${r.qty} ${unit} ${r.isCurrentTarget ? '<span class="text-[10px] text-emerald-700 font-bold bg-emerald-100 px-1.5 py-0.5 rounded ml-1">Kapasitas Saat Ini</span>' : ""}`}
                    </span>
                    <span class="font-mono ${isTarget ? "text-emerald-800 font-extrabold" : r.netProfit < 0 ? "text-rose-600" : "text-slate-600"}">
                      ${rpCompact(r.netProfit)}
                    </span>
                  </div>
                  <div class="w-full ${isTarget ? "bg-amber-200/60 h-3" : "bg-slate-200 h-2.5"} rounded-full overflow-hidden">
                    <div class="${r.netProfit < 0 ? "bg-rose-500" : "bg-emerald-600"} h-full rounded-full" style="width:${w}%"></div>
                  </div>
                </div>`;
              })
              .join("")}
          </div>
        </div>

        <!-- Simulation Table & Mobile Cards -->
        <div class="space-y-3 pt-2">
          <h3 class="text-sm font-bold text-slate-800">Tabel Simulasi Volume Penjualan</h3>
          <!-- Mobile Cards -->
          <div class="sm:hidden space-y-2.5">
            ${simRows
              .map((r) => {
                const isTarget = pp.targetSalesUnits && r.qty === pp.targetSalesUnits;
                let statusBadge = `<span class="bg-slate-100 text-slate-600 text-[10px] font-semibold px-2 py-0.5 rounded">Simulasi</span>`;
                if (isTarget) {
                  statusBadge = `<span class="bg-emerald-600 text-white text-[10px] font-bold px-2 py-0.5 rounded">Target Tercapai &#10003;</span>`;
                } else if (r.isCurrentTarget) {
                  statusBadge = `<span class="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded">Kapasitas Saat Ini</span>`;
                } else if (r.netProfit < 0) {
                  statusBadge = `<span class="bg-rose-100 text-rose-700 text-[10px] font-semibold px-2 py-0.5 rounded">Rugi</span>`;
                } else if (pp.targetSalesUnits && r.qty > pp.targetSalesUnits) {
                  statusBadge = `<span class="bg-purple-100 text-purple-700 text-[10px] font-semibold px-2 py-0.5 rounded">Optimal</span>`;
                } else if (pp.targetSalesUnits && r.qty < pp.targetSalesUnits) {
                  statusBadge = `<span class="bg-slate-100 text-slate-600 text-[10px] font-semibold px-2 py-0.5 rounded">Dibawah Target</span>`;
                }
                return `
                <div class="p-3.5 rounded-xl border ${isTarget ? "border-amber-400 bg-amber-50/70" : r.isCurrentTarget ? "border-emerald-300 bg-emerald-50/40" : "border-slate-200 bg-slate-50/50"} space-y-2 text-xs">
                  <div class="flex items-center justify-between gap-2">
                    <strong class="text-slate-900">${isTarget ? `&#9733; ${r.qty} ${unit}` : `${r.qty} ${unit}`}</strong>
                    ${statusBadge}
                  </div>
                  <div class="grid grid-cols-3 gap-2 pt-1 border-t border-slate-200/70 text-[11px]">
                    <div>
                      <span class="text-slate-400 block">Omzet</span>
                      <span class="font-mono font-semibold text-slate-700">${rpCompact(r.revenue)}</span>
                    </div>
                    <div>
                      <span class="text-slate-400 block">Biaya</span>
                      <span class="font-mono text-slate-600">${rpCompact(r.totalCost)}</span>
                    </div>
                    <div class="text-right">
                      <span class="text-slate-400 block">Laba Bersih</span>
                      <span class="font-mono font-bold ${r.netProfit >= 0 ? "text-emerald-700" : "text-rose-600"}">${rpCompact(r.netProfit)}</span>
                    </div>
                  </div>
                </div>`;
              })
              .join("")}
          </div>

          <!-- Desktop Table -->
          <div class="hidden sm:block overflow-x-auto rounded-xl border border-slate-200">
            <table class="w-full text-xs text-left">
              <thead class="bg-slate-50 text-slate-600 font-bold uppercase tracking-wider border-b border-slate-200">
                <tr>
                  <th class="py-3 px-4">Terjual / Bulan</th>
                  <th class="py-3 px-4">Omzet Penjualan</th>
                  <th class="py-3 px-4">Total Biaya Produksi</th>
                  <th class="py-3 px-4">Estimasi Laba Bersih</th>
                  <th class="py-3 px-4 text-center">Status Target</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 font-medium">
                ${simRows
                  .map((r) => {
                    const isTarget = pp.targetSalesUnits && r.qty === pp.targetSalesUnits;
                    let statusBadge = `<span class="bg-slate-100 text-slate-600 text-[10px] font-semibold px-2 py-0.5 rounded">Simulasi</span>`;
                    if (isTarget) {
                      statusBadge = `<span class="bg-emerald-600 text-white text-[10px] font-bold px-2.5 py-0.5 rounded shadow-2xs">Target Tercapai &#10003;</span>`;
                    } else if (r.isCurrentTarget) {
                      statusBadge = `<span class="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded">Kapasitas Terpasang</span>`;
                    } else if (r.netProfit < 0) {
                      statusBadge = `<span class="bg-rose-100 text-rose-700 text-[10px] font-semibold px-2 py-0.5 rounded">Rugi</span>`;
                    } else if (pp.targetSalesUnits && r.qty > pp.targetSalesUnits) {
                      statusBadge = `<span class="bg-purple-100 text-purple-700 text-[10px] font-semibold px-2 py-0.5 rounded">Optimal</span>`;
                    } else if (pp.targetSalesUnits && r.qty < pp.targetSalesUnits) {
                      statusBadge = `<span class="bg-slate-100 text-slate-600 text-[10px] font-semibold px-2 py-0.5 rounded">Dibawah Target</span>`;
                    }
                    return `
                    <tr class="${isTarget ? "bg-amber-50/60 border-l-4 border-amber-500" : r.isCurrentTarget ? "bg-emerald-50/30" : "hover:bg-slate-50/70"} transition">
                      <td class="py-3 px-4 font-semibold text-slate-800">
                        ${isTarget ? `&#9733; ${r.qty} ${unit} <span class="text-[10px] text-amber-700 font-extrabold">(Target)</span>` : `${r.qty} ${unit} ${r.isCurrentTarget ? '<span class="text-[10px] text-emerald-700 font-semibold">(Saat Ini)</span>' : ""}`}
                      </td>
                      <td class="py-3 px-4 font-mono">${rpCompact(r.revenue)}</td>
                      <td class="py-3 px-4 font-mono text-slate-500">${rpCompact(r.totalCost)}</td>
                      <td class="py-3 px-4 font-mono font-bold ${r.netProfit >= 0 ? "text-emerald-700" : "text-rose-600"}">${rpCompact(r.netProfit)}</td>
                      <td class="py-3 px-4 text-center">${statusBadge}</td>
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>

    <!-- Sticky Bottom Action Bar -->
    <div class="sticky bottom-16 lg:bottom-0 bg-white/95 backdrop-blur-md border-t border-slate-200 py-3 sm:py-3.5 px-4 sm:px-8 z-20 shadow-lg">
      <div class="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <div class="w-2.5 h-2.5 rounded-full bg-emerald-500 ring-4 ring-emerald-100 shrink-0"></div>
          <div class="text-xs font-semibold text-slate-700">
            Harga Jual Ditetapkan:
            <span class="font-mono font-extrabold text-emerald-800 text-sm ml-1">${rpCompact(pr.activeSellingPrice)}</span>
            <span class="text-slate-400 font-normal">/ ${unit}</span>
            <span class="mx-2 text-slate-300">|</span>
            Target: <span class="font-bold text-slate-900">${pp.targetSalesUnits ?? "-"} ${unit}/bln</span>
          </div>
        </div>
        <div class="flex items-center gap-3 w-full sm:w-auto">
          <button type="button" data-goto="costpools" class="flex-1 sm:flex-none px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition border border-slate-200">
            Kembali ke Aktivitas ABC
          </button>
          <button type="button" id="btn-apply-price-dashboard" class="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-2 text-xs font-bold text-white bg-brand-700 hover:bg-brand-800 rounded-xl shadow-sm transition">
            <span>&#10003; Simpan &amp; Terapkan Harga ke Dashboard</span>
          </button>
        </div>
      </div>
    </div>
  `;
}

/* ---------------- HALAMAN AWAL / ACCESS VIEW (IMAGE 1) ---------------- */
function renderWelcomeView(portfolio) {
  const { product, calc } = portfolio.activeEntry;
  const marginPct = (calc.pricing.activeGrossMarginRatio * 100).toFixed(1);
  return `
    <div class="min-h-screen w-full bg-[#f8f9ff] flex flex-col justify-center">
      <div class="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-10">
        <!-- Top System Context Pill -->
        <div class="flex items-center justify-between mb-6 pb-2">
          <div class="flex items-center gap-3">
            <img src="./assets/rcraft-logo.jpg" alt="RCRAFT Logo" class="h-12 w-auto object-contain rounded-xl shadow-2xs" />
          </div>
          <div class="hidden sm:flex items-center gap-2 bg-[#e6eeff] px-3.5 py-1.5 rounded-full border border-slate-200/70">
            <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span class="font-mono text-[11px] text-slate-600 font-semibold">Sistem Operasional v2.6 &bull; HPP ABC Aktif</span>
          </div>
        </div>

        <!-- Dual Split Showcase & Access Grid -->
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <!-- Left Column: Visual Showcase -->
          <div class="lg:col-span-7 flex flex-col justify-between rounded-3xl bg-[#eff4ff] p-6 sm:p-10 relative overflow-hidden shadow-sm border border-slate-200/70">
            <div class="absolute -right-16 -top-16 w-80 h-80 rounded-full bg-emerald-300/20 blur-3xl pointer-events-none"></div>
            <div class="absolute -left-20 bottom-10 w-72 h-72 rounded-full bg-emerald-200/25 blur-3xl pointer-events-none"></div>

            <div class="relative z-10 flex flex-col">
              <div class="inline-flex items-center gap-2 self-start bg-white px-3 py-1 rounded-full mb-5 shadow-2xs border border-slate-200/80">
                <span class="w-2 h-2 rounded-full bg-emerald-600"></span>
                <span class="font-mono text-[11px] text-slate-700 font-semibold tracking-wide uppercase">Sistem Tata Kelola Biaya UMKM Sirkular</span>
              </div>

              <h1 class="font-display text-3xl sm:text-4xl text-[#003820] font-bold tracking-tight mb-4 max-w-xl leading-tight">
                Kalkulasi Biaya Terukur, Kreasi Bernilai Tinggi.
              </h1>
              <p class="text-base text-slate-600 max-w-xl mb-7 leading-relaxed">
                Sistem Perhitungan HPP Metode ABC, Simulasi BEP, &amp; Manajemen Finansial UMKM Kerajinan Tutup Botol Daur Ulang. Kelola setiap gram plastik menjadi produk ekspor bernilai tambah secara presisi.
              </p>

              <!-- Featured Product Showcase Card -->
              <div class="relative rounded-2xl overflow-hidden bg-white shadow-md p-3 group mb-7 border border-slate-200/60">
                <div class="relative w-full h-72 sm:h-80 rounded-xl overflow-hidden bg-[#e6eeff]">
                  ${productArtSvg(0)}
                  <div class="absolute inset-0 bg-gradient-to-t from-[#003820]/85 via-transparent to-transparent"></div>
                  <div class="absolute top-4 left-4 flex flex-wrap gap-2">
                    <span class="bg-[#003820]/90 backdrop-blur-md text-white font-mono text-[10px] px-2.5 py-1 rounded-full font-semibold shadow-sm">
                      1.250 Tutup Botol HDPE / Unit
                    </span>
                    <span class="bg-white/95 backdrop-blur-md text-[#003820] font-mono text-[10px] px-2.5 py-1 rounded-full font-bold shadow-sm">
                      Batch #2026-A
                    </span>
                  </div>
                  <div class="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-3">
                    <div>
                      <span class="font-mono text-[10px] text-emerald-300 uppercase tracking-wider block font-semibold">
                        Produk Daur Ulang Bernilai Tambah Tinggi
                      </span>
                      <p class="font-display text-lg sm:text-xl text-white font-bold">${esc(product.name)}</p>
                    </div>
                    <div class="text-right bg-white/95 backdrop-blur-md px-3.5 py-2 rounded-xl shadow shrink-0">
                      <span class="font-mono text-[10px] text-slate-500 block">Margin ABC</span>
                      <span class="font-mono text-sm font-bold text-[#006c49]">+${marginPct}%</span>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Feature Bullets Grid -->
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                <div class="bg-white p-4 rounded-xl shadow-2xs border border-slate-200/70">
                  <div class="w-8 h-8 rounded-lg bg-[#e6eeff] flex items-center justify-center text-[#003820] mb-3 font-bold text-sm">&#9783;</div>
                  <h3 class="font-display text-sm font-bold text-slate-900 mb-1">Perhitungan HPP Akurat</h3>
                  <p class="text-xs text-slate-500">Metode ABC melacak biaya pencucian, pelubangan, &amp; perakitan per unit.</p>
                </div>
                <div class="bg-white p-4 rounded-xl shadow-2xs border border-slate-200/70">
                  <div class="w-8 h-8 rounded-lg bg-[#e6eeff] flex items-center justify-center text-[#003820] mb-3 font-bold text-sm">&#8599;</div>
                  <h3 class="font-display text-sm font-bold text-slate-900 mb-1">Simulasi Margin Otomatis</h3>
                  <p class="text-xs text-slate-500">Kalkulasi titik impas BEP fleksibel untuk penjualan langsung &amp; marketplace.</p>
                </div>
                <div class="bg-white p-4 rounded-xl shadow-2xs border border-slate-200/70">
                  <div class="w-8 h-8 rounded-lg bg-[#e6eeff] flex items-center justify-center text-[#003820] mb-3 font-bold text-sm">&#128197;</div>
                  <h3 class="font-display text-sm font-bold text-slate-900 mb-1">Katalog &amp; Kalender Harian</h3>
                  <p class="text-xs text-slate-500">Pantau jadwal produksi batch dan rincian transaksi harian pengrajin.</p>
                </div>
              </div>
            </div>

            <div class="relative z-10 mt-8 pt-5 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
              <span class="font-medium">&#10003; Sesuai Standar Akuntansi Biaya UMKM Indonesia</span>
              <span class="font-mono text-[11px]">Terkoneksi: <strong class="text-[#003820]">${esc(state.business.unitName)}</strong></span>
            </div>
          </div>

          <!-- Right Column: Instant Access Card -->
          <div class="lg:col-span-5 flex flex-col justify-between rounded-3xl bg-white p-6 sm:p-10 shadow-xl border border-slate-200/70">
            <div>
              <div class="flex items-center justify-between mb-4">
                <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100/70 font-mono text-[11px] font-semibold text-[#006c49]">
                  <span class="w-2 h-2 rounded-full bg-[#006c49] animate-pulse"></span>
                  Akses Terbuka &bull; Tanpa Perlu Akun
                </span>
                <span class="font-mono text-[11px] text-slate-500 font-semibold">Siap Pakai</span>
              </div>

              <h2 class="font-display text-2xl sm:text-3xl text-[#003820] font-bold tracking-tight mb-3">
                Mulai Akses Sistem RCRAFT &#128640;
              </h2>
              <p class="text-sm text-slate-600 mb-6 leading-relaxed">
                Akses langsung seluruh fitur kalkulator HPP metode ABC, simulasi harga jual, dan pencatatan produksi tanpa memerlukan akun atau kata sandi.
              </p>

              <div class="bg-[#eff4ff] border border-slate-200/80 p-4 rounded-2xl mb-6 space-y-3">
                <div>
                  <span class="font-mono text-xs text-[#003820] font-bold block mb-1">Akses Instan &amp; Bebas Akun</span>
                  <p class="text-xs text-slate-600 leading-relaxed">
                    Data operasional dan simulasi kalkulasi langsung tersimpan aman pada browser/perangkat bengkel UMKM Anda tanpa hambatan login.
                  </p>
                </div>
                <div class="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/70 font-mono text-[11px] text-slate-600">
                  <span>&#10003; Kalkulator ABC Siap</span>
                  <span>&#10003; Simulasi BEP Terbuka</span>
                </div>
              </div>

              <div class="space-y-4">
                <button
                  type="button"
                  id="btn-enter-dashboard"
                  class="w-full py-4 px-6 rounded-xl bg-[#003820] hover:bg-[#006c49] text-white font-mono text-sm font-bold flex items-center justify-center gap-2 shadow-md hover:shadow-lg transition-all cursor-pointer"
                >
                  <span>Buka Sistem / Masuk ke Dashboard</span>
                  <span>&rarr;</span>
                </button>
                <div class="text-center font-mono text-[11px] text-slate-500">
                  Otomatis disinkronkan ke penyimpanan lokal
                </div>
              </div>

              <div class="mt-8 bg-[#eff4ff] rounded-2xl p-4 flex items-center justify-between border border-slate-200/70">
                <div class="flex items-center gap-3">
                  <div class="w-10 h-10 rounded-xl bg-[#003820] text-emerald-300 flex items-center justify-center font-mono font-bold text-xs shrink-0">
                    HDPE
                  </div>
                  <div>
                    <span class="font-mono text-[11px] text-slate-700 font-semibold block">HPP Aktif (${esc(product.sku)})</span>
                    <span class="font-mono text-xs text-[#006c49] font-bold">${rpCompact(calc.abc.totalPerUnitRounded)} / ${esc(product.unitName)} &bull; Jual ${rpCompact(calc.pricing.activeSellingPrice)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div class="mt-8 pt-6 border-t border-slate-100 space-y-2 text-center text-xs text-slate-500">
              <p>
                Siap mulai menghitung HPP &amp; margin produk daur ulang?
                <button type="button" id="btn-enter-calculator" class="text-[#006c49] font-semibold hover:underline ml-1">
                  Buka Kalkulator Cepat &rarr;
                </button>
              </p>
              <div class="font-mono text-[10px] text-slate-400">
                &copy; 2026 RCRAFT Indonesia &bull; Standar HPP ABC v2.6
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

/* ---------------- MODAL: ATUR ULANG AKTIVITAS & COST DRIVER ---------------- */
function renderPoolModal(portfolio) {
  const modalRoot = document.getElementById("modal-root");
  if (!modalRoot) return;
  if (!poolModalOpen) {
    modalRoot.classList.add("hidden");
    modalRoot.innerHTML = "";
    return;
  }

  const { product, calc } = portfolio.activeEntry;
  const rows = calc.abc.activityRows;
  const unit = esc(product.unitName || "tas");
  const totalBudget = rows.reduce((s, r) => s + safeNumber(r.monthlyBudget), 0);

  modalRoot.classList.remove("hidden");
  modalRoot.innerHTML = `
    <div id="modal-atur-ulang-aktivitas" role="dialog" aria-modal="true" aria-labelledby="modal-title"
      class="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto bg-slate-900/60 backdrop-blur-[3px]">
      <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-5xl overflow-hidden flex flex-col my-auto">
        <div class="px-6 py-5 border-b border-slate-100 flex items-start justify-between bg-slate-50/70">
          <div>
            <div class="flex items-center gap-2.5 mb-1">
              <span class="text-xs font-bold uppercase tracking-wider text-brand-800 bg-brand-100 px-2.5 py-0.5 rounded-full">Master ABC</span>
              <h2 class="text-lg font-bold text-slate-900 tracking-tight" id="modal-title">Atur Ulang Aktivitas &amp; Cost Driver</h2>
            </div>
            <p class="text-xs text-slate-500">
              Kelola pemetaan aktivitas produksi, parameter cost driver bulanan, dan tarif per unit driver untuk produk ${esc(product.name)}.
            </p>
          </div>
          <button type="button" data-close-pool-modal="true" class="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path d="M6 18L18 6M6 6l12 12" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path>
            </svg>
          </button>
        </div>

        <div class="p-4 sm:p-6 space-y-4 max-h-[70vh] overflow-y-auto">
          <!-- Mobile Cards -->
          <div class="md:hidden space-y-3">
            ${rows
              .map((a, idx) => {
                const compNames = a.components.map((c) => c.name).slice(0, 2).join(" + ") || "Belum dialokasi";
                return `
                <div class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3 text-xs">
                  <div class="flex items-start justify-between gap-2">
                    <div class="flex-1 min-w-0">
                      <span class="text-[10px] font-bold text-slate-400 uppercase">Aktivitas ${idx + 1}</span>
                      <input type="text" data-pool-id="${esc(a.id)}" data-field="name" data-focus-key="pl-m-name-${esc(a.id)}"
                        value="${esc(a.name)}" class="w-full text-xs font-bold text-slate-900 py-1.5 px-2.5 border border-slate-200 rounded-lg bg-white mt-0.5" />
                      <div class="text-[11px] text-slate-500 mt-1">${esc(compNames)}</div>
                    </div>
                    ${
                      state.costPools.length > 1
                        ? `<button type="button" data-del-pool="${esc(a.id)}" class="text-slate-400 hover:text-rose-600 p-1" title="Hapus aktivitas">&times;</button>`
                        : ""
                    }
                  </div>
                  <div class="grid grid-cols-2 gap-2.5">
                    <div>
                      <label class="block text-[10px] font-bold text-slate-500 uppercase mb-1">Cost Driver</label>
                      <input type="text" data-pool-id="${esc(a.id)}" data-field="driverName" data-focus-key="pl-m-drv-${esc(a.id)}"
                        value="${esc(a.driverName)}" class="w-full text-xs py-1.5 px-2.5 border border-slate-200 rounded-lg bg-white" />
                    </div>
                    <div>
                      <label class="block text-[10px] font-bold text-slate-500 uppercase mb-1">Driver / ${unit}</label>
                      <input type="text" inputmode="decimal" autocomplete="off" min="0.1" step="1" data-driver-pool="${esc(a.id)}" data-focus-key="pl-m-du-${esc(a.id)}"
                        value="${a.driverPerUnit}" class="w-full font-mono text-xs font-bold py-1.5 px-2.5 border border-slate-200 rounded-lg bg-white text-left" />
                    </div>
                  </div>
                  <div class="grid grid-cols-2 gap-2.5 items-end">
                    <div>
                      <label class="block text-[10px] font-bold text-slate-500 uppercase mb-1">Biaya / Bulan (Rp)</label>
                      <input type="text" inputmode="decimal" autocomplete="off" min="0" step="1000" data-pool-id="${esc(a.id)}" data-field="monthlyBudget" data-focus-key="pl-m-bgt-${esc(a.id)}"
                        value="${a.monthlyBudget}" class="w-full font-mono text-xs py-1.5 px-2.5 border border-slate-200 rounded-lg bg-white text-left" />
                    </div>
                    <div class="text-right">
                      <span class="text-[10px] text-slate-400 block">${fmt(a.driverPerMonth, 0)} ${esc(a.capacityUnit.toLowerCase())}/bln</span>
                      <span class="font-mono font-bold text-brand-700 bg-emerald-50 border border-emerald-100 px-2 py-1 rounded inline-block mt-0.5">
                        ${rpCompact(a.ratePerDriver)}/${esc(a.capacityUnit.toLowerCase())}
                      </span>
                    </div>
                  </div>
                </div>`;
              })
              .join("")}
          </div>

          <!-- Desktop Table -->
          <div class="hidden md:block overflow-x-auto border border-slate-200 rounded-xl">
            <table class="w-full text-left border-collapse text-xs">
              <thead class="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th class="py-3 px-3.5">Nama Aktivitas &amp; BOP</th>
                  <th class="py-3 px-3">Cost Driver</th>
                  <th class="py-3 px-3 text-center">Driver / ${unit}</th>
                  <th class="py-3 px-3 text-center">Driver / Bulan</th>
                  <th class="py-3 px-3 text-right">Biaya / Bulan (Rp)</th>
                  <th class="py-3 px-3 text-right">Tarif Aktivitas</th>
                  <th class="py-3 px-2 text-center w-10">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 bg-white">
                ${rows
                  .map((a, idx) => {
                    const compNames = a.components.map((c) => c.name).slice(0, 2).join(" + ") || "Belum dialokasi";
                    return `
                  <tr class="hover:bg-slate-50/60 transition-colors">
                    <td class="py-3 px-3.5">
                      <input type="text" data-pool-id="${esc(a.id)}" data-field="name" data-focus-key="pl-name-${esc(a.id)}"
                        value="${esc(a.name)}" class="w-full text-xs font-bold text-slate-900 py-1 px-2 border border-slate-200 rounded-md bg-white mb-1" />
                      <div class="text-[11px] text-slate-500">${idx + 1}. ${esc(compNames)}</div>
                    </td>
                    <td class="py-3 px-3">
                      <input type="text" data-pool-id="${esc(a.id)}" data-field="driverName" data-focus-key="pl-drv-${esc(a.id)}"
                        value="${esc(a.driverName)}" class="w-full text-xs py-1 px-2 border border-slate-200 rounded-md bg-white" />
                    </td>
                    <td class="py-3 px-3 text-center">
                      <input type="text" inputmode="decimal" autocomplete="off" min="0.1" step="1" data-driver-pool="${esc(a.id)}" data-focus-key="pl-du-${esc(a.id)}"
                        value="${a.driverPerUnit}" class="w-16 font-mono text-xs font-bold py-1 px-1 border border-slate-200 rounded-md bg-white text-left" />
                    </td>
                    <td class="py-3 px-3 text-center font-mono font-medium text-slate-600">
                      <span class="bg-slate-100 px-2 py-0.5 rounded">${fmt(a.driverPerMonth, 0)} ${esc(a.capacityUnit.toLowerCase())}</span>
                    </td>
                    <td class="py-3 px-3 text-right">
                      <input type="text" inputmode="decimal" autocomplete="off" min="0" step="1000" data-pool-id="${esc(a.id)}" data-field="monthlyBudget" data-focus-key="pl-bgt-${esc(a.id)}"
                        value="${a.monthlyBudget}" class="w-24 font-mono text-xs py-1 px-2 border border-slate-200 rounded-md bg-white text-left" />
                    </td>
                    <td class="py-3 px-3 text-right">
                      <span class="font-mono font-bold text-brand-700 bg-emerald-50 border border-emerald-100 px-2 py-0.5 rounded inline-block">
                        ${rpCompact(a.ratePerDriver)} / ${esc(a.capacityUnit.toLowerCase())}
                      </span>
                    </td>
                    <td class="py-3 px-2 text-center">
                      ${
                        state.costPools.length > 1
                          ? `<button type="button" data-del-pool="${esc(a.id)}" class="text-slate-400 hover:text-rose-600 p-1" title="Hapus aktivitas">
                               <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                 <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path>
                               </svg>
                             </button>`
                          : `<span class="text-slate-300">-</span>`
                      }
                    </td>
                  </tr>`;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>

          <div class="bg-brand-50/70 border border-brand-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div class="text-xs font-bold text-slate-800">Ringkasan Alokasi Model ABC (Multi-Stage)</div>
              <div class="text-[11px] text-slate-600">Target kapasitas batch bulanan: <strong class="text-slate-800">${calc.monthlyUnits} ${unit} / bulan</strong></div>
            </div>
            <div class="flex items-baseline gap-4 sm:text-right">
              <div>
                <span class="text-[11px] text-slate-500 block">Total Anggaran Pool</span>
                <span class="font-mono text-sm font-extrabold text-slate-900">${rpCompact(totalBudget)}</span>
              </div>
              <div class="border-l border-brand-200 pl-4">
                <span class="text-[11px] text-slate-500 block">HPP ABC / Unit</span>
                <span class="font-mono text-base font-extrabold text-brand-700">${rpCompact(calc.abc.totalPerUnitRounded)}</span>
              </div>
            </div>
          </div>
        </div>

        <div class="px-6 py-4 border-t border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row items-center justify-between gap-3">
          <button type="button" id="btn-modal-add-pool" class="w-full sm:w-auto px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition shadow-2xs">
            + Tambah Baris Aktivitas
          </button>
          <div class="flex items-center gap-2.5 w-full sm:w-auto justify-end">
            <button type="button" data-close-pool-modal="true" class="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition shadow-2xs">
              Batal / Tutup
            </button>
            <button type="button" id="btn-save-pool-modal" class="px-5 py-2 text-xs font-semibold text-white bg-brand-700 hover:bg-brand-800 rounded-lg transition shadow-sm">
              &#10003; Simpan &amp; Terapkan Perubahan
            </button>
          </div>
        </div>
      </div>
    </div>
  `;
}

/* ---------------- DRAWERS: DAILY SALES DETAIL, FORMULA, LOGS ---------------- */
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

  const portfolio = calculatePortfolio(state);

  if (drawerMode === "daily") {
    const eventsMap = getBatchEventsForMonth(portfolio, calendarYear, calendarMonth);
    const ev = eventsMap.get(selectedCalendarDay);
    const { product, calc } = portfolio.activeEntry;
    const monthNames = [
      "Januari", "Februari", "Maret", "April", "Mei", "Juni",
      "Juli", "Agustus", "September", "Oktober", "November", "Desember",
    ];
    const units = ev ? ev.units : Math.max(1, Math.round(calc.soldUnits / 3));
    const hppTotal = units * calc.abc.totalPerUnitRounded;
    const profitTotal = units * Math.round(calc.pricing.activeNetProfitPerUnit);
    const revenueTotal = units * calc.pricing.activeSellingPrice;
    const marginPct = (calc.pricing.activeGrossMarginRatio * 100).toFixed(1);

    content.innerHTML = `
      <div class="px-6 py-5 border-b border-slate-200 bg-white shrink-0">
        <div class="flex items-center justify-between mb-2">
          <span class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold tracking-wide bg-emerald-100 text-emerald-800 uppercase">
            Rincian Penjualan Harian
          </span>
          <button type="button" id="btn-close-drawer" aria-label="Tutup Panel" class="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-100 transition-colors">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path d="M6 18L18 6M6 6l12 12" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path>
            </svg>
          </button>
        </div>
        <h2 class="text-xl font-bold text-slate-900 leading-tight" id="drawer-title">
          Produk Terjual &mdash; ${selectedCalendarDay} ${monthNames[calendarMonth]} ${calendarYear}
        </h2>
        <p class="text-xs text-slate-500 mt-1">
          Ringkasan transaksi, biaya (HPP), dan laba harian ${esc(state.business.unitName)}
        </p>
      </div>

      <div class="flex-1 overflow-y-auto p-6 space-y-6 bg-slate-50/50">
        <section class="space-y-2">
          <h3 class="text-xs font-bold text-slate-500 uppercase tracking-wider">Ringkasan Finansial Harian</h3>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div class="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
              <span class="text-[11px] font-medium text-slate-500">Total Biaya (HPP)</span>
              <div class="mt-2 font-mono text-base font-bold text-slate-800">${rpCompact(hppTotal)}</div>
              <p class="text-[10px] text-slate-400 mt-0.5">${units} unit terjual</p>
            </div>
            <div class="bg-emerald-50/60 p-3.5 rounded-xl border border-emerald-200/80 shadow-2xs">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-medium text-emerald-800">Keuntungan (Laba)</span>
                <span class="text-[10px] font-semibold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded">${marginPct}%</span>
              </div>
              <div class="mt-2 font-mono text-base font-bold text-emerald-700">${rpCompact(profitTotal)}</div>
              <p class="text-[10px] text-emerald-600/80 mt-0.5">Rata-rata ${rpCompact(calc.pricing.activeNetProfitPerUnit)}/unit</p>
            </div>
            <div class="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
              <span class="text-[11px] font-medium text-slate-500">Total Omzet / Penjualan</span>
              <div class="mt-2 font-mono text-base font-bold text-slate-900">${rpCompact(revenueTotal)}</div>
              <p class="text-[10px] text-slate-400 mt-0.5">${ev ? esc(ev.code) : "Estimasi Harian"}</p>
            </div>
          </div>
        </section>

        <section class="space-y-3">
          <div class="flex items-center justify-between">
            <h3 class="text-xs font-bold text-slate-500 uppercase tracking-wider">Daftar Produk Terjual</h3>
            <span class="text-xs font-medium text-slate-500">${ev ? esc(ev.status) : "Simulasi Harian"}</span>
          </div>

          <article class="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-4">
            <div class="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="text-xs font-semibold px-2 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded">SKU: ${esc(product.sku)}</span>
                  <span class="text-xs font-medium px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full inline-flex items-center gap-1">
                    <span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                    ${ev ? esc(ev.status) : "Aktif"}
                  </span>
                </div>
                <h4 class="text-base font-bold text-slate-900 mt-1.5">${esc(product.name)}</h4>
                <p class="text-xs text-slate-500 mt-0.5">Kategori: ${esc(product.category)}</p>
              </div>
              <div class="text-right shrink-0">
                <span class="text-xs text-slate-400">Kuantitas</span>
                <div class="text-base font-bold text-slate-800">${units} ${esc(product.unitName)}</div>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-3 rounded-lg border border-slate-100">
              <div>
                <span class="text-slate-500 block">Harga Jual Satuan:</span>
                <span class="font-mono font-semibold text-slate-800 text-sm">${rpCompact(calc.pricing.activeSellingPrice)}</span>
              </div>
              <div class="text-right">
                <span class="text-slate-500 block">Subtotal Penjualan:</span>
                <span class="font-mono font-bold text-slate-900 text-sm">${rpCompact(revenueTotal)}</span>
              </div>
            </div>

            <div class="space-y-2">
              <div class="flex items-center justify-between text-xs">
                <span class="font-semibold text-slate-700">Rincian Komposisi HPP per Unit (Metode ABC):</span>
                <span class="font-mono font-medium text-slate-500">Total HPP: ${rpCompact(calc.abc.totalPerUnitRounded)}</span>
              </div>
              <ul class="text-xs space-y-1.5 text-slate-600 bg-emerald-50/30 p-3 rounded-lg border border-emerald-100">
                <li class="flex justify-between items-center">
                  <span>&bull; Bahan Baku Langsung</span>
                  <span class="font-mono font-medium text-slate-800">${rpCompact(calc.traditional.totalDirectMaterialExact)}</span>
                </li>
                <li class="flex justify-between items-center">
                  <span>&bull; Tenaga Kerja Langsung</span>
                  <span class="font-mono font-medium text-slate-800">${rpCompact(calc.traditional.totalDirectLabor)}</span>
                </li>
                <li class="flex justify-between items-center">
                  <span>&bull; Overhead Pabrik (BOP)</span>
                  <span class="font-mono font-medium text-slate-800">${rpCompact(calc.traditional.totalOverhead)}</span>
                </li>
              </ul>
            </div>
          </article>
        </section>
      </div>

      <footer class="p-4 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <button type="button" id="btn-close-drawer-footer" class="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-semibold transition-colors">
          Tutup
        </button>
        <div class="flex items-center gap-2">
          <button type="button" id="btn-export-csv-drawer" class="px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-semibold transition-colors">
            Unduh CSV Ringkasan
          </button>
          <button type="button" data-open-calc="${esc(product.id)}" class="px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-sm transition-colors">
            Buka di Kalkulator
          </button>
        </div>
      </footer>
    `;
    return;
  }

  if (drawerMode === "log") {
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
          <h3 class="text-xs font-bold uppercase tracking-wider text-slate-500">Profil Pengelola &amp; Unit RCRAFT</h3>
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
            <button type="button" id="btn-apply-login" class="flex-1 px-4 py-2 rounded-xl bg-brand-primary hover:bg-brand-700 text-white text-xs font-bold">
              Perbarui Pengelola
            </button>
            <button type="button" id="btn-open-welcome" class="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold">
              Beranda RCRAFT
            </button>
          </div>
        </div>

        <div class="space-y-3">
          <div class="flex justify-between items-center">
            <span class="text-xs font-bold uppercase tracking-wider text-slate-500">Riwayat Log Aktivitas (${logs.length})</span>
            <button type="button" id="btn-clear-logs" class="text-xs font-semibold text-brand-primary hover:underline">Bersihkan Log</button>
          </div>
          ${
            logs.length === 0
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
    return;
  }

  // drawerMode === 'formula'
  const product = state.products.find((p) => p.id === drawerProductId) || getActiveProduct();
  const calc = calculateProduct(product, state.costPools);

  content.innerHTML = `
    <div class="px-6 py-5 border-b border-slate-200 bg-white flex items-center justify-between shrink-0">
      <div>
        <span class="inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-brand-primary border border-emerald-200">
          MESIN FORMULA HARGA
        </span>
        <h2 id="drawer-title" class="mt-1.5 text-lg font-bold text-slate-900">Edit Detail &amp; Formula Harga</h2>
      </div>
      <button type="button" id="btn-close-drawer" class="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100 text-xl leading-none">&times;</button>
    </div>

    <div class="flex-1 overflow-y-auto p-6 space-y-5 bg-slate-50/40">
      <div class="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4">
        <span class="text-[11px] font-mono font-bold text-brand-700">Kode: ${esc(product.sku)}</span>
        <div class="font-bold text-base text-slate-900 mt-1">${esc(product.name)}</div>
        <small class="text-xs text-slate-600">${esc(state.business.unitName)} &bull; Volume ${product.batchSize} ${esc(product.unitName)}/bln</small>
      </div>

      <div class="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <h3 class="text-xs font-bold uppercase tracking-wider text-slate-500">1. Spesifikasi Produk</h3>
        <div>
          <label class="block text-xs font-semibold text-slate-600 mb-1">Nama Produk</label>
          <input type="text" class="w-full text-xs font-semibold rounded-lg border-slate-300 py-2 px-3" data-drawer-field="name" data-focus-key="dr-name" value="${esc(product.name)}" />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1">Kode SKU</label>
            <input type="text" class="w-full font-mono text-xs font-semibold rounded-lg border-slate-300 py-2 px-3" data-drawer-field="sku" data-focus-key="dr-sku" value="${esc(product.sku)}" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1">Satuan Produk</label>
            <input type="text" class="w-full text-xs font-semibold rounded-lg border-slate-300 py-2 px-3" data-drawer-field="unitName" data-focus-key="dr-unit" value="${esc(product.unitName)}" />
          </div>
        </div>
      </div>

      <div class="bg-white border border-slate-200 rounded-2xl overflow-hidden text-xs">
        <div class="px-4 py-2.5 bg-slate-50 border-b border-slate-200 font-bold uppercase tracking-wider text-slate-500">
          2. Komposisi HPP per ${esc(product.unitName)} (ABC)
        </div>
        <div class="flex justify-between px-4 py-2.5 border-b border-slate-100">
          <span>&bull; Bahan Baku Langsung</span>
          <strong class="font-mono">${rpCompact(calc.traditional.totalDirectMaterialExact)}</strong>
        </div>
        <div class="flex justify-between px-4 py-2.5 border-b border-slate-100">
          <span>&bull; Tenaga Kerja</span>
          <strong class="font-mono">${rpCompact(calc.traditional.totalDirectLabor)}</strong>
        </div>
        <div class="flex justify-between px-4 py-2.5 border-b border-slate-100">
          <span>&bull; Overhead Pabrik (BOP)</span>
          <strong class="font-mono">${rpCompact(calc.traditional.totalOverhead)}</strong>
        </div>
        <div class="flex justify-between px-4 py-3 bg-emerald-50 font-bold text-brand-800">
          <span>Total HPP ABC per ${esc(product.unitName)}</span>
          <span class="font-mono">${rpCompact(calc.abc.totalPerUnitRounded)}</span>
        </div>
      </div>

      <div class="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <h3 class="text-xs font-bold uppercase tracking-wider text-slate-500">3. Target Keuntungan &amp; Pembulatan</h3>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1">Target Keuntungan (%)</label>
            <input type="text" inputmode="decimal" autocomplete="off" min="0" max="300" class="w-full font-mono text-xs font-bold rounded-lg border-slate-300 py-2 px-3 text-left"
              id="drawer-margin" data-focus-key="dr-margin" value="${product.pricing.marginPercent}" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1">Pembulatan Harga</label>
            <select class="w-full text-xs font-semibold rounded-lg border-slate-300 py-2 px-3" id="drawer-rounding">
              <option value="1" ${product.pricing.roundingStep === 1 ? "selected" : ""}>Rp1</option>
              <option value="100" ${product.pricing.roundingStep === 100 ? "selected" : ""}>Rp100</option>
              <option value="500" ${product.pricing.roundingStep === 500 ? "selected" : ""}>Rp500</option>
              <option value="1000" ${product.pricing.roundingStep === 1000 ? "selected" : ""}>Rp1.000</option>
            </select>
          </div>
        </div>
        <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
          <div>
            <div class="text-[11px] font-bold text-slate-500">HARGA JUAL FINAL</div>
            <div class="font-mono text-xl font-extrabold text-slate-900">${rpCompact(calc.pricing.activeSellingPrice)}</div>
            <small class="text-brand-700 font-semibold">Laba: ${rpCompact(calc.pricing.activeNetProfitPerUnit)} / ${esc(product.unitName)}</small>
          </div>
          <span class="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">
            Margin ${(calc.pricing.activeGrossMarginRatio * 100).toFixed(1)}%
          </span>
        </div>
      </div>
    </div>

    <footer class="p-4 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
      <button type="button" id="btn-close-drawer-footer" class="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50">Tutup</button>
      <div class="flex items-center gap-2">
        <button type="button" data-open-calc="${esc(product.id)}" class="px-4 py-2 rounded-xl border border-brand-300 bg-emerald-50 text-brand-700 text-xs font-bold hover:bg-emerald-100">Buka di Kalkulator</button>
        <button type="button" id="btn-drawer-save" class="px-4 py-2 rounded-xl bg-brand-primary text-white text-xs font-bold hover:bg-brand-700">Simpan Perubahan</button>
      </div>
    </footer>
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
  // simpan teks mentah input angka (mis. "", "0.", "1.5") agar tidak ditimpa angka hasil olahan saat render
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
  const isCalcChild = activeRoute === "calculator" || activeRoute === "costpools";

  document.querySelectorAll(".nav-item[data-route]").forEach((btn) => {
    const active = btn.dataset.route === activeRoute;
    btn.className = active
      ? "nav-item w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-left transition-all bg-brand-primary text-white font-semibold shadow-sm shadow-emerald-950/15"
      : "nav-item w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-left transition-all text-slate-600 hover:bg-slate-100 hover:text-slate-900 font-medium";
  });

  const calcParentBtn = document.getElementById("calc-dropdown-btn");
  const calcSubmenu = document.getElementById("calc-submenu");
  const calcChevron = document.getElementById("calc-chevron");
  if (calcParentBtn) {
    calcParentBtn.className = isCalcChild
      ? "w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-brand-50 text-brand-800 font-semibold transition-all"
      : "w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-slate-700 hover:bg-slate-100 hover:text-slate-900 font-medium transition-all";
  }
  if (calcSubmenu) calcSubmenu.classList.toggle("hidden", !calcMenuOpen);
  if (calcChevron) calcChevron.classList.toggle("rotate-180", calcMenuOpen);

  document.querySelectorAll(".nav-subitem[data-route]").forEach((btn) => {
    const active = btn.dataset.route === activeRoute;
    const dot = btn.querySelector(".sub-dot");
    const badge = btn.querySelector(".sub-badge");
    btn.className = active
      ? "nav-subitem w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-all text-left bg-brand-700 text-white shadow-2xs"
      : "nav-subitem w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-all text-left text-slate-500 hover:text-brand-primary hover:bg-emerald-50/70";
    if (dot) {
      dot.className = active
        ? "sub-dot w-1.5 h-1.5 rounded-full bg-emerald-200"
        : "sub-dot w-1.5 h-1.5 rounded-full bg-slate-400";
    }
    if (badge) {
      badge.className = active
        ? "sub-badge text-[10px] px-1.5 py-0.5 rounded font-mono font-bold bg-brand-800 text-emerald-100"
        : "sub-badge text-[10px] px-1.5 py-0.5 rounded font-mono font-bold bg-slate-100 text-slate-600";
    }
  });

  document.querySelectorAll("[data-mobile-route]").forEach((btn) => {
    const active = btn.dataset.mobileRoute === activeRoute;
    btn.className = active
      ? "mobile-nav-item flex flex-col items-center justify-center gap-1 text-[10px] font-bold text-brand-primary bg-emerald-50/70 rounded-xl my-1 transition-colors"
      : "mobile-nav-item flex flex-col items-center justify-center gap-1 text-[10px] font-semibold text-slate-500 hover:text-slate-900 rounded-xl my-1 transition-colors";
  });
}

function render() {
  const focusInfo = captureFocus();
  const portfolio = calculatePortfolio(state);

  const unitInput = document.getElementById("input-unit-name");
  if (unitInput && document.activeElement !== unitInput) {
    unitInput.value = state.business.unitName;
  }

  const ownerName = state.business.ownerName || "ADMIN RCRAFT";
  const ownerRole = state.business.ownerRole || "Admin & Pengelola Sistem";
  const initials = ownerName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("") || "AR";

  const labelOwnerName = document.getElementById("label-owner-name");
  const labelOwnerRole = document.getElementById("label-owner-role");
  const userAvatar = document.getElementById("user-avatar-initials");
  const sideOwnerName = document.getElementById("sidebar-owner-name");
  const sideAvatar = document.getElementById("sidebar-avatar-initials");

  if (labelOwnerName) labelOwnerName.textContent = ownerName;
  if (labelOwnerRole) labelOwnerRole.textContent = ownerRole;
  if (userAvatar) userAvatar.textContent = initials;
  if (sideOwnerName) sideOwnerName.textContent = ownerName;
  if (sideAvatar) sideAvatar.textContent = initials;
  updateLogBadge();

  updateNavStyles();

  const welcomeScreen = document.getElementById("welcome-screen");
  const appShell = document.getElementById("app-shell");
  const body = document.getElementById("page-body");

  if (activeRoute === "welcome") {
    if (appShell) appShell.classList.add("hidden");
    if (welcomeScreen) {
      welcomeScreen.classList.remove("hidden");
      welcomeScreen.innerHTML = renderWelcomeView(portfolio);
    }
  } else {
    if (welcomeScreen) {
      welcomeScreen.classList.add("hidden");
      welcomeScreen.innerHTML = "";
    }
    if (appShell) appShell.classList.remove("hidden");
    if (activeRoute === "dashboard") body.innerHTML = renderDashboard(portfolio);
    else if (activeRoute === "calculator") body.innerHTML = renderCalculator(portfolio);
    else if (activeRoute === "costpools") body.innerHTML = renderCostPools(portfolio);
    else if (activeRoute === "profit") body.innerHTML = renderProfitView(portfolio);
  }

  renderPoolModal(portfolio);
  renderDrawer();
  restoreFocus(focusInfo);
}

/* ---------------- CSV EXPORT ---------------- */
function exportSummaryCsv() {
  const portfolio = calculatePortfolio(state);
  const { product, calc } = portfolio.activeEntry;
  const rows = [
    ["RCRAFT - Ringkasan HPP & Harga Jual UMKM"],
    ["Unit Usaha", state.business.unitName],
    ["Produk", `${product.name} (${product.sku})`],
    ["Volume/Bulan", calc.monthlyUnits],
    ["HPP Tradisional/Unit", Math.round(calc.traditional.totalPerUnit)],
    ["HPP ABC/Unit", calc.abc.totalPerUnitRounded],
    ["Harga Jual Aktif", calc.pricing.activeSellingPrice],
    ["Laba Bersih/Unit", Math.round(calc.pricing.activeNetProfitPerUnit)],
    ["Margin (%)", (calc.pricing.activeGrossMarginRatio * 100).toFixed(1) + "%"],
    ["Omzet/Bulan", Math.round(calc.profitPlan.monthlyRevenue)],
    ["Laba Bersih/Bulan", Math.round(calc.profitPlan.monthlyNetProfit)],
  ];
  const csv = rows.map((r) => r.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `rcraft-ringkasan-${product.sku.toLowerCase()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  logActivity("Mengunduh ringkasan CSV dashboard", "Tampilan");
  showToast("Ringkasan CSV berhasil diunduh.");
}

/* ---------------- EVENTS ---------------- */
const sidebarEl = document.getElementById("sidebar");
const sidebarBackdrop = document.getElementById("sidebar-backdrop");
const mobileMenuBtn = document.getElementById("btn-mobile-menu");
const closeMobileMenuBtn = document.getElementById("btn-close-mobile-menu");

function openMobileMenu() {
  if (!sidebarEl) return;
  sidebarEl.classList.remove("-translate-x-full");
  if (sidebarBackdrop) sidebarBackdrop.classList.remove("hidden");
  if (mobileMenuBtn) mobileMenuBtn.setAttribute("aria-expanded", "true");
}

function closeMobileMenu() {
  if (!sidebarEl) return;
  sidebarEl.classList.add("-translate-x-full");
  if (sidebarBackdrop) sidebarBackdrop.classList.add("hidden");
  if (mobileMenuBtn) mobileMenuBtn.setAttribute("aria-expanded", "false");
}

if (mobileMenuBtn) mobileMenuBtn.addEventListener("click", openMobileMenu);
if (closeMobileMenuBtn) closeMobileMenuBtn.addEventListener("click", closeMobileMenu);
if (sidebarBackdrop) sidebarBackdrop.addEventListener("click", closeMobileMenu);

const calcDropdownBtn = document.getElementById("calc-dropdown-btn");
if (calcDropdownBtn) {
  calcDropdownBtn.addEventListener("click", () => {
    calcMenuOpen = !calcMenuOpen;
    updateNavStyles();
  });
}

document.querySelectorAll("[data-route]").forEach((btn) => {
  btn.addEventListener("click", () => {
    activeRoute = btn.dataset.route;
    if (activeRoute === "calculator" || activeRoute === "costpools") calcMenuOpen = true;
    closeMobileMenu();
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
});

document.querySelectorAll("[data-goto]").forEach((btn) => {
  btn.addEventListener("click", () => {
    activeRoute = btn.dataset.goto;
    if (activeRoute === "calculator" || activeRoute === "costpools") calcMenuOpen = true;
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

document.getElementById("btn-reset-demo")?.addEventListener("click", () => {
  state = createDefaultState();
  drawerMode = null;
  poolModalOpen = false;
  logActivity("Memuat ulang data awal Tas Tutup Botol Daur Ulang", "Sistem");
  render();
  showToast("Data awal Tas Tutup Botol dikembalikan.");
});

document.getElementById("input-unit-name")?.addEventListener("input", (e) => {
  state.business.unitName = e.target.value;
  saveState();
});

const welcomeScreenEl = document.getElementById("welcome-screen");
welcomeScreenEl?.addEventListener("click", (e) => {
  if (e.target.closest("#btn-enter-dashboard")) {
    sessionStorage.setItem("rcraft_entered", "1");
    activeRoute = "dashboard";
    logActivity("Membuka Dashboard RCRAFT", "Akses");
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  if (e.target.closest("#btn-enter-calculator")) {
    sessionStorage.setItem("rcraft_entered", "1");
    activeRoute = "calculator";
    calcMenuOpen = true;
    logActivity("Membuka Kalkulator Cepat RCRAFT", "Akses");
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
});

const pageBody = document.getElementById("page-body");

pageBody.addEventListener("click", (e) => {
  if (e.target.closest("#btn-export-csv")) {
    exportSummaryCsv();
    return;
  }

  const calDayBtn = e.target.closest("[data-cal-day]");
  if (calDayBtn) {
    selectedCalendarDay = safeNumber(calDayBtn.dataset.calDay, 1);
    render();
    return;
  }

  if (e.target.closest("#btn-cal-prev")) {
    calendarMonth -= 1;
    if (calendarMonth < 0) {
      calendarMonth = 11;
      calendarYear -= 1;
    }
    render();
    return;
  }

  if (e.target.closest("#btn-cal-next")) {
    calendarMonth += 1;
    if (calendarMonth > 11) {
      calendarMonth = 0;
      calendarYear += 1;
    }
    render();
    return;
  }

  const dailyBtn = e.target.closest("[data-open-daily]");
  if (dailyBtn) {
    selectedCalendarDay = safeNumber(dailyBtn.dataset.openDaily, selectedCalendarDay);
    drawerMode = "daily";
    renderDrawer();
    return;
  }

  const gotoBtn = e.target.closest("[data-goto]");
  if (gotoBtn) {
    activeRoute = gotoBtn.dataset.goto;
    if (activeRoute === "calculator" || activeRoute === "costpools") calcMenuOpen = true;
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }

  if (e.target.closest("#btn-calc-to-pricing")) {
    saveState();
    logActivity("Menyimpan biaya produksi dan melanjutkan ke harga jual", "Kalkulator");
    activeRoute = "profit";
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
    showToast("Biaya produksi disimpan!");
    return;
  }

  if (e.target.closest("#btn-sync-abc")) {
    saveState();
    logActivity("Menyinkronkan alokasi aktivitas ABC ke HPP", "Aktivitas ABC");
    activeRoute = "profit";
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
    showToast("Aktivitas ABC tersinkronisasi ke HPP!");
    return;
  }

  if (e.target.closest("#btn-apply-price-dashboard")) {
    saveState();
    logActivity("Menerapkan harga jual ke Dashboard", "Penentuan Harga Jual");
    activeRoute = "dashboard";
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
    showToast("Harga jual diterapkan ke Dashboard!");
    return;
  }

  const openCalcBtn = e.target.closest("[data-open-calc]");
  if (openCalcBtn) {
    state.activeProductId = openCalcBtn.dataset.openCalc;
    drawerMode = null;
    activeRoute = "calculator";
    calcMenuOpen = true;
    saveState();
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }

  const openDrawerBtn = e.target.closest("[data-open-drawer]");
  if (openDrawerBtn) {
    drawerProductId = openDrawerBtn.dataset.openDrawer;
    drawerMode = "formula";
    renderDrawer();
    return;
  }

  if (e.target.closest("#btn-add-product")) {
    const idx = state.products.length + 1;
    const base = structuredClone(getActiveProduct());
    base.id = uid("prod");
    base.sku = `TTB-00${idx}`;
    base.name = `Varian Tas Daur Ulang #${idx}`;
    state.products.push(base);
    state.activeProductId = base.id;
    drawerProductId = base.id;
    drawerMode = "formula";
    logActivity(`Menambahkan varian produk baru (${base.sku})`, "Katalog");
    render();
    return;
  }

  if (e.target.closest("#btn-open-pool-modal") || e.target.closest("[data-open-pool-modal]")) {
    poolModalOpen = true;
    render();
    return;
  }

  const pricingModelBtn = e.target.closest("[data-pricing-model]");
  if (pricingModelBtn) {
    getActiveProduct().pricing.pricingModel = pricingModelBtn.dataset.pricingModel;
    logActivity(
      `Mengubah metode harga jual ke ${
        pricingModelBtn.dataset.pricingModel === "value_based" ? "Nilai Tambah" : "Cost-Plus"
      }`,
      "Harga Jual"
    );
    render();
    return;
  }

  const marginBtn = e.target.closest("[data-set-margin]");
  if (marginBtn) {
    getActiveProduct().pricing.marginPercent = safeNumber(marginBtn.dataset.setMargin, 10);
    saveState();
    render();
    return;
  }

  const channelBtn = e.target.closest("[data-channel-fee]");
  if (channelBtn) {
    getActiveProduct().pricing.channelFeePercent = safeNumber(channelBtn.dataset.channelFee, 0);
    saveState();
    render();
    return;
  }

  const addOvhBtn = e.target.closest("[data-add-ovh]");
  if (addOvhBtn) {
    const cat = addOvhBtn.dataset.addOvh;
    const p = getActiveProduct();
    p.overheads.push({
      id: uid("ovh"),
      name:
        cat === "electricity"
          ? "Listrik Peralatan Baru"
          : cat === "water"
          ? "Pemakaian Air Baru"
          : "Overhead Lainnya",
      category: cat,
      watt: cat === "electricity" ? 180 : 0,
      hoursPerUnit: cat === "electricity" ? 1 : 0,
      ratePerKwh: cat === "electricity" ? 1500 : 0,
      useMonthlyBill: cat !== "electricity",
      usageVolume: cat === "electricity" ? undefined : 1,
      unitLabel: cat === "electricity" ? "kWh" : cat === "water" ? "m³" : "paket",
      monthlyBill: 10000,
      poolId: state.costPools[0]?.id || "",
    });
    logActivity(`Menambahkan item overhead (${cat})`, "Kalkulator");
    render();
    return;
  }

  const toggleOvhBtn = e.target.closest("[data-toggle-ovh-detail]");
  if (toggleOvhBtn) {
    const ovhId = toggleOvhBtn.dataset.toggleOvhDetail;
    if (expandedElectricityIds.has(ovhId)) expandedElectricityIds.delete(ovhId);
    else expandedElectricityIds.add(ovhId);
    render();
    return;
  }

  const delMat = e.target.closest("[data-del-mat]");
  if (delMat) {
    const p = getActiveProduct();
    p.materials = p.materials.filter((m) => m.id !== delMat.dataset.delMat);
    logActivity("Menghapus item bahan baku", "Kalkulator");
    render();
    return;
  }

  const delLab = e.target.closest("[data-del-lab]");
  if (delLab) {
    const p = getActiveProduct();
    p.labor = p.labor.filter((l) => l.id !== delLab.dataset.delLab);
    logActivity("Menghapus item tenaga kerja", "Kalkulator");
    render();
    return;
  }

  const delOvh = e.target.closest("[data-del-ovh]");
  if (delOvh) {
    const p = getActiveProduct();
    p.overheads = p.overheads.filter((o) => o.id !== delOvh.dataset.delOvh);
    logActivity("Menghapus item overhead", "Kalkulator");
    render();
    return;
  }

  if (e.target.closest("#btn-calc-add-mat")) {
    const p = getActiveProduct();
    p.materials.push({
      id: uid("mat"),
      name: "Bahan Baku Baru",
      purchasePrice: 10000,
      purchaseUnit: "pcs",
      calcMode: "per_unit",
      packQuantity: 1,
      usagePerUnit: 1,
      usageUnit: "pcs",
      roundToThousand: false,
      includeInAbc: true,
      poolId: state.costPools[0]?.id || "",
    });
    logActivity("Menambahkan bahan baku langsung baru", "Kalkulator");
    render();
    return;
  }

  if (e.target.closest("#btn-calc-add-labor")) {
    const p = getActiveProduct();
    p.labor.push({
      id: uid("lab"),
      name: "Tenaga Kerja Tambahan",
      workerCount: 1,
      payType: "per_product",
      rate: 10000,
      workAmountPerUnit: 1,
      poolId: state.costPools[2]?.id || state.costPools[0]?.id || "",
    });
    logActivity("Menambahkan item tenaga kerja", "Kalkulator");
    render();
    return;
  }

  if (e.target.closest("#btn-add-pool")) {
    const idx = state.costPools.length + 1;
    state.costPools.push({
      id: uid("pool"),
      code: `AKT-0${idx}`,
      tag: `AKTIVITAS 0${idx}`,
      name: `Aktivitas Baru ${idx}`,
      simpleQuestion: "Apa ukuran pengerjaan aktivitas ini?",
      driverName: "Jam kerja",
      monthlyBudget: 200000,
      normalCapacity: 20,
      capacityUnit: "Jam",
      status: "Fleksibel",
      sensitivity: "Aktif (100%)",
    });
    logActivity("Menambahkan aktivitas Cost Pool baru", "Aktivitas ABC");
    render();
    return;
  }
});

function handleSharedFieldUpdate(e) {
  const t = e.target;
  const p = getActiveProduct();

  if (t.id === "calc-product-select") {
    state.activeProductId = t.value;
    saveState();
    render();
    return;
  }
  if (t.id === "calc-product-name-input") {
    p.name = t.value;
    saveState();
    return;
  }
  if (t.id === "calc-batch-size") {
    p.batchSize = Math.max(1, safeNumber(t.value, 1));
    p.monthlySoldUnits = p.batchSize;
    saveState();
    render();
    return;
  }
  if (t.id === "calc-period-months") {
    p.periodMonths = Math.min(12, Math.max(1, safeNumber(t.value, 1)));
    saveState();
    render();
    return;
  }
  if (t.id === "calc-cost-basis") {
    p.pricing.costBasis = t.value;
    saveState();
    render();
    return;
  }
  if (t.id === "calc-margin-range" || t.id === "calc-margin-num") {
    p.pricing.marginPercent = Math.max(0, safeNumber(t.value, 0));
    saveState();
    render();
    return;
  }
  if (t.id === "calc-rounding") {
    p.pricing.roundingStep = safeNumber(t.value, 100);
    saveState();
    render();
    return;
  }
  if (t.id === "calc-vb-mode") {
    p.pricing.valueBasedBaseMode = t.value;
    saveState();
    render();
    return;
  }
  if (t.id === "calc-vb-base") {
    p.pricing.valueBasedCustomBase = safeNumber(t.value, 0);
    saveState();
    render();
    return;
  }
  if (t.dataset.vfToggle) {
    const f = p.pricing.valueAddFactors.find((x) => x.id === t.dataset.vfToggle);
    if (f) {
      f.enabled = t.checked;
      saveState();
      render();
    }
    return;
  }
  if (t.dataset.vfPct) {
    const f = p.pricing.valueAddFactors.find((x) => x.id === t.dataset.vfPct);
    if (f) {
      f.percent = safeNumber(t.value, 0);
      saveState();
      render();
    }
    return;
  }
  if (t.dataset.matId && t.dataset.field) {
    const item = p.materials.find((m) => m.id === t.dataset.matId);
    if (item) {
      item[t.dataset.field] =
        t.type === "checkbox"
          ? t.checked
          : t.inputMode === "decimal"
          ? safeNumber(t.value, 0)
          : t.value;
      saveState();
      render();
    }
    return;
  }
  if (t.dataset.labId && t.dataset.field) {
    const item = p.labor.find((l) => l.id === t.dataset.labId);
    if (item) {
      item[t.dataset.field] = t.inputMode === "decimal" ? safeNumber(t.value, 0) : t.value;
      saveState();
      render();
    }
    return;
  }
  if (t.dataset.ovhId && t.dataset.field) {
    const item = p.overheads.find((o) => o.id === t.dataset.ovhId);
    if (item) {
      item[t.dataset.field] =
        t.type === "checkbox"
          ? t.checked
          : t.inputMode === "decimal"
          ? safeNumber(t.value, 0)
          : t.value;
      saveState();
      render();
    }
    return;
  }
  if (t.dataset.driverPool) {
    p.activityDriverConsumption[t.dataset.driverPool] = Math.max(0.01, safeNumber(t.value, 1));
    saveState();
    render();
    return;
  }
  if (t.dataset.poolId && t.dataset.field) {
    const pool = state.costPools.find((pl) => pl.id === t.dataset.poolId);
    if (pool) {
      pool[t.dataset.field] = t.inputMode === "decimal" ? safeNumber(t.value, 0) : t.value;
      saveState();
      render();
    }
    return;
  }
  if (t.id === "pp-fixed") {
    p.profitPlan.monthlyFixedCost = safeNumber(t.value, 0);
    saveState();
    render();
    return;
  }
  if (t.id === "pp-target") {
    p.profitPlan.monthlyTargetProfit = safeNumber(t.value, 0);
    saveState();
    render();
  }
}

pageBody.addEventListener("input", (e) => {
  if (e.target.tagName === "SELECT" || e.target.type === "checkbox") return;
  handleSharedFieldUpdate(e);
});
pageBody.addEventListener("change", (e) => {
  if (e.target.tagName === "SELECT" || e.target.type === "checkbox") {
    handleSharedFieldUpdate(e);
  }
});

// Modal Events (Atur Ulang Aktivitas & Cost Driver)
const modalRoot = document.getElementById("modal-root");
modalRoot.addEventListener("click", (e) => {
  if (
    e.target.id === "modal-atur-ulang-aktivitas" ||
    e.target.closest("[data-close-pool-modal]")
  ) {
    poolModalOpen = false;
    render();
    return;
  }
  if (e.target.closest("#btn-modal-add-pool")) {
    const idx = state.costPools.length + 1;
    state.costPools.push({
      id: uid("pool"),
      code: `AKT-0${idx}`,
      tag: `AKTIVITAS 0${idx}`,
      name: `Aktivitas Baru ${idx}`,
      simpleQuestion: "Apa ukuran pengerjaan aktivitas ini?",
      driverName: "Jam kerja",
      monthlyBudget: 200000,
      normalCapacity: 20,
      capacityUnit: "Jam",
      status: "Fleksibel",
      sensitivity: "Aktif (100%)",
    });
    saveState();
    render();
    return;
  }
  const delPool = e.target.closest("[data-del-pool]");
  if (delPool) {
    state.costPools = state.costPools.filter((pl) => pl.id !== delPool.dataset.delPool);
    logActivity("Menghapus aktivitas cost pool", "Aktivitas ABC");
    render();
    return;
  }
  if (e.target.closest("#btn-save-pool-modal")) {
    poolModalOpen = false;
    saveState();
    logActivity("Menyimpan pengaturan aktivitas & cost driver", "Aktivitas ABC");
    render();
    showToast("Perubahan aktivitas & cost driver diterapkan!");
  }
});
modalRoot.addEventListener("input", (e) => {
  if (e.target.tagName === "SELECT") return;
  handleSharedFieldUpdate(e);
});
modalRoot.addEventListener("change", (e) => {
  if (e.target.tagName === "SELECT") handleSharedFieldUpdate(e);
});

// Drawer Events
const drawerBackdrop = document.getElementById("drawer-backdrop");
drawerBackdrop.addEventListener("click", (e) => {
  if (
    e.target === drawerBackdrop ||
    e.target.closest("#btn-close-drawer") ||
    e.target.closest("#btn-close-drawer-footer")
  ) {
    drawerMode = null;
    renderDrawer();
    return;
  }
  if (e.target.closest("#btn-export-csv-drawer")) {
    exportSummaryCsv();
    return;
  }
  if (e.target.closest("#btn-open-welcome")) {
    drawerMode = null;
    activeRoute = "welcome";
    render();
    return;
  }
  if (e.target.closest("#btn-drawer-save")) {
    drawerMode = null;
    logActivity("Menyimpan perubahan formula harga di drawer", "Katalog");
    render();
    showToast("Perubahan formula produk disimpan!");
    return;
  }
  if (e.target.closest("#btn-apply-login")) {
    const newUnit = document.getElementById("login-unit-name")?.value.trim();
    const newName = document.getElementById("login-owner-name")?.value.trim();
    const newRole = document.getElementById("login-owner-role")?.value.trim();
    if (newUnit) state.business.unitName = newUnit;
    if (newName) state.business.ownerName = newName;
    if (newRole) state.business.ownerRole = newRole;
    logActivity(`Masuk sebagai ${state.business.ownerName}`, "Akses");
    render();
    showToast(`Masuk sebagai ${state.business.ownerName}`);
    return;
  }
  if (e.target.closest("#btn-clear-logs")) {
    state.activityLogs = [];
    saveState();
    renderDrawer();
    updateLogBadge();
    return;
  }
  const calcBtn = e.target.closest("[data-open-calc]");
  if (calcBtn) {
    state.activeProductId = calcBtn.dataset.openCalc;
    drawerMode = null;
    activeRoute = "calculator";
    calcMenuOpen = true;
    saveState();
    render();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
});

function handleDrawerUpdate(e) {
  if (drawerMode !== "formula") return;
  const t = e.target;
  const product = state.products.find((p) => p.id === drawerProductId) || getActiveProduct();
  if (!product) return;

  if (t.dataset.drawerField) {
    product[t.dataset.drawerField] = t.value;
    saveState();
    render();
    return;
  }
  if (t.id === "drawer-margin") {
    product.pricing.marginPercent = safeNumber(t.value, 0);
    saveState();
    render();
    return;
  }
  if (t.id === "drawer-rounding") {
    product.pricing.roundingStep = safeNumber(t.value, 1);
    saveState();
    render();
  }
}

drawerBackdrop.addEventListener("input", (e) => {
  if (e.target.tagName === "SELECT") return;
  handleDrawerUpdate(e);
});
drawerBackdrop.addEventListener("change", (e) => {
  if (e.target.tagName === "SELECT") handleDrawerUpdate(e);
});

// Input angka (inputmode="decimal"): hanya digit & satu titik desimal; koma diubah jadi titik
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
// Selesai mengisi: rapikan tampilan ("" → nilai min/0, "5." → "5", "007" → "7").
// Pakai focusout, bukan change: input dibuat ulang tiap render sehingga change sering tidak terpicu.
document.addEventListener("focusout", (e) => {
  const t = e.target;
  if (t.inputMode !== "decimal") return;
  const min = t.hasAttribute("min") ? Number(t.getAttribute("min")) : 0;
  const empty = t.value.trim() === "" || !Number.isFinite(Number(t.value));
  const n = empty ? min : Number(t.value);
  if (String(n) === t.value) return;
  t.value = String(n);
  // kosong → min: sinkronkan state (selain itu nilai di state sudah sama)
  if (empty && n !== 0) t.dispatchEvent(new Event("input", { bubbles: true }));
});

// Boot
initLoadingScreen();
startRealtimeCalendar();
render();
