# Humanity Curve

**Real data. Your take.**

Humanity Curve is where people share a view on humanity, grounded in a real, inspiring chart. Every card pairs a fact (verified data with its sources) with a take (a person's opinion, in their own words, signed). AI helps you find the right chart, sharpen your take and check every number.

Live at https://www.hucurve.com

## Why

Most charts flatten history: on a normal scale, 2 million years of human progress collapse into a flat line and a wall. Most opinions about humanity ignore the data. Humanity Curve fixes both: 2 million years on one fair log scale, where every era gets room, and a place to say what it means.

## Principles

- **Fact and opinion stay separate.** Facts come from datasets with sources; takes are their authors' own.
- **Every number is traceable.** No number appears on a card unless it comes from the data.
- **Fair scales.** Every tenfold change has the same height, for every curve.
- **AI is a coach, not a ghostwriter.** It suggests and checks; people write and sign.
- **The community improves the cards.** Anyone can suggest a better hook, pairing or data correction (with a source).

## Built by

A personal project by Gaspard Dessy, CEO of [Portcities](https://portcities.net/). Follow [@GaspardBelgium](https://x.com/GaspardBelgium) or [LinkedIn](https://www.linkedin.com/in/gasparddessy/) for new curves.

## What's in the app today

- **Stories carousel:** curated 2-million-year stories with a fair 1:1 log scale and a `"Why log?"` normal-to-log reveal.
- **Share sheet and cards:** mobile preview-first share sheet and 4:5, 9:16, 16:9, and 1:1 editorial story cards.
- **Share Studio:** customize hooks, themes (light/dark), poll drafts, and 9:16 Reveal / Powers-of-Time videos.
- **AI card builder:** research and plot 1–2 paired historical curves with Google Search grounding, auto-fit, and saved drafts.
- **Your lifetime:** shade your own birth-year slice on any curve and export a personal card.
- **Guess the curve:** draw your prediction for modern history and score the miss in orders of magnitude.
- **Scroll through history:** walk 10,000 linear years (`/scroll`) to feel the flat line before the modern wall.
- **Gallery, embed & classroom mode:** browse `/stories`, copy responsive `<iframe>` embeds, or open `?mode=classroom` for a 1-page printable card.

See the [Phases 10–11 Roadmap](docs/ROADMAP.md) and the [Marketing & Grok Bot Hub](marketing/README.md).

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
