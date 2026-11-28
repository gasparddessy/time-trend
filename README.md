# LogScale — Evolutionary & Technological Trend Comparator

An interactive React + TypeScript + Vite web application for comparing multi-order-of-magnitude historical trends across 2 million years of non-linear time, powered by a server-side Gemini AI Trend Researcher with Google Search grounding.

## Features

- **Non-Linear Reversed Log X-Axis:** Power-transformed timeline with adjustable compression exponent `p` (`0.25–1.00`), custom time-window zoom (`2M ya`, `10k ya`, `1800+`, `1900+`), auto-staggered labels, and a highlighted **Last 100 Years** band.
- **3 Logarithmic Y-Axis Modes:**
  - **Dual Axis (Absolute):** Baseline-aligned dual log axes with a `1:1 Locked True OoM` to `3.50×` stretch ratio.
  - **Relative (`+OoM`):** Anchors unlimited trends at `0` on a single shared logarithmic axis.
  - **Normalized (`0–100%`):** Compares curve shapes and inflection timing side by side.
- **Gemini AI Trend Researcher:** Server-side proxy using `@google/genai` with **Google Search grounding** (clickable web citations in chat, tooltips, and editor drawer) and native **Function Calling** (`add_trend`) + sliding-window rate limiting.
- **Inspect, Edit, Export & Import:**
  - Inline milestone editor drawer for any built-in or custom trend (persisted to `localStorage`).
  - Export charts as **PNG (2× Retina)** or **SVG**, and export/import datasets as **JSON** or **CSV**.

## Local Development

```bash
npm install
cp .env.example .env
# Edit .env and set GEMINI_API_KEY=your_key_here
npm run dev
```

Open **http://127.0.0.1:5173/**. The Vite dev server automatically serves both the React app and the `/api/research-trend` + `/api/health` backend routes.

## Scripts

- `npm run dev` — Start Vite dev server + local `/api/*` Gemini proxy
- `npm run typecheck` — Run strict TypeScript check (`tsc --noEmit`)
- `npm test` — Run Vitest unit test suite
- `npm run build` — Typecheck and build production bundle into `dist/`
- `npm run preview` — Preview production build with `/api/*` middleware

## Production Deployment

The `/api/research-trend` and `/api/health` serverless handlers in `api/` share the same `server/geminiResearcher.ts` and `server/rateLimiter.ts` modules and deploy directly on Vercel (or any Node HTTP serverless platform). Configure `GEMINI_API_KEY` (and optional `GEMINI_MODEL`) as server-side environment variables.
