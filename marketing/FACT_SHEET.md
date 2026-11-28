# Humanity Curve — Verified Fact Sheet & Sources

> **Rule for the Grok Bot:** Only quote numbers, years, and multipliers that appear in this file (synced directly with `src/data/builtInTrends.ts` and `src/data/stories.ts`). Never invent or extrapolate figures.

---

## 1. Published First-Set Stories (Safe to Post)

| # | Slug / URL | Story Name | Series Included | Verified Default Hook | Verified Numbers |
| --- | --- | --- | --- | --- | --- |
| 1 | `speed` (`https://www.hucurve.com/s/speed`) | **Max Human Speed** | Max Human Travel Speed (`km/h`) | *For almost all of history we moved at walking pace. Today, 8,000× faster.* | `5 km/h` (2M ya walking) → `15 km/h` (40k ya sprint/raft) → `45 km/h` (5.5k ya domesticated horse, held record ~5,300 yrs) → `48 km/h` (1825 steam locomotive) → `200 km/h` (1926 aircraft) → `28,000 km/h` (1961 Vostok 1) → `39,897 km/h` (1969 Apollo 10 return speed; **×8,000** vs walking). |
| 2 | `livestock_people` (`https://www.hucurve.com/s/livestock_people`) | **Farm animals vs people** | Global Livestock Population (`animals`) + Global Population (`people`) | *There are now 4 farm animals for every human on Earth.* | **Livestock:** `10k` (11k ya) → `5M` (7k ya) → `150M` (3k ya) → `1.5B` (1800) → `3B` (1900) → `7.3B` (1961) → `15.5B` (1990) → **`36B` today** (28B+ chickens; **×3.6M** since 11k ya). **Humans:** `15M` (7k ya) → `600M` (300 ya) → `2B` (100 ya) → `3.07B` (1961) → **`8.2B` today** (**×82k** since 2M ya). Ratio today: **>4:1** (~4.4 farm animals per human). |
| 3 | `weapons` (`https://www.hucurve.com/s/weapons`) | **Weapons vs. People** | Weapon Power (`Joules`) + Global Population (`people`) | *Weapons got 25× stronger in 2 million years. Then 3,000× in one summer.* | **Weapon Power:** `100 J` (2M ya hand-axe/club) → `150 J` (300k ya spear) → `250 J` (3k ya composite bow) → `2,500 J` (300 ya black powder musket; **×25** over ~2M yrs) → `3,500 J` (100 ya rifled firearm) → `2.76×10¹⁰ J` (Mar 1945 Grand Slam conventional bomb) → `8.8×10¹³ J` (Aug 1945 Fat Man atomic bomb; **~3,188×** jump in 5 months) → `2.1×10¹⁷ J` (1961 Tsar Bomba, 50 Mt; **×2.1×10¹⁵** vs hand-axe). |
| 5 | `reach` (`https://www.hucurve.com/s/reach`) | **Human Reach** | Farthest Human-Made Object (`km from Earth`) | *From a 2-metre throw to 25 billion km away.* | `0.002 km` / `2 m` (2M ya tree/cliff) → `0.146 km` / `146 m` (4.5k ya Great Pyramid of Giza, held record ~3,800 yrs) → `2 km` (1783 Montgolfier balloon) → `176 km` (1944 V-2 crosses Kármán line) → `384,000 km` (1959 Luna 1 past Moon) → `1B km` (1974 Pioneer 10 past Jupiter) → `4.5B km` (1989 Voyager 2 past Neptune) → **`25B km` (~166 AU, Voyager 1 today; ×10¹³)**. |
| 6 | `energy` (`https://www.hucurve.com/s/energy`) | **Light** | Light per Hour of Labor (`lm·h`) + Global Primary Power (`W`) | *Your hour of work buys 80 million× more light.* | **Light/hour of work (Nordhaus):** `1 lm·h` (40k ya wood campfire) → `15 lm·h` (4k ya oil lamp) → `186 lm·h` (1800 tallow candle) → `4,200 lm·h` (1880 kerosene) → `18,000 lm·h` (1900 incandescent) → `600k lm·h` (1950 fluorescent) → `8.4M lm·h` (1992 CFL) → **`80M lm·h` today (white LED; ×80M)**. **Global Primary Power:** `10 MW` (2M ya metabolic) → `100 MW` (300k ya fire) → `1 GW` (10k ya farming) → `600 GW` (1800 coal/steam) → `1.4 TW` (1900) → `2.8 TW` (1950) → `14 TW` (2000) → **`20 TW` today (~0.73 Kardashev; ×2M)**. |
| 7 | `great_acceleration` (`https://www.hucurve.com/s/great_acceleration`) | **The Great Acceleration** | Global Economic Output GDP (`2011 USD PPP`) + Global Livestock + Global Primary Power | *Almost everything here happened in the last 0.01% of history.* | **GDP:** `$1B` (10k ya) → `$150B` (1 CE) → `$350B` (1500) → `$1.1T` (1820) → `$3.4T` (1900) → `$9.3T` (1950) → `$60T` (2000) → **`$160T` today (~145× since 1820; ×160k since 10k ya)**. **Livestock:** `×3.6M`. **Primary Power:** `×2M`. |

