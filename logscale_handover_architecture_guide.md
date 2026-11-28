# LogScale — Project Handover & Architecture Guide

This document provides everything needed to take over and continue developing **LogScale — Evolutionary & Technological Trend Comparator** in **Antigravity** (or any modern IDE). It covers the product vision, implemented features, mathematical specifications, data contracts, migration steps, and the complete standalone source code.

---

## 1. Project Overview

**LogScale** is an interactive web application for comparing evolutionary, demographic, and technological trends that span many orders of magnitude across deep human history—from **2 million years ago (2M ya)** to the **Present**.

### Why It Exists
On standard linear timelines, 99.9% of human history is flat and the last 100 years are crushed into a single pixel. On standard linear Y-axes, a leap like nuclear power ($2.1 \times 10^{17}\text{ J}$) flattens every earlier invention (stone hand-axes, bows, muskets, rifles, and even WWII conventional bombs) to zero. LogScale solves both problems with:
1. A **power-transformed reversed logarithmic X-axis** that lets users compress ancient eras to inspect modern inflection points cleanly.
2. **Three logarithmic Y-axis modes**, including a **1:1 Locked True Order-of-Magnitude** mode and an adjustable **Y-Axis Scale Ratio** slider.
3. An integrated **Gemini AI Trend Researcher** sidebar that researches new historical datasets on demand and plots them directly onto the live chart.

---

## 2. Implemented Features

### Data & Persistence
* **4 Built-In Historical Trends:**
  * **Weapon Power** (`Joules`, active by default): 12 milestones from Early *Homo* hand-axes ($10^2\text{ J}$) through the WWII *Grand Slam* ($2.76 \times 10^{10}\text{ J}$) and *Fat Man* ($8.8 \times 10^{13}\text{ J}$) to the *Tsar Bomba* ($2.1 \times 10^{17}\text{ J}$).
  * **Global Population** (`People`, active by default): 12 milestones from ~100k early hominins to 8.2B today.
  * **Max Human Travel Speed** (`km/h`, toggleable): 8 milestones from bipedal walking ($5\text{ km/h}$) to Apollo 10 ($39,897\text{ km/h}$).
  * **Weapon Lethal Range** (`Meters`, toggleable): 9 milestones from melee reach ($2\text{ m}$) to global ICBMs ($1.6 \times 10^7\text{ m}$).
* **Manual Trend Modal:** Users can create custom positive-value trends with dynamic milestone rows.
* **Local Persistence:** Custom and AI-generated trends are saved to `localStorage` under the key `logscale_custom_trends_v1`.

### Charting & Scale Controls
* **3 Y-Axis Comparison Modes:**
  * **Dual Axis (Absolute):** Assign any two active trends to the Left and Right logarithmic Y-axes. Includes a **Scale Ratio** control (`1.00×` to `3.50×`) with presets (`1:1 Locked True OoM`, `2:1 Balanced`, `3.2:1 Fill Height`).
  * **Relative (+OoM):** Anchors every active trend at `0` at its earliest milestone on a single shared logarithmic Y-axis—allowing unlimited trends with different units to be compared 1:1.
  * **Normalized (0–100%):** Maps each trend's log min-to-max span to `0%–100%` height to compare curve shapes and inflection timing.
* **Non-Linear X-Axis Compression:** Adjustable exponent $p \in [0.25, 1.00]$ with presets (`1.0` Standard Log, `0.55` Closer Ancient, `0.35` Compact Ancient), automatic label collision staggering, and a shaded **Last 100 Years** band.
* **Precision Interactivity:**
  * Exact SVG geometric markers (`circle`, `diamond`, `triangle`, `square`) with zero CSS-transform drift.
  * 2D Euclidean proximity hover and touch support (cleanly separates closely spaced timestamps like Mar 1945 vs. Aug 1945).
  * Keyboard navigation (`ArrowLeft` / `ArrowRight` to step chronologically across all active points, `Escape` to clear).

### Gemini AI Trend Researcher Sidebar
* **Collapsible Split-Screen Panel** (`~32%` desktop width) with multi-turn chat history.
* **Active Chart Context Injection:** Every user prompt automatically prepends a compact summary of the currently active trends, Y-mode, and X-compression exponent.
* **Structured JSON Action Extraction:** When the user asks to add/plot a trend, Gemini responds with a concise analytical note plus a fenced `json` block (`"action": "add_trend"`). The frontend validates, sanitizes, assigns a unique color/marker, persists to `localStorage`, plots the curve, and renders an embedded **Added to Chart** card.
* **Quick-Add Starter Chips:** One-click prompts for *Computing Power (FLOPS)*, *Energy Consumption per Capita (Watts)*, *Tallest Human Structure (Meters)*, and *Information Transmission Speed (bps)*.

---

## 3. Mathematical Specifications

### X-Axis Mapping (Reversed Power-Transformed Log Scale)
Given `yearsBeforePresent` ($\text{ybp} \in [1, 2 \times 10^6]$) and compression exponent $p \in [0.25, 1.00]$:

$$u = \frac{\log_{10}(\text{ybp})}{\log_{10}(2 \times 10^6)}$$

$$x_{\text{norm}} = 1 - u^p$$

$$x = \text{padLeft} + x_{\text{norm}} \cdot \text{plotW}$$

Lower values of $p$ pull ancient eras closer together on the left while expanding visual breathing room for the last 100 years on the right.

### Dual Y-Axis Baseline-Aligned Stretch Ratio
Let the Left Y-axis span $\Delta L = L_{\max} - L_{\min}$ decades in $\log_{10}$ space, with baseline value $L_0 = \log_{10}(v_{L,0})$ positioned at vertical fraction:

$$f_0 = \frac{L_0 - L_{\min}}{\Delta L}$$

For a user-selected stretch ratio $r \in [1.00, 3.50]$, the Right Y-axis decade span is:

$$\Delta R = \frac{\Delta L}{r}$$

To keep both curves visually anchored together at their earliest milestone ($R_0 = \log_{10}(v_{R,0})$):

$$R_{\min} = R_0 - f_0 \cdot \Delta R, \qquad R_{\max} = R_{\min} + \Delta R$$

At $r = 1.00$, $\Delta R = \Delta L$, guaranteeing that **1 vertical decade = identical pixel height** on both axes.

### Relative (+OoM) & Normalized (0–100%)
* **Relative (+OoM):** $\Delta \text{OoM}_i = \log_{10}(v_i / v_0)$
* **Normalized:** $\text{norm}_i = \frac{\log_{10}(v_i) - \min_k \log_{10}(v_k)}{\max_k \log_{10}(v_k) - \min_k \log_{10}(v_k)}$

---

## 4. Data Schemas & AI Contract

### Trend Object Schema
```json
{
  "id": "weapon_power",
  "name": "Weapon Power",
  "unit": "Joules",
  "shortUnit": "J",
  "description": "Peak single-use kinetic, chemical, or nuclear energy release",
  "color": "#2563eb",
  "marker": "circle",
  "isCustom": false,
  "active": true,
  "points": [
    {
      "yearsBeforePresent": 2000000,
      "timeLabel": "2M ya",
      "era": "Early Homo",
      "milestone": "Hand-axe / Club",
      "value": 100,
      "note": "Muscle-limited percussors; early hominins remain regular prey."
    }
  ]
}
```

### Gemini AI `add_trend` Action Contract
The system prompt instructs Gemini to emit a fenced JSON block matching:
```json
{
  "action": "add_trend",
  "trend": {
    "name": "Computing Power",
    "unit": "FLOPS",
    "shortUnit": "FLOPS",
    "description": "Peak human or machine calculation speed in operations per second",
    "points": [
      {
        "yearsBeforePresent": 2000000,
        "timeLabel": "2M ya",
        "era": "Early Homo",
        "milestone": "Human Mental Counting",
        "value": 0.5,
        "note": "Basic cognitive arithmetic"
      }
    ]
  }
}
```
*Validation rules enforced in `sanitizeAndAddTrend()`*: `yearsBeforePresent` clamped to $[1, 2\times 10^6]$, `value` strictly $> 0$, sorted descending by `yearsBeforePresent` (oldest to newest), minimum 2 valid points.

---

## 5. Continuing Development in Antigravity

### Immediate Setup Steps
1. Save the complete source code in **Section 6** as `index.html` to run the app immediately with zero build tools.
2. **Configure Gemini API Key:** In the standalone HTML, `const apiKey = "";` inside `fetchGeminiWithBackoff()` was designed for an environment that injects the key at runtime. When running locally or deploying from Antigravity:
   * **Quick Local Test:** Provide your Gemini API key via an environment variable or local settings input.
   * **Production / Recommended:** Move the Gemini call to a lightweight backend route (e.g., `/api/research-trend` in Next.js, Vite/Express, or Cloudflare Workers) so the API key is never exposed in client-side code.
   * **Structured Output Upgrade:** When moving to a backend SDK (`@google/genai`), replace regex JSON extraction (`extractJsonAction`) with Gemini's native **Function Calling / Tool Use** (`add_trend` tool declaration) or **Structured Outputs** (`responseSchema`) for 100% schema reliability.

### Recommended Refactoring Structure (if migrating to React + TypeScript + Vite)
```text
src/
├── data/
│   └── builtinTrends.ts       # Static curated datasets
├── types/
│   └── trend.ts               # Trend, MilestonePoint, AxisMode interfaces
├── utils/
│   ├── scales.ts              # xScale, computeLogBounds, Dual/Relative/Normalized math
│   └── formatters.ts          # Superscript exponents, human/scientific formatters
├── hooks/
│   ├── useTrendsStore.ts      # Trend state + localStorage sync
│   └── useGeminiResearcher.ts # Chat history + backend proxy call
└── components/
    ├── TrendPillBar.tsx       # Active/custom trend toggles
    ├── LogChartSVG.tsx        # Pure SVG renderer + 2D proximity hover
    ├── ScaleControls.tsx      # Y-mode, Dual-Axis ratio, X-compression controls
    ├── AiSidebar.tsx          # Collapsible chat researcher UI
    └── ManualTrendModal.tsx   # Custom milestone editor
```

### High-Value Next Features (Roadmap Ideas)
* **Edit / Inspect Existing Trends:** Click a trend pill's edit icon to tweak individual milestone values or notes in a table drawer.
* **Custom Time Window Zoom:** Let users zoom the X-axis range (e.g., `2M ya → Present`, `10k ya → Present`, or `1800 → Present`).
* **Export & Share:** Export high-res PNG/SVG snapshots of the chart, or import/export custom trend collections as JSON/CSV.
* **Source Citations:** Enable Google Search grounding in the Gemini backend call so AI-generated milestones include verifiable source links in the tooltip.

---

## 6. Complete Standalone Source Code (`index.html`)

````html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>LogScale — Evolutionary &amp; Technological Trend Comparator</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet" />
  <style>
    body {
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background-color: #f8fafc;
      color: #0f172a;
    }
    .font-mono-num {
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-variant-numeric: tabular-nums;
    }
    .chart-svg {
      user-select: none;
      -webkit-tap-highlight-color: transparent;
    }
    .tooltip-card {
      transition: opacity 0.12s ease, transform 0.12s ease;
      pointer-events: none;
    }
    .ui-btn {
      transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease, opacity 0.16s ease, box-shadow 0.16s ease, transform 0.1s ease;
    }
    .ui-btn:active {
      transform: scale(0.98);
    }
    input[type="range"] {
      accent-color: #2563eb;
    }
    /* Custom subtle scrollbars for chat and modals */
    .custom-scroll::-webkit-scrollbar {
      width: 6px;
      height: 6px;
    }
    .custom-scroll::-webkit-scrollbar-track {
      background: transparent;
    }
    .custom-scroll::-webkit-scrollbar-thumb {
      background: #cbd5e1;
      border-radius: 9999px;
    }
    .custom-scroll::-webkit-scrollbar-thumb:hover {
      background: #94a3b8;
    }
    /* Animated typing dots for AI loading state */
    @keyframes dotPulse {
      0%, 80%, 100% { opacity: 0.25; transform: scale(0.85); }
      40% { opacity: 1; transform: scale(1.1); }
    }
    .typing-dot {
      animation: dotPulse 1.3s infinite ease-in-out;
    }
    .typing-dot:nth-child(2) { animation-delay: 0.18s; }
    .typing-dot:nth-child(3) { animation-delay: 0.36s; }
  </style>
