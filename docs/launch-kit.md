# Humanity Curve (`hucurve.com`) — Launch Kit

**Live site:** https://www.hucurve.com  
**Story Gallery:** https://www.hucurve.com/stories  
**Author:** Gaspard Dessy ([@GaspardBelgium](https://x.com/GaspardBelgium?utm_source=hucurve) · [LinkedIn](https://www.linkedin.com/in/gasparddessy/?utm_source=hucurve) · [Portcities](https://portcities.net/?utm_source=hucurve))

---

## 1. Ready-to-Share Per-Story Links & OG Previews

Each URL serves its own tailored `1200×630` OpenGraph / X Summary Large Image card and opens directly into the live interactive chart:

| Story | Share URL | Hook |
|---|---|---|
| **Weapons vs. People** | `https://www.hucurve.com/s/weapons` | *Weapons got 25× stronger in 2 million years. Then 3,000× in one summer.* |
| **Information Explosion** | `https://www.hucurve.com/s/information` | *Population grew. Knowledge exploded.* |
| **The Great Acceleration** | `https://www.hucurve.com/s/great_acceleration` | *Almost everything on this chart happened in the last 0.01% of human history.* |
| **Energy & Light** | `https://www.hucurve.com/s/energy` | *From campfires to LEDs, your hour of work buys 80 million× more light.* |

> **Tip:** Open any story on [hucurve.com](https://www.hucurve.com) → click **Share Card** → export native **4:5 Feed PNG (`1080×1350`)**, **9:16 Reveal Video (`1080×1920`, 6.5s)**, or responsive **`<iframe>` embed code**.

---

## 2. Show HN (Hacker News)

**Title:**  
`Show HN: Humanity Curve – 2M years of human progress on one fair log-log scale`

**URL:**  
`https://www.hucurve.com`

**First Comment:**
> Hi HN — I built Humanity Curve (`hucurve.com`) to solve a chart problem that kept bothering me: on a normal linear timeline of human history, 99.9% of history (stone tools, agriculture, bronze, printing, steam) collapses into a flat line on the bottom-left while the last 80 years shoot vertically up the right edge.
>
> Humanity Curve uses a reverse-log time axis (`2M ya → Present`, with an adjustable compression exponent `p`) paired with strictly **1:1 fair logarithmic Y-axes** — meaning 1 order of magnitude (10×) takes the exact same vertical pixel height across every curve, so slopes stay visually honest even when comparing Joules against people or bytes.
>
> A few technical details you might enjoy:
> - **Before/After toggle (`Normal` vs. `Log Curve`):** watch how linear coordinates crush history flat, then smoothly morph into the log-log projection.
> - **Deterministic Auto-Fit + Share Studio:** pick any combination of the 10 curated datasets (or generate a new historical series with Gemini + Google Search grounding), auto-fit the window/compression/vertical decade alignment without breaking 1:1 spacing, and export native 4:5 PNGs, responsive embeds, or a 6.5s 9:16 reveal video rendered client-side via Canvas 2D + `MediaRecorder`.
> - **Stack:** React 19, TypeScript, Vite, Tailwind, pure SVG + Canvas 2D, Supabase Postgres, Vercel Serverless.
>
> Curious what unexpected pairings you find — and feedback on the math or datasets is very welcome!

---

## 3. `r/dataisbeautiful` Post (`[OC]`)

**Title:**  
`[OC] Weapons got 25× stronger in 2 million years — then 3,000× in one summer (2M years of human progress on a fair 1:1 log-log scale)`

**Image:** Export the **4:5 Feed PNG (`1080×1350`)** of **Weapons vs. People** from Share Studio.

**Required Sources & Tools Comment:**
> **Interactive explorer:** https://www.hucurve.com/s/weapons  
>
> **Data sources:**
> - **Weapon Power (Joules):** Historical kinetic energy of stone handaxes / bows / medieval siege engines & gunpowder artillery, WWII Grand Slam bomb (~2.76×10¹⁰ J), Trinity / Little Boy / Fat Man (1945, ~6.3–8.8×10¹³ J), Ivy Mike (1952), and Tsar Bomba (1961, ~2.1×10¹⁷ J) compiled from *Nuclear Weapon Archive*, *Our World in Data*, and historical ordnance records.
> - **Global Human Population:** HYDE 3.2 / *Our World in Data* long-run population estimates (~100k early *Homo* → ~5M at Agriculture → ~1B in 1804 → ~8.2B today).
>
> **Why both axes are logarithmic:**  
> On a normal linear chart, every era from the Paleolithic through WWII sits indistinguishable from zero. Here, the X-axis measures years before present on a compressed log scale (`2M ya → Present`), and both left Y-axes share an exact **1:1 vertical pixel height per 10× order of magnitude** so slopes remain strictly comparable.
>
> **Tools:** Custom TypeScript + SVG / Canvas 2D renderer built for [hucurve.com](https://www.hucurve.com) (you can toggle **Normal** vs. **Log Curve** or compare 10+ historical datasets live).

---

## 4. X (Twitter) 5-Post Launch Thread

**Post 1 (attach 4:5 PNG of *Weapons vs. People* or 6.5s 9:16 Reveal Video):**
> Weapons got 25× stronger in 2 million years. Then 3,000× in one summer.
>
> On a normal chart, 99.9% of human history is a flat line.
>
> I built Humanity Curve so every era — from stone tools to 1945 — gets room on one fair log scale. 🧵
>
> https://www.hucurve.com/s/weapons?utm_source=x&utm_medium=social

**Post 2 (attach 4:5 PNG of *Information Explosion*):**
> Compare people vs. stored knowledge over the last 10,000 years:
>
> Population grew. Knowledge exploded — up 21 orders of magnitude from clay tablets to global data centers.
>
> https://www.hucurve.com/s/information?utm_source=x&utm_medium=social

**Post 3 (attach 4:5 PNG of *Energy & Light*):**
> One of my favorite curves in all of economic history:
>
> From Paleolithic campfires (40,000 ya) to modern LEDs, one hour of human work buys 80 million× more artificial light.
>
> https://www.hucurve.com/s/energy?utm_source=x&utm_medium=social

**Post 4 (attach 4:5 PNG of *The Great Acceleration*):**
> Almost everything on a modern chart happened in the last 0.01% of human history.
>
> Since 1800, world GDP grew 145× while global livestock reached 36 billion.
>
> https://www.hucurve.com/s/great_acceleration?utm_source=x&utm_medium=social

**Post 5 (CTA):**
> Every chart on hucurve.com uses a strict 1:1 fair log scale (10× = identical height across curves) — plus you can compare any pair, research new datasets with AI, or export a 4:5 card / 9:16 reveal video in 1 click.
>
> Browse all stories: https://www.hucurve.com/stories

---

## 5. LinkedIn Post

*(Attach the 4:5 Feed PNG of **Weapons vs. People** or **Energy & Light**; put the URL in the first comment for maximum reach.)*

> Weapons got 25× stronger in 2 million years. Then 3,000× in one summer.
>
> When we plot long-term human progress on a standard linear chart, almost the entire story of civilization — fire, agriculture, writing, printing, even the early Industrial Revolution — gets crushed flat against the bottom axis.
>
> So I built **Humanity Curve** (`hucurve.com`), an interactive visual explorer that puts 2 million years of human, economic, and technological progress on one fair logarithmic scale:
>
> • Toggle **Normal vs. Log Curve** to watch flat history unfold across every era  
> • Compare curated datasets (weapons, population, stored knowledge, GDP, energy, artificial light) on a strict 1:1 order-of-magnitude scale  
> • Ask AI to research and plot new historical trends on demand  
> • Export feed-ready 4:5 cards, 9:16 reveal videos, or responsive embeds for newsletters & slides
>
> A personal project by Gaspard Dessy, CEO of Portcities.
>
> Link to explore the interactive curves in the first comment 👇
>
> #DataVisualization #History #Technology #MacroTrends

**First Comment:**
> Explore it live (and compare your own pairings): https://www.hucurve.com/s/weapons?utm_source=linkedin&utm_medium=social

---

## 6. Instagram Reels / TikTok / YouTube Shorts (9:16 Reveal Video)

**Asset:** Export **▶ 9:16 Reveal Video** (`1080×1920`, 6.5s) directly from Share Studio for *Weapons vs. People* or *Energy & Light*.

**Caption:**
> On a normal chart, 99.9% of human history is flat. Watch what happens when every era gets room.
>
> Weapons got 25× stronger in 2 million years — then 3,000× in one summer (1945).
>
> Explore the interactive chart at hucurve.com (link in bio).
>
> #HumanityCurve #DataVisualization #History #BigHistory #Exponential #Science