### Additional Verified Built-In Datasets (Available for Comparisons, Polls & Custom Combos)
- **Global Stored Information (`stored_information` / `/s/information`):** `100 B` (40k ya cave art) → `100 kB` (5k ya Sumerian cuneiform) → `100 MB` (2.2k ya Library of Alexandria era) → `10 GB` (1455 Gutenberg printing press) → `10 TB` (1900 global libraries) → `2.6 EB` (1986 Hilbert & López benchmark, 99% analog) → `50 EB` (2000 digital passes analog) → `2 ZB` (2010) → **`180 ZB` (`1.8×10²³ B`) today (+21.3 orders of magnitude)**.
- **Weapon Lethal Range (`weapon_range`):** `2 m` (2M ya club) → `10 m` (300k ya spear) → `40 m` (40k ya bow) → `125 m` (3k ya composite bow) → `1,000 m` (100 ya rifled firearm) → `300 km` (1945 V-2 rocket) → `12,000 km` (1961 ICBM) → **`16,000 km` today (planetary range; ×8M)**.

---

## 2. DO NOT PUBLISH List

- **`#4 Compute per Dollar` (`compute`):** Explicitly hidden (`hidden: true`) until Gaspard finishes verifying the underlying FLOPS-per-dollar historical dataset. **Do not post, quote, or link `/s/compute` until updated here.**

---

## 3. Primary Academic & Data Sources (For Replies)

- **Population:** HYDE 3.2 (Klein Goldewijk et al.), UN World Population Prospects, *Our World in Data*.
- **Artificial Light per Hour of Labor:** William D. Nordhaus (*"Do Real-Output and Real-Wage Measures Capture Reality? The History of Lighting Suggests Not"*, NBER 1996) + modern white LED efficacy & wage updates.
- **Global GDP:** Maddison Project Database (Bolt & van Zanden) + World Bank / IMF PPP estimates.
- **Global Primary Energy / Power:** Vaclav Smil (*Energy and Civilization*), *Our World in Data* / Energy Institute Statistical Review.
- **Global Livestock:** FAOSTAT (Food and Agriculture Organization) + historical agrarian herd estimates.
- **Stored Information:** Martin Hilbert & Priscila López (*Science*, 2011) + IDC Global DataSphere estimates.
- **Weapon Power & Reach:** Historical ordnance records, Nuclear Weapon Archive (Grand Slam, Fat Man, Tsar Bomba yields), NASA / JPL (Apollo 10 return speed `39,897 km/h`, Voyager 1 distance).

---

## 4. Interactive Features & Direct Deep Links

- **Main App (auto-rotates first-set opening stories):** `https://www.hucurve.com`
- **Story Gallery (`Featured`, `Trending`, `Top`, `New`):** `https://www.hucurve.com/stories`
- **Scroll 10,000 Years on a Linear Chart (feel the flat line & wall):** `https://www.hucurve.com/scroll?s=weapons` (works with any story slug: `speed`, `livestock_people`, `reach`, `energy`, `great_acceleration`)
- **Classroom Printable Mode (zero chrome + 1-page landscape print):** `https://www.hucurve.com/?s=weapons&mode=classroom`
- **Interactive Play Bar Features (live on any chart):**
  - **`Why log?`** — 4-second normal-chart to fair-log-scale morph animation (or press-and-hold chart on phones).
  - **`Your Lifetime`** — enter your birth year to shade your own life band on the curve and export a personal card.
  - **`Guess the Curve`** — hides the last 300 years, lets you draw your guess, and scores your miss in orders of magnitude.
  - **`Remix` / `+ Add a curve` / `🎲 Surprise me`** — pair any datasets or ask AI (Gemini with Search grounding) to research any new historical metric.