</head>
<body class="min-h-screen bg-[#f8fafc] text-[#0f172a] antialiased">

  <!-- Top Application Shell -->
  <div class="max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-6 py-4 sm:py-5">

    <!-- Global App Header -->
    <header class="flex flex-wrap items-center justify-between gap-3 mb-4">
      <div class="flex items-center gap-3">
        <div class="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shadow-sm shrink-0">
          <!-- Minimal Log Curve Icon -->
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 20h18" />
            <path d="M3 20V4" />
            <path d="M5 17c5 0 9-1 11-4s3-7 4-9" stroke="#60a5fa" />
            <circle cx="19.5" cy="4.5" r="2" fill="#60a5fa" stroke="none" />
          </svg>
        </div>
        <div>
          <h1 class="text-lg sm:text-xl font-bold tracking-tight text-slate-900 leading-tight">
            LogScale <span class="font-normal text-slate-400 mx-1">—</span> <span class="font-semibold text-slate-700">Evolutionary &amp; Technological Trend Comparator</span>
          </h1>
          <p class="text-xs sm:text-sm text-slate-500">
            Compare multi-order-of-magnitude curves across 2 million years of non-linear time
          </p>
        </div>
      </div>

      <!-- Right Header Actions -->
      <div class="flex items-center gap-2">
        <button
          id="btn-open-manual"
          type="button"
          class="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 hover:border-slate-300 shadow-xs cursor-pointer"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
          <span>Manual Trend</span>
        </button>

        <button
          id="btn-reset-defaults"
          type="button"
          class="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
          title="Reset trends and scale controls to default"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
          <span class="hidden sm:inline">Reset Defaults</span>
        </button>

        <button
          id="btn-toggle-sidebar"
          type="button"
          aria-expanded="true"
          class="ui-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium bg-slate-900 text-white hover:bg-slate-800 shadow-xs cursor-pointer"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.912 5.813a2 2 0 0 0 1.275 1.275L21 12l-5.813 1.912a2 2 0 0 0-1.275 1.275L12 21l-1.912-5.813a2 2 0 0 0-1.275-1.275L3 12l5.813-1.912a2 2 0 0 0 1.275-1.275L12 3z"/></svg>
          <span id="sidebar-toggle-text">Hide AI Panel</span>
        </button>
      </div>
    </header>

    <!-- Main 2-Column Workspace -->
    <div class="flex flex-col lg:flex-row gap-4 items-start">

      <!-- LEFT COLUMN: Main Chart & Controls Workspace (~68% when sidebar open) -->
      <section id="main-workspace" class="w-full lg:flex-1 min-w-0 flex flex-col gap-4">

        <!-- Trend Selector Pill Bar Card -->
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-3.5 sm:p-4">
          <div class="flex items-center justify-between gap-2 mb-2.5">
            <span class="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Active &amp; Available Trends
            </span>
            <span id="active-count-badge" class="text-[11px] font-mono-num text-slate-500">
              2 of 4 active
            </span>
          </div>
          <div id="trend-pill-bar" class="flex flex-wrap items-center gap-2" role="group" aria-label="Toggle trends on chart">
            <!-- Dynamically populated trend pills -->
          </div>
        </div>

        <!-- Primary Interactive SVG Chart Card -->
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 sm:p-6">
          <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4">
            <div>
              <h2 id="chart-heading" class="text-base sm:text-lg font-semibold text-slate-900">
                Weapon Power vs. Global Population
              </h2>
              <p id="chart-subheading" class="text-xs sm:text-sm text-slate-500">
                Dual logarithmic Y-axes (1:1 Locked True OoM) · Compressed ancient timeline (p = 0.55)
              </p>
            </div>
            <div class="flex items-center gap-2 self-start sm:self-center">
              <span class="text-[11px] font-mono-num px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200/70">
                Shaded: Last 100 Years
              </span>
            </div>
          </div>

          <!-- Chart SVG Wrapper -->
          <div
            id="chart-wrapper"
            class="relative w-full outline-none rounded-xl focus:ring-2 focus:ring-blue-500/30"
            tabindex="0"
            aria-label="Interactive logarithmic trend chart. Hover or use Left and Right arrow keys to inspect milestones."
          >
            <svg id="chart-svg" class="chart-svg w-full h-auto block overflow-visible"></svg>

            <!-- Empty State Overlay (when all trends are toggled off) -->
            <div id="chart-empty-state" class="hidden absolute inset-0 flex flex-col items-center justify-center bg-white/90 rounded-xl p-6 text-center">
              <p class="text-sm font-semibold text-slate-700">No trends selected</p>
              <p class="text-xs text-slate-500 mt-1">Click any trend pill above or ask the AI Researcher to plot a new curve.</p>
            </div>

            <!-- Floating Tooltip Card -->
            <div
              id="tooltip"
              class="tooltip-card opacity-0 absolute z-30 top-0 left-0 w-72 sm:w-80 bg-white/95 backdrop-blur-sm border border-slate-200/90 rounded-2xl shadow-xl p-3.5 text-left"
              aria-live="polite"
            >
              <div class="flex items-start justify-between gap-2 mb-1.5">
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5">
                    <span id="tt-swatch" class="w-2.5 h-2.5 rounded-full shrink-0"></span>
                    <span id="tt-trend-name" class="text-[11px] font-semibold uppercase tracking-wide text-slate-500 truncate"></span>
                  </div>
                  <div id="tt-era" class="text-sm font-semibold text-slate-900 leading-tight mt-0.5"></div>
                </div>
                <span id="tt-time" class="text-[11px] font-mono-num font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 shrink-0"></span>
              </div>

              <div class="text-xs font-medium text-slate-700 mb-2.5 pb-2 border-b border-slate-100">
                <span class="text-slate-400 font-normal">Milestone:</span>
                <span id="tt-milestone" class="ml-1"></span>
              </div>

              <div class="grid grid-cols-2 gap-2 mb-2.5">
                <div class="bg-slate-50 rounded-xl p-2 border border-slate-100">
                  <div class="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Exact Value</div>
                  <div id="tt-value-human" class="text-xs sm:text-sm font-bold text-slate-900 mt-0.5 font-mono-num"></div>
                  <div id="tt-value-sci" class="text-[10px] text-slate-500 font-mono-num"></div>
                </div>
                <div class="bg-slate-50 rounded-xl p-2 border border-slate-100">
                  <div class="text-[10px] uppercase tracking-wider font-semibold text-slate-400">Logarithmic Scale</div>
                  <div id="tt-log10" class="text-xs font-bold text-slate-800 mt-0.5 font-mono-num"></div>
                  <div id="tt-oom-gain" class="text-[11px] font-semibold text-blue-700 font-mono-num"></div>
                </div>
              </div>

              <div id="tt-note-wrap" class="text-xs text-slate-600 leading-relaxed">
                <span class="font-medium text-slate-700">Context:</span>
                <span id="tt-note"></span>
              </div>
            </div>
          </div>

          <!-- Dynamic Legend & Keyboard Hint -->
          <div id="chart-legend" class="mt-4 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-slate-700">
            <!-- Dynamically populated legend -->
          </div>
          <p class="mt-2.5 text-center text-[11px] text-slate-400">
            Hover or tap any curve to inspect milestones · Press <span class="font-mono-num text-slate-500">← / →</span> keys to step chronologically across active points
          </p>
        </div>

        <!-- Compact Axis & Scale Control Panels -->
        <div class="grid grid-cols-1 xl:grid-cols-12 gap-4">

          <!-- Y-Axis Comparison Mode & Ratio Panel (7 cols) -->
          <div class="xl:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 flex flex-col gap-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Y-Axis Comparison Mode</span>
              <div class="inline-flex p-0.5 rounded-xl bg-slate-100 border border-slate-200/80" role="tablist" aria-label="Y-Axis comparison mode">
                <button type="button" data-ymode="dual" class="ymode-btn ui-btn px-2.5 py-1 rounded-lg text-xs font-medium bg-white text-slate-900 shadow-xs cursor-pointer">
                  Dual Axis (Absolute)
                </button>
                <button type="button" data-ymode="relative" class="ymode-btn ui-btn px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer">
                  Relative (+OoM)
                </button>
                <button type="button" data-ymode="normalized" class="ymode-btn ui-btn px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer">
                  Normalized (0–100%)
                </button>
              </div>
            </div>

            <!-- Dual-Axis Specific Controls (Selectors + Ratio Slider) -->
            <div id="dual-axis-controls" class="flex flex-col gap-3 pt-1">
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label class="flex flex-col gap-1">
                  <span class="text-[11px] font-medium text-slate-500">Left Y-Axis Trend</span>
                  <select id="select-left-axis" class="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:bg-white"></select>
                </label>
                <label class="flex flex-col gap-1">
                  <span class="text-[11px] font-medium text-slate-500">Right Y-Axis Trend</span>
                  <select id="select-right-axis" class="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:bg-white"></select>
                </label>
              </div>

              <!-- Y-Axis Scale Ratio Subpanel -->
              <div class="bg-slate-50 rounded-xl p-3 border border-slate-200/70 flex flex-col gap-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="text-[11px] font-semibold text-slate-600">Right vs. Left Y-Axis Scale Ratio</span>
                  <span id="ratio-badge" class="text-[11px] font-mono-num font-medium px-2 py-0.5 rounded-full bg-emerald-100/80 text-emerald-800">
                    1:1 Locked (1.00×)
                  </span>
                </div>
                <div class="inline-flex flex-wrap p-0.5 rounded-lg bg-slate-200/70 self-start gap-0.5">
                  <button type="button" data-ratio="1.00" class="ratio-preset-btn ui-btn px-2 py-0.5 rounded-md text-[11px] font-medium bg-white text-slate-900 shadow-xs cursor-pointer">
                    1:1 Locked True OoM
                  </button>
                  <button type="button" data-ratio="2.00" class="ratio-preset-btn ui-btn px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer">
                    2:1 Balanced
                  </button>
                  <button type="button" data-ratio="3.20" class="ratio-preset-btn ui-btn px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer">
                    3.2:1 Fill Height
                  </button>
                </div>
                <div class="flex items-center gap-2.5">
                  <span class="text-[11px] text-slate-500 whitespace-nowrap">Stretch Right Y:</span>
                  <input id="ratio-slider" type="range" min="1.00" max="3.50" step="0.05" value="1.00" class="w-full h-1.5 bg-slate-200 rounded-lg cursor-pointer" aria-label="Right Y-axis stretch ratio" />
                  <span id="ratio-value" class="text-xs font-mono-num font-semibold text-slate-700 w-11 text-right">1.00×</span>
                </div>
              </div>
            </div>

            <!-- Explanatory note when Relative or Normalized mode is active -->
            <div id="shared-axis-note" class="hidden bg-slate-50 rounded-xl p-3 border border-slate-200/70 text-xs text-slate-600 leading-relaxed">
              <!-- Populated dynamically -->
            </div>
          </div>

          <!-- X-Axis Non-Linear Time Panel (5 cols) -->
          <div class="xl:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-4 flex flex-col justify-between gap-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-[11px] font-semibold uppercase tracking-wider text-slate-500">X-Axis Non-Linear Time</span>
              <span id="compression-badge" class="text-[11px] font-mono-num font-medium px-2 py-0.5 rounded-full bg-blue-100/80 text-blue-800">
                Closer Ancient (p = 0.55)
              </span>
            </div>

            <div class="bg-slate-50 rounded-xl p-3 border border-slate-200/70 flex flex-col gap-2.5">
              <div class="inline-flex flex-wrap p-0.5 rounded-lg bg-slate-200/70 self-start gap-0.5">
                <button type="button" data-p="1.00" class="x-preset-btn ui-btn px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer">
                  Standard Log (1.0)
                </button>
                <button type="button" data-p="0.55" class="x-preset-btn ui-btn px-2 py-0.5 rounded-md text-[11px] font-medium bg-white text-slate-900 shadow-xs cursor-pointer">
                  Closer Ancient (0.55)
                </button>
                <button type="button" data-p="0.35" class="x-preset-btn ui-btn px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer">
                  Compact Ancient (0.35)
                </button>
              </div>

              <div class="flex items-center gap-2.5">
                <label for="compression-slider" class="text-[11px] text-slate-500 whitespace-nowrap">Exponent p:</label>
                <input id="compression-slider" type="range" min="0.25" max="1.00" step="0.01" value="0.55" class="w-full h-1.5 bg-slate-200 rounded-lg cursor-pointer" aria-label="Timeline compression exponent" />
                <span id="compression-value" class="text-xs font-mono-num font-semibold text-slate-700 w-11 text-right">p=0.55</span>
              </div>

              <p class="text-[11px] text-slate-500 leading-relaxed">
                Formula: <span class="font-mono-num text-slate-600">t = (log₁₀(ybp) / log₁₀(2M))ᵖ</span>. Lower <span class="font-mono-num">p</span> pulls ancient eras closer together so modern inflection points stand out cleanly.
              </p>
            </div>
          </div>

        </div>
      </section>

      <!-- RIGHT COLUMN: Collapsible Gemini AI Trend Researcher Sidebar (~32% desktop width) -->
      <aside id="ai-sidebar" class="w-full lg:w-[34%] xl:w-[32%] shrink-0 bg-white rounded-2xl border border-slate-200/80 shadow-xs flex flex-col overflow-hidden lg:sticky lg:top-4 h-[560px] lg:h-[calc(100vh-108px)] lg:min-h-[620px]">

        <!-- Sidebar Header -->
        <div class="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/60">
          <div class="flex items-center gap-2.5">
            <div class="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.912 5.813a2 2 0 0 0 1.275 1.275L21 12l-5.813 1.912a2 2 0 0 0-1.275 1.275L12 21l-1.912-5.813a2 2 0 0 0-1.275-1.275L3 12l5.813-1.912a2 2 0 0 0 1.275-1.275L12 3z"/></svg>
            </div>
            <div>
              <h2 class="text-sm font-semibold text-slate-900 leading-tight">AI Trend Researcher</h2>
              <p class="text-[11px] text-slate-500">Powered by Gemini · Research &amp; plot any log curve</p>
            </div>
          </div>
          <button
            id="btn-clear-chat"
            type="button"
            class="ui-btn text-[11px] font-medium text-slate-400 hover:text-slate-700 px-2 py-1 rounded-lg hover:bg-slate-100 cursor-pointer"
            title="Clear chat history"
          >
            Clear
          </button>
        </div>

        <!-- Chat Messages Scroll Area -->
        <div id="chat-messages" class="flex-1 overflow-y-auto custom-scroll p-4 space-y-3.5">
          <!-- Welcome Message -->
          <div class="flex flex-col gap-1.5">
            <div class="bg-slate-50 border border-slate-200/70 rounded-2xl rounded-tl-sm px-3.5 py-3 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
              <p class="font-semibold text-slate-900 mb-1">Welcome to LogScale AI</p>
              <p>Ask me to research and plot any historical logarithmic trend directly onto your chart, or ask analytical questions about the curves currently on screen.</p>
            </div>
          </div>
        </div>

        <!-- Starter Prompt Chips -->
        <div id="starter-chips" class="px-4 pt-2 pb-2 border-t border-slate-100 bg-slate-50/40">
          <div class="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">Quick-Add Trends</div>
          <div class="flex flex-wrap gap-1.5">
            <button type="button" data-prompt="Add Computing Power (FLOPS)" class="starter-chip ui-btn text-[11px] font-medium px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-700 hover:bg-blue-50/50 cursor-pointer">
              + Computing Power (FLOPS)
            </button>
            <button type="button" data-prompt="Add Energy Consumption per Capita (Watts)" class="starter-chip ui-btn text-[11px] font-medium px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-700 hover:bg-blue-50/50 cursor-pointer">
              + Energy per Capita (Watts)
            </button>
            <button type="button" data-prompt="Add Tallest Human Structure (Meters)" class="starter-chip ui-btn text-[11px] font-medium px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-700 hover:bg-blue-50/50 cursor-pointer">
              + Tallest Structure (m)
            </button>
            <button type="button" data-prompt="Add Information Transmission Speed (bps)" class="starter-chip ui-btn text-[11px] font-medium px-2.5 py-1 rounded-full bg-white border border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-700 hover:bg-blue-50/50 cursor-pointer">
              + Info Transmission (bps)
            </button>
          </div>
        </div>

        <!-- Chat Input Bar -->
        <form id="chat-form" class="p-3 border-t border-slate-200/80 bg-white flex items-end gap-2">
          <textarea
            id="chat-input"
            rows="1"
            placeholder="e.g., Add global GDP or ask why nuclear power spiked..."
            class="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:bg-white focus:border-blue-400 max-h-28"
          ></textarea>
          <button
            id="chat-submit"
            type="submit"
            class="ui-btn h-9 px-3.5 rounded-xl bg-blue-600 text-white text-xs sm:text-sm font-medium hover:bg-blue-700 disabled:opacity-45 disabled:cursor-not-allowed flex items-center justify-center shrink-0 cursor-pointer"
          >
            <span>Send</span>
          </button>
        </form>
      </aside>
    </div>
  </div>

  <!-- Manual Trend Creation Modal -->
  <div id="manual-modal" class="hidden fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-labelledby="modal-title">
    <div class="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
      <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
        <div>
          <h3 id="modal-title" class="text-base font-semibold text-slate-900">Add Custom Logarithmic Trend</h3>
          <p class="text-xs text-slate-500 mt-0.5">Enter at least 2 milestones with strictly positive numeric values (&gt; 0).</p>
        </div>
        <button id="btn-close-modal" type="button" class="ui-btn p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer" aria-label="Close modal">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
        </button>
      </div>

      <form id="manual-trend-form" class="p-5 overflow-y-auto custom-scroll space-y-4">
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label class="flex flex-col gap-1 sm:col-span-2">
            <span class="text-xs font-medium text-slate-700">Trend Name *</span>
            <input id="mt-name" type="text" required placeholder="e.g., Global Energy Output" class="rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400" />
          </label>
          <label class="flex flex-col gap-1">
            <span class="text-xs font-medium text-slate-700">Short Unit *</span>
            <input id="mt-unit" type="text" required placeholder="e.g., Watts, km, FLOPS" class="rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400" />
          </label>
        </div>

        <label class="flex flex-col gap-1">
          <span class="text-xs font-medium text-slate-700">Description</span>
          <input id="mt-desc" type="text" placeholder="Short context about what this metric measures" class="rounded-xl border border-slate-200 px-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400" />
        </label>

        <div>
          <div class="flex items-center justify-between mb-2">
            <span class="text-xs font-semibold text-slate-700">Milestones (Years Before Present ≥ 1, Value &gt; 0)</span>
            <button id="btn-add-point-row" type="button" class="ui-btn text-xs font-medium text-blue-600 hover:text-blue-700 px-2 py-1 rounded-lg hover:bg-blue-50 cursor-pointer">
              + Add Row
            </button>
          </div>

          <div class="border border-slate-200 rounded-xl overflow-hidden">
            <div class="grid grid-cols-12 gap-2 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-500 border-b border-slate-200">
              <div class="col-span-3">Years Ago (ybp)</div>
              <div class="col-span-3">Label / Era</div>
              <div class="col-span-3">Milestone</div>
              <div class="col-span-2">Value (&gt;0)</div>
              <div class="col-span-1"></div>
            </div>
            <div id="mt-points-container" class="divide-y divide-slate-100">
              <!-- Dynamic input rows -->
            </div>
          </div>
        </div>

        <div id="mt-error" class="hidden text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2"></div>

        <div class="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button id="btn-cancel-modal" type="button" class="ui-btn px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer">
            Cancel
          </button>
          <button type="submit" class="ui-btn px-4 py-2 rounded-xl text-xs sm:text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 shadow-xs cursor-pointer">
            Plot Trend on Chart
          </button>
        </div>
      </form>
    </div>
  </div>

  <!-- Application Script -->
  <script>
    (function () {
      "use strict";

      /* =========================================================================
       * 1. CONSTANTS, CURATED PALETTE & BUILT-IN HISTORICAL TRENDS
       * ========================================================================= */
      const STORAGE_KEY = "logscale_custom_trends_v1";
      const MAX_YBP = 2000000;
      const LOG_MAX_YBP = Math.log10(MAX_YBP);

      const COLOR_PALETTE = [
        "#e11d48", // Rose
        "#0891b2", // Cyan
        "#ea580c", // Orange
        "#4f46e5", // Indigo
        "#0d9488", // Teal
        "#c026d3", // Fuchsia
        "#65a30d", // Lime
        "#be123c"  // Crimson
      ];

      const MARKER_SHAPES = ["circle", "diamond", "triangle", "square"];

      const BUILTIN_TRENDS = [
        {
          id: "weapon_power",
          name: "Weapon Power",
          unit: "Joules",
          shortUnit: "J",
          description: "Peak single-use kinetic, chemical, or nuclear energy release",
          color: "#2563eb",
          marker: "circle",
          isCustom: false,
          active: true,
          points: [
            { yearsBeforePresent: 2000000, timeLabel: "2M ya", era: "Early Homo", milestone: "Hand-axe / Club", value: 100, note: "Muscle-limited percussors; early hominins remain regular prey." },
            { yearsBeforePresent: 1000000, timeLabel: "1M ya", era: "Homo erectus", milestone: "Acheulean Hand-axe", value: 120, note: "Improved stone geometry and early fire use." },
            { yearsBeforePresent: 300000, timeLabel: "300k ya", era: "Early H. sapiens", milestone: "Thrown Wooden Spear", value: 150, note: "First reliable standoff lethality; fire-defended camps." },
            { yearsBeforePresent: 40000, timeLabel: "40k ya", era: "Upper Paleolithic", milestone: "Bow & Arrow", value: 100, note: "Elastic energy trades raw impact Joules for long-range precision." },
            { yearsBeforePresent: 7000, timeLabel: "7k ya", era: "Neolithic", milestone: "Neolithic Bow", value: 120, note: "Fortified agricultural settlements drive predators away." },
            { yearsBeforePresent: 3000, timeLabel: "3k ya", era: "Bronze / Iron Age", milestone: "Composite Bow / Iron", value: 250, note: "Laminated limbs and metallurgy increase penetration." },
            { yearsBeforePresent: 300, timeLabel: "300 ya", era: "Early Modern", milestone: "Black Powder Musket", value: 2500, note: "Chemical propellant replaces muscle power." },
            { yearsBeforePresent: 100, timeLabel: "100 ya", era: "Industrial Era", milestone: "Modern Rifled Firearm", value: 3500, note: "Smokeless powder and supersonic projectiles." },
            { yearsBeforePresent: 81.5, timeLabel: "Mar 1945", era: "WWII Conventional", milestone: "Grand Slam Bomb", value: 2.76e10, note: "Physical ceiling of conventional chemical high explosives." },
            { yearsBeforePresent: 80.5, timeLabel: "Aug 1945", era: "Atomic Age", milestone: "Fat Man Atomic Bomb", value: 8.8e13, note: "Nuclear fission shatters chemical bond limits (+3.5 OoM overnight)." },
            { yearsBeforePresent: 65, timeLabel: "1961", era: "Thermonuclear Peak", milestone: "Tsar Bomba (50 Mt)", value: 2.1e17, note: "Peak single-device thermonuclear fusion yield ever tested." },
            { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern Era", milestone: "Strategic Nuclear Ceiling", value: 2.1e17, note: "Single-weapon energy exceeds biological survival bounds." }
          ]
        },
        {
          id: "global_population",
          name: "Global Population",
          unit: "People",
          shortUnit: "people",
          description: "Estimated total global human population across eras",
          color: "#16a34a",
          marker: "diamond",
          isCustom: false,
          active: true,
          points: [
            { yearsBeforePresent: 2000000, timeLabel: "2M ya", era: "Early Homo", milestone: "Small Foraging Bands", value: 100000, note: "Scattered African populations under heavy predation." },
            { yearsBeforePresent: 1000000, timeLabel: "1M ya", era: "Homo erectus", milestone: "Out-of-Africa Dispersal", value: 500000, note: "Range expands across Eurasia." },
            { yearsBeforePresent: 300000, timeLabel: "300k ya", era: "Early H. sapiens", milestone: "Fire-Defended Bands", value: 500000, note: "Nighttime survival secured; brain volume peaks." },
            { yearsBeforePresent: 40000, timeLabel: "40k ya", era: "Upper Paleolithic", milestone: "Global Hunter-Gatherers", value: 1500000, note: "Human density surpasses large carnivore carrying capacity." },
            { yearsBeforePresent: 7000, timeLabel: "7k ya", era: "Neolithic", milestone: "Agricultural Villages", value: 15000000, note: "Farming unlocks 10× population density surge." },
            { yearsBeforePresent: 3000, timeLabel: "3k ya", era: "Bronze / Iron Age", milestone: "Early Empires & Cities", value: 75000000, note: "Organized agriculture and urban trade networks." },
            { yearsBeforePresent: 300, timeLabel: "300 ya", era: "Early Modern", milestone: "Pre-Industrial Expansion", value: 600000000, note: "Global maritime trade and Columbian crop exchange." },
            { yearsBeforePresent: 100, timeLabel: "100 ya", era: "Industrial Era", milestone: "2 Billion Milestone", value: 2000000000, note: "Haber-Bosch fertilizer and sanitation accelerate growth." },
            { yearsBeforePresent: 81.5, timeLabel: "Mar 1945", era: "WWII Era", milestone: "Mid-20th Century", value: 2350000000, note: "Antibiotics begin transforming global life expectancy." },
            { yearsBeforePresent: 80.5, timeLabel: "Aug 1945", era: "Atomic Age", milestone: "Post-War Baby Boom", value: 2350000000, note: "Rapid global demographic expansion begins." },
            { yearsBeforePresent: 65, timeLabel: "1961", era: "Space Age", milestone: "3 Billion Milestone", value: 3070000000, note: "Green Revolution boosts global food supply." },
            { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern Era", milestone: "8.2 Billion Humans", value: 8200000000, note: "+4.9 orders of magnitude above 2M ya baseline." }
          ]
        },
        {
          id: "travel_speed",
          name: "Max Human Travel Speed",
          unit: "km/h",
          shortUnit: "km/h",
          description: "Fastest sustained speed achieved by a living human",
          color: "#9333ea",
          marker: "triangle",
          isCustom: false,
          active: false,
          points: [
            { yearsBeforePresent: 2000000, timeLabel: "2M ya", era: "Early Homo", milestone: "Bipedal Walking", value: 5, note: "Endurance walking across African savannas." },
            { yearsBeforePresent: 40000, timeLabel: "40k ya", era: "Upper Paleolithic", milestone: "Sprinting / Early Raft", value: 15, note: "Human foot speed and coastal watercraft." },
            { yearsBeforePresent: 5500, timeLabel: "5.5k ya", era: "Eneolithic", milestone: "Domesticated Horse", value: 45, note: "First biological speed multiplier; held the record for ~5,300 years." },
            { yearsBeforePresent: 200, timeLabel: "1825", era: "Industrial Rev.", milestone: "Early Steam Locomotive", value: 48, note: "Mechanical propulsion surpasses horse galloping speed." },
            { yearsBeforePresent: 100, timeLabel: "1926", era: "Interwar Era", milestone: "Propeller Aircraft / Race Car", value: 200, note: "Internal combustion engines unlock sustained high-speed flight." },
            { yearsBeforePresent: 65, timeLabel: "1961", era: "Space Age", milestone: "Vostok 1 Orbital Spacecraft", value: 28000, note: "Yuri Gagarin reaches orbital velocity." },
            { yearsBeforePresent: 57, timeLabel: "1969", era: "Apollo Era", milestone: "Apollo 10 Return Speed", value: 39897, note: "Fastest speed ever traveled by humans during lunar reentry." },
            { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern Era", milestone: "Crewed Spacecraft Ceiling", value: 39897, note: "Apollo 10 record remains unbroken (+3.9 OoM vs. walking)." }
          ]
        },
        {
          id: "weapon_range",
          name: "Weapon Lethal Range",
          unit: "Meters",
          shortUnit: "m",
          description: "Maximum effective standoff distance of human weaponry",
          color: "#d97706",
          marker: "square",
          isCustom: false,
          active: false,
          points: [
            { yearsBeforePresent: 2000000, timeLabel: "2M ya", era: "Early Homo", milestone: "Hand-axe / Club", value: 2, note: "Close-quarters melee reach." },
            { yearsBeforePresent: 300000, timeLabel: "300k ya", era: "Early H. sapiens", milestone: "Thrown Spear", value: 10, note: "First reliable distance hunting outside predator claw range." },
            { yearsBeforePresent: 40000, timeLabel: "40k ya", era: "Upper Paleolithic", milestone: "Bow & Arrow", value: 40, note: "Accurate standoff hunting against fast prey." },
            { yearsBeforePresent: 3000, timeLabel: "3k ya", era: "Bronze / Iron Age", milestone: "Composite Bow", value: 125, note: "High draw weight extends battlefield range." },
            { yearsBeforePresent: 300, timeLabel: "300 ya", era: "Early Modern", milestone: "Smoothbore Musket", value: 100, note: "Slightly shorter accurate range than composite bows, higher kinetic impact." },
            { yearsBeforePresent: 100, timeLabel: "100 ya", era: "Industrial Era", milestone: "Rifled Firearm", value: 1000, note: "Rifled barrels and spitzer bullets push lethal range to 1 km." },
            { yearsBeforePresent: 81, timeLabel: "1945", era: "WWII Rocketry", milestone: "V-2 Ballistic Rocket", value: 300000, note: "First long-range guided ballistic missile (300 km)." },
            { yearsBeforePresent: 65, timeLabel: "1961", era: "Cold War", milestone: "Early ICBM", value: 12000000, note: "Intercontinental reach across hemispheres (12,000 km)." },
            { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern Era", milestone: "Global ICBM Range", value: 16000000, note: "Planetary-scale delivery (~16,000 km; +6.9 OoM vs. melee)." }
          ]
        }
      ];

      /* =========================================================================
       * 2. APPLICATION STATE & PERSISTENCE
       * ========================================================================= */
      function loadCustomTrends() {
        try {
          const raw = localStorage.getItem(STORAGE_KEY);
          if (!raw) return [];
          const parsed = JSON.parse(raw);
          if (!Array.isArray(parsed)) return [];
          return parsed.filter(t => t && t.id && t.name && Array.isArray(t.points) && t.points.length >= 2);
        } catch (err) {
          return [];
        }
      }

      function saveCustomTrends() {
        try {
          const customs = state.trends.filter(t => t.isCustom);
          localStorage.setItem(STORAGE_KEY, JSON.stringify(customs));
        } catch (err) {
          // Ignore storage quota errors gracefully
        }
      }

      function cloneBuiltins() {
        return BUILTIN_TRENDS.map(t => ({
          ...t,
          points: t.points.map(pt => ({ ...pt }))
        }));
      }

      const state = {
        trends: [...cloneBuiltins(), ...loadCustomTrends()],
        yMode: "dual",             // "dual" | "relative" | "normalized"
        leftTrendId: "weapon_power",
        rightTrendId: "global_population",
        yRatio: 1.00,              // Right Y stretch vs Left Y (1.00 to 3.50)
        p: 0.55,                   // X-axis compression exponent (0.25 to 1.00)
        sidebarOpen: true,
        activeHover: null,         // { trendId, pointIndex }
        chatHistory: [],           // Gemini multi-turn conversation history
        isAiLoading: false
      };

      // Rendered geometry cache for 2D hover & keyboard stepping
      let renderedPoints = []; // [{ trendId, pointIndex, x, y, trend, pt }]
      let layout = { width: 820, height: 440, padLeft: 78, padRight: 78, padTop: 40, padBottom: 72 };

      /* =========================================================================
       * 3. DOM REFERENCES
       * ========================================================================= */
      const svg = document.getElementById("chart-svg");
      const chartWrapper = document.getElementById("chart-wrapper");
      const chartEmptyState = document.getElementById("chart-empty-state");
      const chartHeading = document.getElementById("chart-heading");
      const chartSubheading = document.getElementById("chart-subheading");
      const chartLegend = document.getElementById("chart-legend");
      const trendPillBar = document.getElementById("trend-pill-bar");
      const activeCountBadge = document.getElementById("active-count-badge");

      const tooltip = document.getElementById("tooltip");
      const ttSwatch = document.getElementById("tt-swatch");
      const ttTrendName = document.getElementById("tt-trend-name");
      const ttEra = document.getElementById("tt-era");
      const ttTime = document.getElementById("tt-time");
      const ttMilestone = document.getElementById("tt-milestone");
      const ttValueHuman = document.getElementById("tt-value-human");
      const ttValueSci = document.getElementById("tt-value-sci");
      const ttLog10 = document.getElementById("tt-log10");
      const ttOomGain = document.getElementById("tt-oom-gain");
      const ttNote = document.getElementById("tt-note");
      const ttNoteWrap = document.getElementById("tt-note-wrap");

      const yModeBtns = document.querySelectorAll(".ymode-btn");
      const dualAxisControls = document.getElementById("dual-axis-controls");
      const sharedAxisNote = document.getElementById("shared-axis-note");
      const selectLeftAxis = document.getElementById("select-left-axis");
      const selectRightAxis = document.getElementById("select-right-axis");

      const ratioSlider = document.getElementById("ratio-slider");
      const ratioValue = document.getElementById("ratio-value");
      const ratioBadge = document.getElementById("ratio-badge");
      const ratioPresetBtns = document.querySelectorAll(".ratio-preset-btn");

      const compressionSlider = document.getElementById("compression-slider");
      const compressionValue = document.getElementById("compression-value");
      const compressionBadge = document.getElementById("compression-badge");
      const xPresetBtns = document.querySelectorAll(".x-preset-btn");

      const aiSidebar = document.getElementById("ai-sidebar");
      const btnToggleSidebar = document.getElementById("btn-toggle-sidebar");
      const sidebarToggleText = document.getElementById("sidebar-toggle-text");
      const btnResetDefaults = document.getElementById("btn-reset-defaults");

      const chatMessages = document.getElementById("chat-messages");
      const chatForm = document.getElementById("chat-form");
      const chatInput = document.getElementById("chat-input");
      const chatSubmit = document.getElementById("chat-submit");
      const btnClearChat = document.getElementById("btn-clear-chat");
      const starterChips = document.querySelectorAll(".starter-chip");

      // Manual Modal Elements
      const manualModal = document.getElementById("manual-modal");
      const btnOpenManual = document.getElementById("btn-open-manual");
      const btnCloseModal = document.getElementById("btn-close-modal");
      const btnCancelModal = document.getElementById("btn-cancel-modal");
      const manualForm = document.getElementById("manual-trend-form");
      const mtName = document.getElementById("mt-name");
      const mtUnit = document.getElementById("mt-unit");
      const mtDesc = document.getElementById("mt-desc");
      const mtPointsContainer = document.getElementById("mt-points-container");
      const btnAddPointRow = document.getElementById("btn-add-point-row");
      const mtError = document.getElementById("mt-error");

      /* =========================================================================
       * 4. HELPER FORMATTERS & SVG UTILITIES
       * ========================================================================= */
      const SVG_NS = "http://www.w3.org/2000/svg";
      function createSvgEl(tag, attrs = {}) {
        const el = document.createElementNS(SVG_NS, tag);
        for (const [k, v] of Object.entries(attrs)) {
          el.setAttribute(k, v);
        }
        return el;
      }

      const SUPERSCRIPTS = {
        "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴",
        "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "-": "⁻"
      };
      function toSup(num) {
        return String(num).split("").map(c => SUPERSCRIPTS[c] || c).join("");
      }

      function formatValueHuman(val, shortUnit) {
        const u = shortUnit ? ` ${shortUnit}` : "";
        if (val === 0) return `0${u}`;
        const abs = Math.abs(val);
        if (abs < 0.01) return `${val.toExponential(1)}${u}`;
        if (abs < 1000) {
          const str = abs < 10 ? Number(val.toFixed(2)) : Math.round(val);
          return `${str}${u}`;
        }
        if (abs < 1e6) return `${(val / 1e3).toFixed(abs < 1e4 ? 2 : 1)}k${u}`;
        if (abs < 1e9) return `${(val / 1e6).toFixed(abs < 1e7 ? 2 : 1)}M${u}`;
        if (abs < 1e12) return `${(val / 1e9).toFixed(abs < 1e10 ? 2 : 1)}B${u}`;
        if (abs < 1e15) return `${(val / 1e12).toFixed(1)}T${u}`;
        const exp = Math.floor(Math.log10(abs));
        const mant = val / Math.pow(10, exp);
        return `${mant.toFixed(1)}×10${toSup(exp)}${u}`;
      }

      function formatValueSci(val, unit) {
        const exp = Math.floor(Math.log10(Math.abs(val)));
        if (exp >= -1 && exp <= 4) {
          return `${Number(val.toPrecision(4)).toLocaleString()} ${unit || ""}`.trim();
        }
        const mant = val / Math.pow(10, exp);
        return `${mant.toFixed(2)} × 10^${exp} ${unit || ""}`.trim();
      }

      function formatTickPower(exp, shortUnit) {
        const r = Math.round(exp);
        if (shortUnit === "people" || shortUnit === "People") {
          if (r === 3) return "1k";
          if (r === 4) return "10k";
          if (r === 5) return "100k";
          if (r === 6) return "1M";
          if (r === 7) return "10M";
          if (r === 8) return "100M";
          if (r === 9) return "1B";
          if (r === 10) return "10B";
          if (r === 11) return "100B";
          if (r === 12) return "1T";
          return `10${toSup(r)}`;
        }
        if (r >= 0 && r <= 3) {
          const base = Math.pow(10, r);
          return shortUnit && shortUnit.length <= 4 ? `${base} ${shortUnit}` : `${base}`;
        }
        const suffix = shortUnit && shortUnit.length <= 4 ? ` ${shortUnit}` : "";
        return `10${toSup(r)}${suffix}`;
      }

      function getNextPaletteColor() {
        const used = new Set(state.trends.map(t => t.color.toLowerCase()));
        for (const c of COLOR_PALETTE) {
          if (!used.has(c.toLowerCase())) return c;
        }
        return COLOR_PALETTE[state.trends.length % COLOR_PALETTE.length];
      }

      function getNextMarkerShape() {
        return MARKER_SHAPES[state.trends.length % MARKER_SHAPES.length];
      }

      function markerSvgIcon(shape, color, size = 11) {
        const s = size;
        const c = s / 2;
        if (shape === "diamond") {
          return `<svg width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" class="shrink-0" aria-hidden="true"><polygon points="${c},1 ${s-1},${c} ${c},${s-1} 1,${c}" fill="${color}" /></svg>`;
        }
        if (shape === "triangle") {
          return `<svg width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" class="shrink-0" aria-hidden="true"><polygon points="${c},1 ${s-1},${s-1.5} 1,${s-1.5}" fill="${color}" /></svg>`;
        }
        if (shape === "square") {
          return `<svg width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" class="shrink-0" aria-hidden="true"><rect x="1.5" y="1.5" width="${s-3}" height="${s-3}" rx="1.2" fill="${color}" /></svg>`;
        }
        return `<svg width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" class="shrink-0" aria-hidden="true"><circle cx="${c}" cy="${c}" r="${c-1.5}" fill="${color}" /></svg>`;
      }

      function createSvgMarker(shape, cx, cy, r, color, strokeW = 2.2) {
        if (shape === "diamond") {
          const d = r * 1.18;
          return createSvgEl("polygon", {
            points: `${cx.toFixed(2)},${(cy - d).toFixed(2)} ${(cx + d).toFixed(2)},${cy.toFixed(2)} ${cx.toFixed(2)},${(cy + d).toFixed(2)} ${(cx - d).toFixed(2)},${cy.toFixed(2)}`,
            fill: "#ffffff",
            stroke: color,
            "stroke-width": strokeW
          });
        }
        if (shape === "triangle") {
          const h = r * 1.25;
          const w = r * 1.15;
          return createSvgEl("polygon", {
            points: `${cx.toFixed(2)},${(cy - h).toFixed(2)} ${(cx + w).toFixed(2)},${(cy + h * 0.78).toFixed(2)} ${(cx - w).toFixed(2)},${(cy + h * 0.78).toFixed(2)}`,
            fill: "#ffffff",
            stroke: color,
            "stroke-width": strokeW,
            "stroke-linejoin": "round"
          });
        }
        if (shape === "square") {
          const s = r * 1.75;
          return createSvgEl("rect", {
            x: (cx - s / 2).toFixed(2),
            y: (cy - s / 2).toFixed(2),
            width: s.toFixed(2),
            height: s.toFixed(2),
            rx: "1.6",
            fill: "#ffffff",
            stroke: color,
            "stroke-width": strokeW
          });
        }
        return createSvgEl("circle", {
          cx: cx.toFixed(2),
          cy: cy.toFixed(2),
          r: r.toFixed(2),
          fill: "#ffffff",
          stroke: color,
          "stroke-width": strokeW
        });
      }

      function getActiveTrends() {
        return state.trends.filter(t => t.active);
      }

      function ensureValidAxisSelections() {
        const active = getActiveTrends();
        if (active.length === 0) {
          state.leftTrendId = null;
          state.rightTrendId = null;
          return;
        }
        if (!active.some(t => t.id === state.leftTrendId)) {
          state.leftTrendId = active[0].id;
        }
        if (active.length === 1) {
          state.rightTrendId = null;
        } else if (!active.some(t => t.id === state.rightTrendId) || state.rightTrendId === state.leftTrendId) {
          const other = active.find(t => t.id !== state.leftTrendId);
          state.rightTrendId = other ? other.id : null;
        }
      }

      /* =========================================================================
       * 5. UI SYNC (PILL BAR, DROPDOWNS, MODE BUTTONS, LEGEND)
       * ========================================================================= */
      function renderTrendPillBar() {
        trendPillBar.innerHTML = "";
        const activeCount = getActiveTrends().length;
        activeCountBadge.textContent = `${activeCount} of ${state.trends.length} active`;

        state.trends.forEach(trend => {
          const wrap = document.createElement("div");
          wrap.className = "inline-flex items-center";

          const btn = document.createElement("button");
          btn.type = "button";
          btn.setAttribute("aria-pressed", String(trend.active));
          btn.className = trend.active
            ? "ui-btn inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border shadow-xs cursor-pointer"
            : "ui-btn inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100 hover:text-slate-700 cursor-pointer";

          if (trend.active) {
            btn.style.borderColor = trend.color;
            btn.style.backgroundColor = `${trend.color}12`;
            btn.style.color = "#0f172a";
          }

          btn.innerHTML = `${markerSvgIcon(trend.marker, trend.active ? trend.color : "#94a3b8", 11)}<span>${escapeHtml(trend.name)}</span><span class="text-[10px] font-mono-num opacity-65">(${escapeHtml(trend.shortUnit)})</span>`;
          btn.addEventListener("click", () => {
            trend.active = !trend.active;
            ensureValidAxisSelections();
            syncAllUI();
          });

          wrap.appendChild(btn);

          if (trend.isCustom) {
            const delBtn = document.createElement("button");
            delBtn.type = "button";
            delBtn.title = `Remove ${trend.name}`;
            delBtn.setAttribute("aria-label", `Remove ${trend.name}`);
            delBtn.className = "ui-btn -ml-1.5 w-5 h-5 rounded-full bg-white border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-300 flex items-center justify-center text-xs shadow-xs cursor-pointer z-10";
            delBtn.textContent = "×";
            delBtn.addEventListener("click", (e) => {
              e.stopPropagation();
              state.trends = state.trends.filter(t => t.id !== trend.id);
              saveCustomTrends();
              ensureValidAxisSelections();
              syncAllUI();
            });
            wrap.appendChild(delBtn);
          }

          trendPillBar.appendChild(wrap);
        });
      }

      function renderAxisDropdowns() {
        const active = getActiveTrends();
        selectLeftAxis.innerHTML = "";
        selectRightAxis.innerHTML = "";

        if (active.length === 0) {
          selectLeftAxis.disabled = true;
          selectRightAxis.disabled = true;
          return;
        }

        selectLeftAxis.disabled = false;
        active.forEach(t => {
          const opt = document.createElement("option");
          opt.value = t.id;
          opt.textContent = `${t.name} (${t.shortUnit})`;
          if (t.id === state.leftTrendId) opt.selected = true;
          selectLeftAxis.appendChild(opt);
        });

        if (active.length < 2) {
          selectRightAxis.disabled = true;
          const opt = document.createElement("option");
          opt.value = "";
          opt.textContent = "Activate a 2nd trend";
          selectRightAxis.appendChild(opt);
        } else {
          selectRightAxis.disabled = false;
          active.forEach(t => {
            const opt = document.createElement("option");
            opt.value = t.id;
            opt.textContent = `${t.name} (${t.shortUnit})`;
            if (t.id === state.rightTrendId) opt.selected = true;
            selectRightAxis.appendChild(opt);
          });
        }
      }

      function syncModeControls() {
        yModeBtns.forEach(btn => {
          const isAct = btn.getAttribute("data-ymode") === state.yMode;
          btn.className = isAct
            ? "ymode-btn ui-btn px-2.5 py-1 rounded-lg text-xs font-medium bg-white text-slate-900 shadow-xs cursor-pointer"
            : "ymode-btn ui-btn px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer";
        });

        if (state.yMode === "dual") {
          dualAxisControls.classList.remove("hidden");
          sharedAxisNote.classList.add("hidden");
        } else if (state.yMode === "relative") {
          dualAxisControls.classList.add("hidden");
          sharedAxisNote.classList.remove("hidden");
          sharedAxisNote.innerHTML = `<strong class="text-slate-800">Relative Growth (+OoM):</strong> Every active trend is anchored at <span class="font-mono-num font-semibold text-slate-800">0</span> at its earliest milestone on a single shared logarithmic Y-axis. This enables exact 1:1 visual comparison across unlimited trends with completely different units (Joules, People, FLOPS, km/h).`;
        } else {
          dualAxisControls.classList.add("hidden");
          sharedAxisNote.classList.remove("hidden");
          sharedAxisNote.innerHTML = `<strong class="text-slate-800">Normalized Shape (0–100%):</strong> Each active trend's logarithmic min-to-max span is mapped to <span class="font-mono-num font-semibold text-slate-800">0% – 100%</span> vertical height so you can compare curve shapes and inflection timing side by side.`;
        }

        // Update Ratio UI
        ratioSlider.value = state.yRatio.toFixed(2);
        ratioValue.textContent = `${state.yRatio.toFixed(2)}×`;
        ratioBadge.textContent = Math.abs(state.yRatio - 1.0) < 0.02
          ? "1:1 Locked (1.00×)"
          : `Right Stretched ${state.yRatio.toFixed(2)}×`;
        ratioPresetBtns.forEach(btn => {
          const r = parseFloat(btn.getAttribute("data-ratio"));
          const match = Math.abs(r - state.yRatio) < 0.03;
          btn.className = match
            ? "ratio-preset-btn ui-btn px-2 py-0.5 rounded-md text-[11px] font-medium bg-white text-slate-900 shadow-xs cursor-pointer"
            : "ratio-preset-btn ui-btn px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer";
        });

        // Update X Compression UI
        compressionSlider.value = state.p.toFixed(2);
        compressionValue.textContent = `p=${state.p.toFixed(2)}`;
        const compLabel = state.p >= 0.92 ? "Standard Log" : (state.p <= 0.42 ? "Compact Ancient" : "Closer Ancient");
        compressionBadge.textContent = `${compLabel} (p = ${state.p.toFixed(2)})`;
        xPresetBtns.forEach(btn => {
          const bp = parseFloat(btn.getAttribute("data-p"));
          const match = Math.abs(bp - state.p) < 0.015;
          btn.className = match
            ? "x-preset-btn ui-btn px-2 py-0.5 rounded-md text-[11px] font-medium bg-white text-slate-900 shadow-xs cursor-pointer"
            : "x-preset-btn ui-btn px-2 py-0.5 rounded-md text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer";
        });
      }

      function syncHeaderAndLegend() {
        const active = getActiveTrends();
        if (active.length === 0) {
          chartHeading.textContent = "Select a Trend to Explore";
          chartSubheading.textContent = "Toggle any trend pill above or ask the AI Researcher to generate a new dataset";
          chartLegend.innerHTML = "";
          return;
        }

        if (active.length <= 2) {
          chartHeading.textContent = active.map(t => t.name).join(" vs. ");
        } else {
          chartHeading.textContent = `Comparing ${active.length} Logarithmic Trends`;
        }

        if (state.yMode === "dual") {
          const ratioDesc = Math.abs(state.yRatio - 1.0) < 0.02
            ? "1:1 Locked True OoM"
            : `Right Y stretched ${state.yRatio.toFixed(2)}×`;
          chartSubheading.textContent = `Dual logarithmic Y-axes (${ratioDesc}) · Compressed timeline (p = ${state.p.toFixed(2)})`;
        } else if (state.yMode === "relative") {
          chartSubheading.textContent = `Shared +Orders of Magnitude Y-axis (anchored at 0) · Compressed timeline (p = ${state.p.toFixed(2)})`;
        } else {
          chartSubheading.textContent = `Normalized 0–100% logarithmic shape comparison · Compressed timeline (p = ${state.p.toFixed(2)})`;
        }

        // Build Legend
        chartLegend.innerHTML = "";
        active.forEach(t => {
          let axisTag = "";
          if (state.yMode === "dual") {
            if (t.id === state.leftTrendId) axisTag = " · Left Y";
            else if (t.id === state.rightTrendId) axisTag = " · Right Y";
            else axisTag = " · Auto-fit Log";
          } else if (state.yMode === "relative") {
            const firstV = t.points[0].value;
            const lastV = t.points[t.points.length - 1].value;
            const gain = Math.log10(lastV / firstV);
            axisTag = ` (${gain >= 0 ? "+" : ""}${gain.toFixed(1)} OoM)`;
          }

          const item = document.createElement("div");
          item.className = "inline-flex items-center gap-1.5";
          item.innerHTML = `${markerSvgIcon(t.marker, t.color, 11)}<span class="font-medium text-slate-800">${escapeHtml(t.name)}</span><span class="text-slate-400 font-mono-num text-[11px]">${escapeHtml(t.shortUnit)}${escapeHtml(axisTag)}</span>`;
          chartLegend.appendChild(item);
        });
      }

      /* =========================================================================
       * 6. SVG CHART RENDERING ENGINE
       * ========================================================================= */
      function xScale(ybp) {
        const plotW = layout.width - layout.padLeft - layout.padRight;
        const clamped = Math.max(1, Math.min(MAX_YBP, ybp));
        const u = Math.log10(clamped) / LOG_MAX_YBP;
        const xNorm = 1 - Math.pow(u, state.p);
        return layout.padLeft + xNorm * plotW;
      }

      function computeLogBounds(trend) {
        const logs = trend.points.map(pt => Math.log10(Math.max(1e-12, pt.value)));
        let minL = Math.min(...logs);
        let maxL = Math.max(...logs);
        if (maxL - minL < 1) {
          minL -= 0.5;
          maxL += 0.5;
        }
        const niceMin = Math.floor(minL) - 1;
        const niceMax = Math.ceil(maxL) + (Math.ceil(maxL) - maxL < 0.25 ? 1 : 0);
        return {
          min: niceMin,
          max: niceMax,
          span: Math.max(1, niceMax - niceMin),
          base: logs[0]
        };
      }

      function renderChart() {
        const active = getActiveTrends();
        renderedPoints = [];

        if (active.length === 0) {
          svg.innerHTML = "";
          chartEmptyState.classList.remove("hidden");
          clearTooltip();
          return;
        }
        chartEmptyState.classList.add("hidden");

        const containerW = chartWrapper.clientWidth || 820;
        const isMobile = containerW < 540;
        const hasRightAxis = state.yMode === "dual" && active.length >= 2 && state.rightTrendId;

        layout = {
          width: Math.max(310, containerW),
          height: isMobile ? 390 : 450,
          padLeft: isMobile ? 60 : 80,
          padRight: hasRightAxis ? (isMobile ? 58 : 78) : (isMobile ? 22 : 34),
          padTop: 38,
          padBottom: 74
        };

        const plotLeft = layout.padLeft;
        const plotRight = layout.width - layout.padRight;
        const plotTop = layout.padTop;
        const plotBottom = layout.height - layout.padBottom;
        const plotW = plotRight - plotLeft;
        const plotH = plotBottom - plotTop;

        svg.setAttribute("viewBox", `0 0 ${layout.width} ${layout.height}`);
        svg.innerHTML = "";

        // Defs: Gradient for Last 100 Years band + active glow
        const defs = createSvgEl("defs");
        const grad = createSvgEl("linearGradient", { id: "cliff-grad", x1: "0%", y1: "0%", x2: "0%", y2: "100%" });
        grad.appendChild(createSvgEl("stop", { offset: "0%", "stop-color": "#ef4444", "stop-opacity": "0.10" }));
        grad.appendChild(createSvgEl("stop", { offset: "100%", "stop-color": "#ef4444", "stop-opacity": "0.02" }));
        defs.appendChild(grad);

        const glow = createSvgEl("filter", { id: "pt-glow", x: "-60%", y: "-60%", width: "220%", height: "220%" });
        glow.appendChild(createSvgEl("feGaussianBlur", { stdDeviation: "2.5", result: "blur" }));
        const merge = createSvgEl("feMerge");
        merge.appendChild(createSvgEl("feMergeNode", { in: "blur" }));
        merge.appendChild(createSvgEl("feMergeNode", { in: "SourceGraphic" }));
        glow.appendChild(merge);
        defs.appendChild(glow);

        // Clip path for curves so stretched Dual-Axis curves stay neatly inside plot area
        const clip = createSvgEl("clipPath", { id: "plot-clip" });
        clip.appendChild(createSvgEl("rect", {
          x: plotLeft - 10,
          y: plotTop - 10,
          width: plotW + 20,
          height: plotH + 20
        }));
        defs.appendChild(clip);
        svg.appendChild(defs);

        // Determine Y mapping functions per trend
        const yMapByTrend = new Map();
        const gridGroup = createSvgEl("g", { class: "grid-group" });
        const leftAxisGroup = createSvgEl("g", { class: "left-axis" });
        const rightAxisGroup = createSvgEl("g", { class: "right-axis" });

        if (state.yMode === "dual") {
          const leftTrend = active.find(t => t.id === state.leftTrendId) || active[0];
          const rightTrend = active.find(t => t.id === state.rightTrendId) || null;
          const leftBounds = computeLogBounds(leftTrend);

          // Left Y Mapping
          const leftYFn = (val) => {
            const l = Math.log10(Math.max(1e-12, val));
            const frac = (l - leftBounds.min) / leftBounds.span;
            return plotBottom - frac * plotH;
          };
          yMapByTrend.set(leftTrend.id, leftYFn);

          // Left Axis Ticks & Horizontal Grid
          const leftStep = leftBounds.span <= 6 ? 1 : (leftBounds.span <= 12 ? 2 : 3);
          const leftTicks = [];
          for (let e = Math.ceil(leftBounds.min); e <= Math.floor(leftBounds.max); e++) {
            if ((e - Math.ceil(leftBounds.min)) % leftStep === 0 || e === Math.floor(leftBounds.max)) {
              leftTicks.push(e);
            }
          }
          let lastLeftY = Infinity;
          leftTicks.forEach(exp => {
            const y = leftYFn(Math.pow(10, exp));
            if (y < plotTop - 4 || y > plotBottom + 4) return;
            if (Math.abs(lastLeftY - y) < 22) return;
            lastLeftY = y;

            gridGroup.appendChild(createSvgEl("line", {
              x1: plotLeft, y1: y, x2: plotRight, y2: y,
              stroke: exp === Math.ceil(leftBounds.min) ? "#cbd5e1" : "#e2e8f0",
              "stroke-width": "1"
            }));

            const lbl = createSvgEl("text", {
              x: plotLeft - 9, y: y + 4,
              "text-anchor": "end",
              fill: "#334155",
              "font-size": isMobile ? "9.5" : "11",
              class: "font-mono-num"
            });
            lbl.textContent = formatTickPower(exp, leftTrend.shortUnit);
            leftAxisGroup.appendChild(lbl);
          });

          // Left Axis Title
          const leftTitle = createSvgEl("text", {
            x: -(plotTop + plotH / 2),
            y: isMobile ? 13 : 16,
            transform: "rotate(-90)",
            "text-anchor": "middle",
            fill: leftTrend.color,
            "font-size": isMobile ? "10" : "11.5",
            "font-weight": "600"
          });
          leftTitle.textContent = `${leftTrend.name} (${leftTrend.shortUnit})`;
          leftAxisGroup.appendChild(leftTitle);

          // Right Y Mapping (aligned baseline + yRatio stretch)
          if (rightTrend) {
            const rightBounds = computeLogBounds(rightTrend);
            const baseFrac = (leftBounds.base - leftBounds.min) / leftBounds.span;
            const rightSpan = leftBounds.span / state.yRatio;
            const rightMin = rightBounds.base - baseFrac * rightSpan;
            const rightMax = rightMin + rightSpan;

            const rightYFn = (val) => {
              const l = Math.log10(Math.max(1e-12, val));
              const frac = (l - rightMin) / rightSpan;
              return plotBottom - frac * plotH;
            };
            yMapByTrend.set(rightTrend.id, rightYFn);

            const rightStep = rightSpan <= 6 ? 1 : (rightSpan <= 12 ? 2 : 3);
            let lastRightY = Infinity;
            for (let e = Math.ceil(rightMin); e <= Math.floor(rightMax); e++) {
              if (rightStep > 1 && Math.abs(e - Math.round(rightBounds.base)) % rightStep !== 0 && e !== Math.floor(rightMax)) continue;
              const y = rightYFn(Math.pow(10, e));
              if (y < plotTop - 4 || y > plotBottom + 4) continue;
              if (Math.abs(lastRightY - y) < 22) continue;
              lastRightY = y;

              rightAxisGroup.appendChild(createSvgEl("line", {
                x1: plotRight, y1: y, x2: plotRight + 5, y2: y,
                stroke: rightTrend.color,
                "stroke-width": "1",
                opacity: "0.7"
              }));

              const rLbl = createSvgEl("text", {
                x: plotRight + 9, y: y + 4,
                "text-anchor": "start",
                fill: rightTrend.color,
                "font-size": isMobile ? "9.5" : "11",
                class: "font-mono-num"
              });
              rLbl.textContent = formatTickPower(e, rightTrend.shortUnit);
              rightAxisGroup.appendChild(rLbl);
            }

            const rightTitle = createSvgEl("text", {
              x: plotTop + plotH / 2,
              y: -(layout.width - (isMobile ? 13 : 16)),
              transform: "rotate(90)",
              "text-anchor": "middle",
              fill: rightTrend.color,
              "font-size": isMobile ? "10" : "11.5",
              "font-weight": "600"
            });
            rightTitle.textContent = `${rightTrend.name} (${rightTrend.shortUnit})`;
            rightAxisGroup.appendChild(rightTitle);
          }

          // Any 3rd+ active trends in Dual mode auto-fit cleanly onto plot height
          active.forEach(t => {
            if (yMapByTrend.has(t.id)) return;
            const b = computeLogBounds(t);
            yMapByTrend.set(t.id, (val) => {
              const l = Math.log10(Math.max(1e-12, val));
              const frac = (l - b.min) / b.span;
              return plotBottom - frac * plotH;
            });
          });

        } else if (state.yMode === "relative") {
          // Shared +Orders of Magnitude Y-Axis anchored at 0
          let minOom = 0;
          let maxOom = 1;
          active.forEach(t => {
            const base = t.points[0].value;
            t.points.forEach(pt => {
              const oom = Math.log10(Math.max(1e-12, pt.value) / Math.max(1e-12, base));
              if (oom < minOom) minOom = oom;
              if (oom > maxOom) maxOom = oom;
            });
          });
          const yMin = Math.floor(minOom) - 1;
          const yMax = Math.ceil(maxOom) + 1;
          const ySpan = Math.max(2, yMax - yMin);

          active.forEach(t => {
            const base = Math.max(1e-12, t.points[0].value);
            yMapByTrend.set(t.id, (val) => {
              const oom = Math.log10(Math.max(1e-12, val) / base);
              const frac = (oom - yMin) / ySpan;
              return plotBottom - frac * plotH;
            });
          });

          const step = ySpan <= 7 ? 1 : (ySpan <= 14 ? 2 : 3);
          let lastY = Infinity;
          for (let o = yMin; o <= yMax; o++) {
            if (o !== 0 && o !== yMax && Math.abs(o) % step !== 0) continue;
            const frac = (o - yMin) / ySpan;
            const y = plotBottom - frac * plotH;
            if (Math.abs(lastY - y) < 20 && o !== 0) continue;
            lastY = y;

            gridGroup.appendChild(createSvgEl("line", {
              x1: plotLeft, y1: y, x2: plotRight, y2: y,
              stroke: o === 0 ? "#64748b" : "#e2e8f0",
              "stroke-width": o === 0 ? "1.3" : "1",
              "stroke-dasharray": o === 0 ? "4,3" : "none"
            }));

            const lbl = createSvgEl("text", {
              x: plotLeft - 9, y: y + 4,
              "text-anchor": "end",
              fill: o === 0 ? "#0f172a" : "#475569",
              "font-size": isMobile ? "9.5" : "11",
              "font-weight": o === 0 ? "600" : "400",
              class: "font-mono-num"
            });
            lbl.textContent = o === 0 ? "0 (1×)" : (o > 0 ? `+${o}` : `${o}`);
            leftAxisGroup.appendChild(lbl);
          }

          const leftTitle = createSvgEl("text", {
            x: -(plotTop + plotH / 2),
            y: isMobile ? 13 : 16,
            transform: "rotate(-90)",
            "text-anchor": "middle",
            fill: "#0f172a",
            "font-size": isMobile ? "10" : "11.5",
            "font-weight": "600"
          });
          leftTitle.textContent = "Relative Growth (+Orders of Magnitude)";
          leftAxisGroup.appendChild(leftTitle);

        } else {
          // Normalized Shape (0 - 100%)
          active.forEach(t => {
            const logs = t.points.map(pt => Math.log10(Math.max(1e-12, pt.value)));
            const minL = Math.min(...logs);
            const maxL = Math.max(...logs);
            const span = maxL - minL;
            yMapByTrend.set(t.id, (val) => {
              const l = Math.log10(Math.max(1e-12, val));
              const pct = span < 1e-6 ? 0.5 : (l - minL) / span;
              return plotBottom - pct * plotH;
            });
          });

          [0, 25, 50, 75, 100].forEach(pct => {
            const y = plotBottom - (pct / 100) * plotH;
            gridGroup.appendChild(createSvgEl("line", {
              x1: plotLeft, y1: y, x2: plotRight, y2: y,
              stroke: pct === 0 ? "#cbd5e1" : "#e2e8f0",
              "stroke-width": "1"
            }));
            const lbl = createSvgEl("text", {
              x: plotLeft - 9, y: y + 4,
              "text-anchor": "end",
              fill: "#475569",
              "font-size": isMobile ? "9.5" : "11",
              class: "font-mono-num"
            });
            lbl.textContent = `${pct}%`;
            leftAxisGroup.appendChild(lbl);
          });

          const leftTitle = createSvgEl("text", {
            x: -(plotTop + plotH / 2),
            y: isMobile ? 13 : 16,
            transform: "rotate(-90)",
            "text-anchor": "middle",
            fill: "#0f172a",
            "font-size": isMobile ? "10" : "11.5",
            "font-weight": "600"
          });
          leftTitle.textContent = "Normalized Log Span (0–100%)";
          leftAxisGroup.appendChild(leftTitle);
        }

        svg.appendChild(gridGroup);
        svg.appendChild(leftAxisGroup);
        svg.appendChild(rightAxisGroup);

        // Shaded Band: Last 100 Years (100 ya -> Present)
        const x100 = xScale(100);
        const xPres = xScale(1);
        const bandW = Math.max(12, xPres - x100);
        const cliffGroup = createSvgEl("g", { class: "cliff-band" });
        cliffGroup.appendChild(createSvgEl("rect", {
          x: x100, y: plotTop, width: bandW, height: plotH, rx: 4,
          fill: "url(#cliff-grad)"
        }));
        cliffGroup.appendChild(createSvgEl("line", {
          x1: x100, y1: plotTop, x2: x100, y2: plotBottom,
          stroke: "#f87171", "stroke-width": "1.2", "stroke-dasharray": "4,3"
        }));
        const bandText = createSvgEl("text", {
          x: bandW < 140 ? plotRight : x100 + bandW / 2,
          y: plotTop - 11,
          "text-anchor": bandW < 140 ? "end" : "middle",
          fill: "#dc2626",
          "font-size": isMobile ? "9.5" : "10.5",
          "font-weight": "600"
        });
        bandText.textContent = "Last 100 Years";
        cliffGroup.appendChild(bandText);
        svg.appendChild(cliffGroup);

        // X-Axis Ticks with Auto-Staggering Collision Avoidance
        const rawTicks = [
          { ybp: 2000000, label: "2M ya" },
          { ybp: 100000,  label: "100k ya" },
          { ybp: 10000,   label: "10k ya" },
          { ybp: 1000,    label: "1k ya" },
          { ybp: 100,     label: "100 ya" },
          { ybp: 81,      label: "1945" },
          { ybp: 65,      label: "1961" },
          { ybp: 1,       label: "Present" }
        ];

        const xAxisGroup = createSvgEl("g", { class: "x-axis" });
        let row1Right = -Infinity;
        let row2Right = -Infinity;
        const charW = isMobile ? 5.8 : 6.6;
        const gap = isMobile ? 5 : 9;

        rawTicks.forEach(tk => {
          const tx = xScale(tk.ybp);
          const halfW = (tk.label.length * charW) / 2;

          xAxisGroup.appendChild(createSvgEl("line", {
            x1: tx, y1: plotBottom, x2: tx, y2: plotBottom + 5,
            stroke: "#94a3b8", "stroke-width": "1"
          }));

          let lx = Math.max(plotLeft - 10 + halfW, Math.min(plotRight + 10 - halfW, tx));
          let ly = plotBottom + 19;
          let staggered = false;

          if (lx - halfW >= row1Right + gap) {
            row1Right = lx + halfW;
          } else {
            ly = plotBottom + 34;
            staggered = true;
            if (lx - halfW < row2Right + gap) {
              lx = Math.min(plotRight + 10 - halfW, row2Right + gap + halfW);
            }
            row2Right = lx + halfW;
          }

          if (staggered) {
            xAxisGroup.appendChild(createSvgEl("polyline", {
              points: `${tx.toFixed(1)},${(plotBottom + 5).toFixed(1)} ${tx.toFixed(1)},${(plotBottom + 12).toFixed(1)} ${lx.toFixed(1)},${(ly - 11).toFixed(1)}`,
              fill: "none", stroke: "#cbd5e1", "stroke-width": "1"
            }));
          }

          const isHighlight = tk.label === "1945" || tk.label === "1961";
          const txt = createSvgEl("text", {
            x: lx, y: ly,
            "text-anchor": "middle",
            fill: isHighlight ? "#dc2626" : "#334155",
            "font-size": isMobile ? "9.5" : "10.8",
            "font-weight": isHighlight ? "600" : "400",
            class: "font-mono-num"
          });
          txt.textContent = tk.label;
          xAxisGroup.appendChild(txt);
        });

        const xTitle = createSvgEl("text", {
          x: plotLeft + plotW / 2,
          y: layout.height - 9,
          "text-anchor": "middle",
          fill: "#64748b",
          "font-size": isMobile ? "10" : "11.5",
          "font-weight": "500"
        });
        xTitle.textContent = `Years Before Present (Reversed Log Scale · Compression p = ${state.p.toFixed(2)})`;
        xAxisGroup.appendChild(xTitle);
        svg.appendChild(xAxisGroup);

        // Active Vertical Hover Guide Line
        const guideLine = createSvgEl("line", {
          id: "hover-guide",
          x1: 0, y1: plotTop, x2: 0, y2: plotBottom,
          stroke: "#94a3b8", "stroke-width": "1.2", "stroke-dasharray": "4,4",
          opacity: "0"
        });
        svg.appendChild(guideLine);

        // Clipped Curves & Markers Layer
        const seriesLayer = createSvgEl("g", { "clip-path": "url(#plot-clip)" });

        active.forEach(trend => {
          const yFn = yMapByTrend.get(trend.id);
          const pts = trend.points.map((pt, idx) => ({
            x: xScale(pt.yearsBeforePresent),
            y: yFn(pt.value),
            trend,
            pt,
            trendId: trend.id,
            pointIndex: idx
          }));

          // Draw polyline path
          const d = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(" ");
          const g = createSvgEl("g", { "data-trend-id": trend.id });
          g.appendChild(createSvgEl("path", {
            d,
            fill: "none",
            stroke: trend.color,
            "stroke-width": "2.4",
            "stroke-linejoin": "round",
            "stroke-linecap": "round"
          }));

          // Draw exact centered markers
          pts.forEach(p => {
            const markerEl = createSvgMarker(trend.marker, p.x, p.y, 4.8, trend.color, 2.2);
            markerEl.setAttribute("data-marker-key", `${trend.id}::${p.pointIndex}`);
            g.appendChild(markerEl);
            renderedPoints.push({ ...p, el: markerEl });
          });

          seriesLayer.appendChild(g);
        });
        svg.appendChild(seriesLayer);

        // Sort renderedPoints chronologically (left to right) for keyboard arrow navigation
        renderedPoints.sort((a, b) => a.x - b.x || a.y - b.y);

        // Transparent Interaction Overlay for 2D Proximity Hover & Touch
        const overlay = createSvgEl("rect", {
          x: plotLeft - 12,
          y: plotTop - 10,
          width: plotW + 24,
          height: plotH + 20,
          fill: "transparent",
          class: "cursor-crosshair"
        });

        function findNearestPoint(clientX, clientY) {
          if (renderedPoints.length === 0) return null;
          const rect = svg.getBoundingClientRect();
          const mx = ((clientX - rect.left) / rect.width) * layout.width;
          const my = ((clientY - rect.top) / rect.height) * layout.height;

          let best = renderedPoints[0];
          let bestDist = Infinity;
          for (const rp of renderedPoints) {
            const dx = mx - rp.x;
            const dy = my - rp.y;
            const dist = Math.hypot(dx * 1.15, dy * 0.9);
            if (dist < bestDist) {
              bestDist = dist;
              best = rp;
            }
          }
          return best;
        }

        overlay.addEventListener("mousemove", (e) => {
          const hit = findNearestPoint(e.clientX, e.clientY);
          if (hit) highlightPoint(hit);
        });
        overlay.addEventListener("click", (e) => {
          const hit = findNearestPoint(e.clientX, e.clientY);
          if (hit) highlightPoint(hit);
        });
        overlay.addEventListener("touchstart", (e) => {
          if (e.touches && e.touches.length) {
            e.preventDefault();
            const hit = findNearestPoint(e.touches[0].clientX, e.touches[0].clientY);
            if (hit) highlightPoint(hit);
          }
        }, { passive: false });
        overlay.addEventListener("touchmove", (e) => {
          if (e.touches && e.touches.length) {
            e.preventDefault();
            const hit = findNearestPoint(e.touches[0].clientX, e.touches[0].clientY);
            if (hit) highlightPoint(hit);
          }
        }, { passive: false });

        svg.appendChild(overlay);
      }

      /* =========================================================================
       * 7. TOOLTIP & KEYBOARD NAVIGATION
       * ========================================================================= */
      let activeMarkerEl = null;

      function highlightPoint(rp) {
        state.activeHover = { trendId: rp.trendId, pointIndex: rp.pointIndex };

        if (activeMarkerEl && activeMarkerEl !== rp.el) {
          activeMarkerEl.removeAttribute("filter");
          activeMarkerEl.setAttribute("stroke-width", "2.2");
        }
        activeMarkerEl = rp.el;
        if (activeMarkerEl) {
          activeMarkerEl.setAttribute("filter", "url(#pt-glow)");
          activeMarkerEl.setAttribute("stroke-width", "3.4");
        }

        const guide = document.getElementById("hover-guide");
        if (guide) {
          guide.setAttribute("x1", rp.x.toFixed(2));
          guide.setAttribute("x2", rp.x.toFixed(2));
          guide.setAttribute("opacity", "1");
        }

        const { trend, pt } = rp;
        const baseVal = Math.max(1e-12, trend.points[0].value);
        const logVal = Math.log10(Math.max(1e-12, pt.value));
        const oomGain = Math.log10(Math.max(1e-12, pt.value) / baseVal);

        ttSwatch.style.backgroundColor = trend.color;
        ttTrendName.textContent = trend.name;
        ttEra.textContent = pt.era || pt.timeLabel;
        ttTime.textContent = pt.timeLabel;
        ttMilestone.textContent = pt.milestone;
        ttValueHuman.textContent = formatValueHuman(pt.value, trend.shortUnit);
        ttValueSci.textContent = formatValueSci(pt.value, trend.unit);
        ttLog10.textContent = `log₁₀ = ${logVal.toFixed(2)}`;
        ttOomGain.textContent = Math.abs(oomGain) < 0.05
          ? "0.0 OoM (Baseline)"
          : `${oomGain >= 0 ? "+" : ""}${oomGain.toFixed(1)} OoM`;

        if (pt.note) {
          ttNoteWrap.classList.remove("hidden");
          ttNote.textContent = pt.note;
        } else {
          ttNoteWrap.classList.add("hidden");
        }

        tooltip.classList.remove("opacity-0");
        tooltip.classList.add("opacity-100");

        const wrapRect = chartWrapper.getBoundingClientRect();
        const svgRect = svg.getBoundingClientRect();
        const scaleX = svgRect.width / layout.width;
        const scaleY = svgRect.height / layout.height;

        const pxX = rp.x * scaleX;
        const pxY = Math.max(layout.padTop, Math.min(layout.height - layout.padBottom, rp.y)) * scaleY;

        const ttW = tooltip.offsetWidth || 300;
        const ttH = tooltip.offsetHeight || 195;

        let left = pxX + 18;
        if (left + ttW > wrapRect.width - 8) {
          left = pxX - ttW - 18;
        }
        left = Math.max(8, Math.min(left, wrapRect.width - ttW - 8));

        let top = pxY - ttH / 2;
        top = Math.max(8, Math.min(top, wrapRect.height - ttH - 8));

        tooltip.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
      }

      function clearTooltip() {
        state.activeHover = null;
        if (activeMarkerEl) {
          activeMarkerEl.removeAttribute("filter");
          activeMarkerEl.setAttribute("stroke-width", "2.2");
          activeMarkerEl = null;
        }
        const guide = document.getElementById("hover-guide");
        if (guide) guide.setAttribute("opacity", "0");
        tooltip.classList.remove("opacity-100");
        tooltip.classList.add("opacity-0");
      }

      chartWrapper.addEventListener("mouseleave", clearTooltip);

      chartWrapper.addEventListener("keydown", (e) => {
        if (renderedPoints.length === 0) return;
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          let curIdx = -1;
          if (state.activeHover) {
            curIdx = renderedPoints.findIndex(
              p => p.trendId === state.activeHover.trendId && p.pointIndex === state.activeHover.pointIndex
            );
          }
          const nextIdx = e.key === "ArrowRight"
            ? (curIdx < 0 ? 0 : Math.min(renderedPoints.length - 1, curIdx + 1))
            : (curIdx < 0 ? renderedPoints.length - 1 : Math.max(0, curIdx - 1));
          highlightPoint(renderedPoints[nextIdx]);
        } else if (e.key === "Escape") {
          clearTooltip();
        }
      });

      /* =========================================================================
       * 8. ADDING NEW TRENDS (SHARED BY GEMINI AI & MANUAL MODAL)
       * ========================================================================= */
      function sanitizeAndAddTrend(rawTrend) {
        if (!rawTrend || !rawTrend.name || !Array.isArray(rawTrend.points)) {
          throw new Error("Invalid trend payload.");
        }

        const cleanPoints = rawTrend.points
          .map(p => ({
            yearsBeforePresent: Math.max(1, Math.min(MAX_YBP, Number(p.yearsBeforePresent))),
            timeLabel: String(p.timeLabel || formatYbpFallback(p.yearsBeforePresent)).trim(),
            era: String(p.era || p.timeLabel || "Historical Era").trim(),
            milestone: String(p.milestone || "Milestone").trim(),
            value: Number(p.value),
            note: String(p.note || "").trim()
          }))
          .filter(p => Number.isFinite(p.yearsBeforePresent) && Number.isFinite(p.value) && p.value > 0)
          .sort((a, b) => b.yearsBeforePresent - a.yearsBeforePresent);

        if (cleanPoints.length < 2) {
          throw new Error("At least 2 valid positive milestones are required.");
        }

        const newTrend = {
          id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: String(rawTrend.name).trim(),
          unit: String(rawTrend.unit || rawTrend.shortUnit || "Units").trim(),
          shortUnit: String(rawTrend.shortUnit || rawTrend.unit || "u").trim().slice(0, 10),
          description: String(rawTrend.description || "").trim(),
          color: getNextPaletteColor(),
          marker: getNextMarkerShape(),
          isCustom: true,
          active: true,
          points: cleanPoints
        };

        state.trends.push(newTrend);
        saveCustomTrends();

        const active = getActiveTrends();
        if (active.length === 1) {
          state.leftTrendId = newTrend.id;
        } else if (active.length === 2) {
          state.rightTrendId = newTrend.id;
        }
        ensureValidAxisSelections();
        syncAllUI();

        return newTrend;
      }

      function formatYbpFallback(ybp) {
        const n = Number(ybp);
        if (n <= 1) return "Present";
        if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M ya`;
        if (n >= 1e3) return `${Math.round(n / 1e3)}k ya`;
        return `${Math.round(n)} ya`;
      }

      /* =========================================================================
       * 9. GEMINI AI TREND RESEARCHER CHAT (LIVE API + EXPONENTIAL BACKOFF)
       * ========================================================================= */
      const SYSTEM_INSTRUCTION = `You are LogScale AI, an expert data journalist, historian of technology, and evolutionary quantitative researcher embedded inside the LogScale multi-trend logarithmic comparator web app.

Your two roles:
1. ADDING NEW TRENDS: Whenever the user asks to add, plot, compare, graph, or create a new historical logarithmic trend (e.g., "Add Computing Power", "Plot Energy Consumption", "Compare Tallest Structures"), provide a crisp 1-2 sentence analytical insight about the trend's inflection point, AND include exactly one fenced \`\`\`json ... \`\`\` block matching this schema:
{
  "action": "add_trend",
  "trend": {
    "name": "Computing Power",
    "unit": "FLOPS",
    "shortUnit": "FLOPS",
    "description": "Peak human or machine calculation speed in operations per second",
    "points": [
      { "yearsBeforePresent": 2000000, "timeLabel": "2M ya", "era": "Early Homo", "milestone": "Human Mental Counting", "value": 0.5, "note": "Basic cognitive arithmetic" }
    ]
  }
}

Strict data rules for "add_trend":
- Provide 7 to 11 historically grounded milestones spanning from deep history (up to 2000000 ya if applicable, or the earliest relevant era) to 1 ya ("Present").
- Every "value" MUST be a strictly positive number (> 0) suitable for log10 plotting.
- Sort points oldest to newest (largest yearsBeforePresent down to 1).
- Use realistic scientific/historical estimates with clear inflection points.
- Never wrap extra commentary inside the JSON block; output valid JSON only inside the fence.

2. ANALYTICAL QUESTIONS: If the user asks a question about the curves currently displayed on the chart (provided in context), answer concisely (2-4 sentences) with concrete orders-of-magnitude insights without emitting an add_trend JSON block.`;

      async function fetchGeminiWithBackoff(payload) {
        // NOTE FOR ANTIGRAVITY: Move this call to a backend proxy or inject your Gemini API key securely.
        const apiKey = "";
        const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${apiKey}`;
        const delays = [1000, 2000, 4000];

        for (let attempt = 0; attempt <= delays.length; attempt++) {
          try {
            const res = await fetch(apiUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload)
            });

            if (res.ok) {
              return await res.json();
            }

            if ((res.status === 429 || res.status >= 500) && attempt < delays.length) {
              await new Promise(r => setTimeout(r, delays[attempt]));
              continue;
            }

            const errText = await res.text().catch(() => "");
            throw new Error(`API returned status ${res.status}${errText ? ": " + errText.slice(0, 120) : ""}`);
          } catch (err) {
            if (attempt < delays.length) {
              await new Promise(r => setTimeout(r, delays[attempt]));
              continue;
            }
            throw err;
          }
        }
      }

      function buildActiveChartContext() {
        const active = getActiveTrends();
        if (active.length === 0) return "[Chart Context: No trends currently active.]";
        const lines = active.map(t => {
          const first = t.points[0];
          const last = t.points[t.points.length - 1];
          const oom = Math.log10(last.value / first.value).toFixed(1);
          return `- ${t.name} (${t.unit}): ${first.timeLabel} (${first.value}) -> ${last.timeLabel} (${last.value}), +${oom} OoM across ${t.points.length} points.`;
        });
        return `[Active Chart Context | Mode: ${state.yMode} | Compression p=${state.p.toFixed(2)}:\n${lines.join("\n")}]`;
      }

      function extractJsonAction(text) {
        const regex = /```json\s*([\s\S]*?)```/i;
        const match = text.match(regex);
        if (!match) return { cleanText: text.trim(), parsed: null };

        const cleanText = text.replace(regex, "").trim();
        try {
          const parsed = JSON.parse(match[1].trim());
          return { cleanText, parsed };
        } catch (err) {
          return { cleanText, parsed: null };
        }
      }

      function appendUserBubble(text) {
        const div = document.createElement("div");
        div.className = "flex justify-end";
        div.innerHTML = `<div class="max-w-[88%] bg-slate-900 text-white rounded-2xl rounded-tr-sm px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed shadow-xs">${escapeHtml(text)}</div>`;
        chatMessages.appendChild(div);
        chatMessages.scrollTop = chatMessages.scrollHeight;
      }

      function appendLoadingBubble() {
        const div = document.createElement("div");
        div.id = "ai-loading-bubble";
        div.className = "flex justify-start";
        div.innerHTML = `
          <div class="bg-slate-50 border border-slate-200/80 rounded-2xl rounded-tl-sm px-4 py-3 flex items-center gap-1.5">
            <span class="typing-dot w-1.5 h-1.5 rounded-full bg-blue-600 inline-block"></span>
            <span class="typing-dot w-1.5 h-1.5 rounded-full bg-blue-600 inline-block"></span>
            <span class="typing-dot w-1.5 h-1.5 rounded-full bg-blue-600 inline-block"></span>
            <span class="text-[11px] text-slate-400 ml-1.5">Researching historical milestones...</span>
          </div>
        `;
        chatMessages.appendChild(div);
        chatMessages.scrollTop = chatMessages.scrollHeight;
      }

      function removeLoadingBubble() {
        const el = document.getElementById("ai-loading-bubble");
        if (el) el.remove();
      }

      function appendAiBubble(text, addedTrend = null, isError = false) {
        const wrapperDiv = document.createElement("div");
        wrapperDiv.className = "flex flex-col gap-2 items-start";

        const bubble = document.createElement("div");
        bubble.className = isError
          ? "max-w-[94%] bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed"
          : "max-w-[94%] bg-slate-50 border border-slate-200/70 text-slate-700 rounded-2xl rounded-tl-sm px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed";

        bubble.innerHTML = formatBasicMarkdown(text || (addedTrend ? `Added **${addedTrend.name}** to your chart.` : ""));
        wrapperDiv.appendChild(bubble);

        if (addedTrend) {
          const first = addedTrend.points[0];
          const last = addedTrend.points[addedTrend.points.length - 1];
          const oomSpan = Math.log10(last.value / first.value);
          const activeCount = getActiveTrends().length;

          const card = document.createElement("div");
          card.className = "w-full max-w-[94%] bg-white border border-slate-200 rounded-2xl p-3 shadow-xs";
          card.innerHTML = `
            <div class="flex items-center justify-between gap-2 mb-1.5">
              <div class="flex items-center gap-1.5 min-w-0">
                ${markerSvgIcon(addedTrend.marker, addedTrend.color, 11)}
                <span class="text-xs font-semibold text-slate-900 truncate">${escapeHtml(addedTrend.name)}</span>
              </div>
              <span class="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                Added to Chart
              </span>
            </div>
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 font-mono-num">
              <span>Unit: ${escapeHtml(addedTrend.unit)}</span>
              <span>·</span>
              <span>${addedTrend.points.length} pts</span>
              <span>·</span>
              <span class="font-semibold text-blue-700">${oomSpan >= 0 ? "+" : ""}${oomSpan.toFixed(1)} OoM</span>
            </div>
          `;

          if (activeCount > 2 && state.yMode === "dual") {
            const switchBtn = document.createElement("button");
            switchBtn.type = "button";
            switchBtn.className = "ui-btn mt-2.5 w-full py-1.5 px-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200/80 text-[11px] font-semibold cursor-pointer";
            switchBtn.textContent = "Switch to Relative (+OoM) Mode to Compare All Curves";
            switchBtn.addEventListener("click", () => {
              state.yMode = "relative";
              syncAllUI();
            });
            card.appendChild(switchBtn);
          }

          wrapperDiv.appendChild(card);
        }

        chatMessages.appendChild(wrapperDiv);
        chatMessages.scrollTop = chatMessages.scrollHeight;
      }

      async function handleChatSend(userText) {
        const trimmed = userText.trim();
        if (!trimmed || state.isAiLoading) return;

        state.isAiLoading = true;
        chatSubmit.disabled = true;
        chatInput.value = "";
        chatInput.style.height = "auto";

        appendUserBubble(trimmed);
        appendLoadingBubble();

        const contextPrefix = buildActiveChartContext();
        const userMessageForApi = `${contextPrefix}\n\nUser request: ${trimmed}`;

        state.chatHistory.push({
          role: "user",
          parts: [{ text: userMessageForApi }]
        });

        const trimmedHistory = state.chatHistory.slice(-10);

        try {
          const payload = {
            contents: trimmedHistory,
            systemInstruction: {
              parts: [{ text: SYSTEM_INSTRUCTION }]
            }
          };

          const result = await fetchGeminiWithBackoff(payload);
          const replyText = result?.candidates?.[0]?.content?.parts?.[0]?.text;

          removeLoadingBubble();

          if (!replyText) {
            throw new Error("No response returned by Gemini.");
          }

          state.chatHistory.push({
            role: "model",
            parts: [{ text: replyText }]
          });

          const { cleanText, parsed } = extractJsonAction(replyText);
          let addedTrend = null;

          if (parsed && parsed.action === "add_trend" && parsed.trend) {
            try {
              addedTrend = sanitizeAndAddTrend(parsed.trend);
            } catch (parseErr) {
              appendAiBubble(cleanText || "I generated trend data, but some values were invalid for a logarithmic scale. Try asking again!", null, true);
              return;
            }
          }

          appendAiBubble(cleanText, addedTrend, false);
        } catch (err) {
          removeLoadingBubble();
          state.chatHistory.pop();
          appendAiBubble(`Could not reach Gemini right now (${err.message}). Please try again in a moment, or use "+ Manual Trend" to add custom data directly.`, null, true);
        } finally {
          state.isAiLoading = false;
          chatSubmit.disabled = false;
        }
      }

      /* =========================================================================
       * 10. MANUAL TREND MODAL LOGIC
       * ========================================================================= */
      function createManualPointRow(ybp = "", label = "", milestone = "", val = "") {
        const row = document.createElement("div");
        row.className = "mt-point-row grid grid-cols-12 gap-2 px-3 py-2 items-center";
        row.innerHTML = `
          <input type="number" step="any" min="1" max="2000000" value="${ybp}" placeholder="e.g. 1000" class="mt-ybp col-span-3 rounded-lg border border-slate-200 px-2 py-1 text-xs font-mono-num focus:outline-none focus:ring-1 focus:ring-blue-500" />
          <input type="text" value="${escapeHtml(label)}" placeholder="e.g. 1k ya" class="mt-lbl col-span-3 rounded-lg border border-slate-200 px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500" />
          <input type="text" value="${escapeHtml(milestone)}" placeholder="e.g. Milestone" class="mt-ms col-span-3 rounded-lg border border-slate-200 px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500" />
          <input type="number" step="any" value="${val}" placeholder="e.g. 500" class="mt-val col-span-2 rounded-lg border border-slate-200 px-2 py-1 text-xs font-mono-num focus:outline-none focus:ring-1 focus:ring-blue-500" />
          <button type="button" class="col-span-1 text-slate-400 hover:text-rose-600 text-sm font-bold cursor-pointer" title="Remove row">×</button>
        `;
        row.querySelector("button").addEventListener("click", () => {
          if (mtPointsContainer.children.length > 2) {
            row.remove();
          }
        });
        mtPointsContainer.appendChild(row);
      }

      function openManualModal() {
        mtError.classList.add("hidden");
        mtName.value = "";
        mtUnit.value = "";
        mtDesc.value = "";
        mtPointsContainer.innerHTML = "";
        createManualPointRow("10000", "10k ya", "Early Baseline", "10");
        createManualPointRow("200", "1825", "Industrial Leap", "500");
        createManualPointRow("1", "Present", "Modern Peak", "100000");
        manualModal.classList.remove("hidden");
        mtName.focus();
      }

      function closeManualModal() {
        manualModal.classList.add("hidden");
      }

      manualForm.addEventListener("submit", (e) => {
        e.preventDefault();
        mtError.classList.add("hidden");

        const name = mtName.value.trim();
        const unit = mtUnit.value.trim();
        const description = mtDesc.value.trim();

        if (!name || !unit) {
          mtError.textContent = "Please provide both a Trend Name and a Unit.";
          mtError.classList.remove("hidden");
          return;
        }

        const rows = mtPointsContainer.querySelectorAll(".mt-point-row");
        const pts = [];
        for (const r of rows) {
          const ybp = parseFloat(r.querySelector(".mt-ybp").value);
          const lbl = r.querySelector(".mt-lbl").value.trim();
          const ms = r.querySelector(".mt-ms").value.trim();
          const val = parseFloat(r.querySelector(".mt-val").value);
          if (Number.isFinite(ybp) && ybp >= 1 && Number.isFinite(val) && val > 0) {
            pts.push({
              yearsBeforePresent: ybp,
              timeLabel: lbl || formatYbpFallback(ybp),
              era: lbl || formatYbpFallback(ybp),
              milestone: ms || "Custom Milestone",
              value: val,
              note: "User-entered custom milestone"
            });
          }
        }

        if (pts.length < 2) {
          mtError.textContent = "Please enter at least 2 valid rows with Years Ago ≥ 1 and Value > 0.";
          mtError.classList.remove("hidden");
          return;
        }

        try {
          sanitizeAndAddTrend({ name, unit, shortUnit: unit, description, points: pts });
          closeManualModal();
        } catch (err) {
          mtError.textContent = err.message;
          mtError.classList.remove("hidden");
        }
      });

      /* =========================================================================
       * 11. SECURITY / MARKDOWN UTILITIES
       * ========================================================================= */
      function escapeHtml(str) {
        return String(str)
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&#39;");
      }

      function formatBasicMarkdown(text) {
        return escapeHtml(text)
          .replace(/\*\*(.+?)\*\*/g, "<strong class='font-semibold text-slate-900'>$1</strong>")
          .replace(/`([^`]+)`/g, "<code class='font-mono-num text-[11px] bg-slate-200/70 px-1 py-0.5 rounded'>$1</code>")
          .replace(/\n/g, "<br>");
      }

      /* =========================================================================
       * 12. EVENT LISTENERS & ORCHESTRATION
       * ========================================================================= */
      function syncAllUI() {
        ensureValidAxisSelections();
        renderTrendPillBar();
        renderAxisDropdowns();
        syncModeControls();
        syncHeaderAndLegend();
        renderChart();
      }

      yModeBtns.forEach(btn => {
        btn.addEventListener("click", () => {
          state.yMode = btn.getAttribute("data-ymode");
          syncAllUI();
        });
      });

      selectLeftAxis.addEventListener("change", (e) => {
        const val = e.target.value;
        if (val === state.rightTrendId) {
          state.rightTrendId = state.leftTrendId;
        }
        state.leftTrendId = val;
        syncAllUI();
      });

      selectRightAxis.addEventListener("change", (e) => {
        const val = e.target.value;
        if (val === state.leftTrendId) {
          state.leftTrendId = state.rightTrendId;
        }
        state.rightTrendId = val;
        syncAllUI();
      });

      ratioPresetBtns.forEach(btn => {
        btn.addEventListener("click", () => {
          state.yRatio = parseFloat(btn.getAttribute("data-ratio"));
          syncModeControls();
          syncHeaderAndLegend();
          renderChart();
        });
      });
      ratioSlider.addEventListener("input", (e) => {
        state.yRatio = parseFloat(e.target.value);
        syncModeControls();
        syncHeaderAndLegend();
        renderChart();
      });

      xPresetBtns.forEach(btn => {
        btn.addEventListener("click", () => {
          state.p = parseFloat(btn.getAttribute("data-p"));
          syncModeControls();
          syncHeaderAndLegend();
          renderChart();
        });
      });
      compressionSlider.addEventListener("input", (e) => {
        state.p = parseFloat(e.target.value);
        syncModeControls();
        syncHeaderAndLegend();
        renderChart();
      });

      btnToggleSidebar.addEventListener("click", () => {
        state.sidebarOpen = !state.sidebarOpen;
        aiSidebar.classList.toggle("hidden", !state.sidebarOpen);
        btnToggleSidebar.setAttribute("aria-expanded", String(state.sidebarOpen));
        sidebarToggleText.textContent = state.sidebarOpen ? "Hide AI Panel" : "AI Researcher";
        setTimeout(renderChart, 40);
      });

      btnResetDefaults.addEventListener("click", () => {
        localStorage.removeItem(STORAGE_KEY);
        state.trends = cloneBuiltins();
        state.yMode = "dual";
        state.leftTrendId = "weapon_power";
        state.rightTrendId = "global_population";
        state.yRatio = 1.00;
        state.p = 0.55;
        clearTooltip();
        syncAllUI();
      });

      chatForm.addEventListener("submit", (e) => {
        e.preventDefault();
        handleChatSend(chatInput.value);
      });

      chatInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          handleChatSend(chatInput.value);
        }
      });

      chatInput.addEventListener("input", () => {
        chatInput.style.height = "auto";
        chatInput.style.height = `${Math.min(112, chatInput.scrollHeight)}px`;
      });

      starterChips.forEach(chip => {
        chip.addEventListener("click", () => {
          const prompt = chip.getAttribute("data-prompt");
          if (prompt) handleChatSend(prompt);
        });
      });

      btnClearChat.addEventListener("click", () => {
        state.chatHistory = [];
        chatMessages.innerHTML = `
          <div class="flex flex-col gap-1.5">
            <div class="bg-slate-50 border border-slate-200/70 rounded-2xl rounded-tl-sm px-3.5 py-3 text-xs sm:text-[13px] text-slate-700 leading-relaxed">
              <p class="font-semibold text-slate-900 mb-1">Chat Cleared</p>
              <p>Click a quick-add chip below or ask me to research any new historical logarithmic trend.</p>
            </div>
          </div>
        `;
      });

      btnOpenManual.addEventListener("click", openManualModal);
      btnCloseModal.addEventListener("click", closeManualModal);
      btnCancelModal.addEventListener("click", closeManualModal);
      btnAddPointRow.addEventListener("click", () => createManualPointRow());
      manualModal.addEventListener("click", (e) => {
        if (e.target === manualModal) closeManualModal();
      });

      let resizeTimer;
      window.addEventListener("resize", () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(renderChart, 80);
      });

      // Initial Boot
      syncAllUI();
    })();
  </script>
</body>
</html>
````