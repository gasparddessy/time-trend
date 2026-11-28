# Humanity Curve — 2 million years of human progress, on one log scale

An interactive React + TypeScript + Vite web application for comparing multi-order-of-magnitude historical trends across 2 million years of non-linear time, powered by a server-side Gemini AI Concept Researcher (with Google Search grounding) and a shared Supabase Postgres library.

## Features

- **Hybrid Multi-Rail Left Y-Axis (3+ Datasets):**
  - **Multi-Scale (Absolute):** Pin **1–3 selectable color-coded absolute Y-axis rails** stacked cleanly on the left, all baseline-aligned at **1:1 Locked True Orders of Magnitude** (optional secondary stretch slider) plus **anti-collision right-edge endpoint value badges** for every active curve.
  - **Relative (`+OoM`):** Anchors unlimited trends at `0` on a single shared logarithmic axis.
  - **Normalized (`0–100%`):** Compares curve shapes and inflection timing side by side.
- **Non-Linear Reversed Log X-Axis:** Power-transformed timeline with adjustable compression exponent `p` (`0.25–1.00`), time-window zoom (`2M ya`, `10k ya`, `1800+`, `1900+`), auto-staggered labels, and a highlighted **Last 100 Years** band.
- **AI-Only Concept Research + Shared Supabase Library:**
  - Name any concept in the **AI Concept Researcher** sidebar (or click **Add Concept (AI)**). Gemini researches milestones with **Google Search grounding**, saves the new dataset to Supabase via server-side API routes, and plots it live.
  - All 4 built-in datasets auto-seed into Supabase on first load.
- **Chart & Data Export:** Download high-res **PNG (2× Retina)** or **SVG**, or export active datasets as **CSV** / **JSON**.

## Local Development

```bash
npm install
cp .env.example .env
# Edit .env with GEMINI_API_KEY, SUPABASE_PROJECT_URL, and SUPABASE_PROJECT_API_KEY
```

Create the `public.trends` table once by running `supabase/schema.sql` in your **Supabase Dashboard → SQL Editor** (or via `npm run db:migrate` if `DATABASE_URL` is configured), then start the dev server:

```bash
npm run dev
```

Open **http://127.0.0.1:5173/**. The Vite dev server automatically serves both the React app and `/api/trends`, `/api/research-trend`, and `/api/health`.

## Scripts

- `npm run dev` — Start Vite dev server + local `/api/*` Gemini & Supabase routes
- `npm run typecheck` — Run strict TypeScript check (`tsc --noEmit`)
- `npm test` — Run Vitest unit test suite
- `npm run build` — Typecheck and build production bundle into `dist/`
- `npm run db:migrate` — Apply `supabase/schema.sql` using `DATABASE_URL`

## Production Deployment

The serverless handlers in `api/` (`api/trends.ts`, `api/research-trend.ts`, `api/health.ts`) share `server/geminiResearcher.ts`, `server/supabaseTrends.ts`, and `server/rateLimiter.ts`, and deploy directly on Vercel or any Node HTTP serverless platform. Configure `GEMINI_API_KEY`, `SUPABASE_PROJECT_URL`, and `SUPABASE_PROJECT_API_KEY` as server-side environment variables.
