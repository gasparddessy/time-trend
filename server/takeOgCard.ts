import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import type { CommunityTake } from "./takesEngine.js";

export interface PresetOgSpec {
  slug: string;
  shortLabel: string;
  hook: string;
  headline: string;
  image: string;
  trendIds: string[];
  timeWindow: string;
  yMode: string;
  maxYbp: number;
  startLabel: string;
  keyYearLabel: string;
  keyYearYbp: number;
  /** Primary accent curve points as [yearsBeforePresent, value] */
  primaryPoints: ReadonlyArray<readonly [number, number]>;
  /** Optional secondary grey comparison curve points as [yearsBeforePresent, value] */
  secondaryPoints?: ReadonlyArray<readonly [number, number]>;
}

const PUBLIC_ORIGIN = "https://www.hucurve.com";

export const PRESET_OG_SPECS: Record<string, PresetOgSpec> = {
  weapons: {
    slug: "weapons",
    shortLabel: "WEAPONS",
    hook: "Weapons got 25× stronger in 2 million years. Then 3,000× in one summer.",
    headline: "1945: from the biggest conventional bomb to the atomic bomb in five months.",
    image: `${PUBLIC_ORIGIN}/og/weapons.png`,
    trendIds: ["weapon_power", "global_population"],
    timeWindow: "full",
    yMode: "multi",
    maxYbp: 2_000_000,
    startLabel: "2M ya",
    keyYearLabel: "1945",
    keyYearYbp: 81,
    primaryPoints: [
      [2_000_000, 100],
      [400_000, 200],
      [10_000, 350],
      [600, 2_500],
      [81.5, 4e10],
      [81, 8.8e13],
      [65, 2.1e17],
      [1, 2.1e17],
    ],
    secondaryPoints: [
      [2_000_000, 100_000],
      [100_000, 500_000],
      [10_000, 4_000_000],
      [2_000, 200_000_000],
      [226, 1_000_000_000],
      [81, 2_300_000_000],
      [1, 8_200_000_000],
    ],
  },
  information: {
    slug: "information",
    shortLabel: "INFORMATION",
    hook: "Population grew. Knowledge exploded.",
    headline: "Stored information grew 21 orders of magnitude, far outpacing people.",
    image: `${PUBLIC_ORIGIN}/og/information.png`,
    trendIds: ["stored_information", "global_population"],
    timeWindow: "holocene",
    yMode: "relative",
    maxYbp: 10_000,
    startLabel: "10k ya",
    keyYearLabel: "1986",
    keyYearYbp: 40,
    primaryPoints: [
      [10_000, 1e3],
      [5_000, 1e6],
      [2_200, 1e9],
      [576, 1e11],
      [126, 1e14],
      [40, 2.6e18],
      [19, 2.9e20],
      [1, 1.5e24],
    ],
    secondaryPoints: [
      [10_000, 4_000_000],
      [2_000, 200_000_000],
      [226, 1_000_000_000],
      [40, 4_900_000_000],
      [1, 8_200_000_000],
    ],
  },
  reach: {
    slug: "reach",
    shortLabel: "REACH",
    hook: "From a 2-metre throw to 25 billion km away.",
    headline: "From surface vantage points to Voyager 1 in interstellar space.",
    image: `${PUBLIC_ORIGIN}/og/reach.png`,
    trendIds: ["farthest_reach"],
    timeWindow: "full",
    yMode: "multi",
    maxYbp: 2_000_000,
    startLabel: "2M ya",
    keyYearLabel: "1974",
    keyYearYbp: 52,
    primaryPoints: [
      [2_000_000, 0.002],
      [4_500, 0.146],
      [243, 2],
      [82, 176],
      [67, 384_000],
      [52, 1e9],
      [37, 4.5e9],
      [1, 2.5e10],
    ],
  },
  energy: {
    slug: "energy",
    shortLabel: "LIGHT",
    hook: "Your hour of work buys 80 million× more light.",
    headline: "Artificial light became 80 million× cheaper per hour of labour since 40,000 years ago.",
    image: `${PUBLIC_ORIGIN}/og/energy.png`,
    trendIds: ["artificial_light", "global_energy"],
    timeWindow: "full",
    yMode: "multi",
    maxYbp: 2_000_000,
    startLabel: "2M ya",
    keyYearLabel: "1950",
    keyYearYbp: 76,
    primaryPoints: [
      [40_000, 1],
      [4_000, 15],
      [226, 186],
      [146, 4_200],
      [126, 18_000],
      [76, 600_000],
      [34, 8_400_000],
      [1, 80_000_000],
    ],
    secondaryPoints: [
      [2_000_000, 1e7],
      [300_000, 1e8],
      [10_000, 1e9],
      [3_000, 2e10],
      [226, 6e11],
      [76, 2.8e12],
      [1, 2e13],
    ],
  },
  great_acceleration: {
    slug: "great_acceleration",
    shortLabel: "GREAT ACCELERATION",
    hook: "Almost everything here happened in the last 0.01% of history.",
    headline: "Since 1800, world GDP grew 145× while livestock reached 36 billion.",
    image: `${PUBLIC_ORIGIN}/og/great_acceleration.png`,
    trendIds: ["global_gdp", "livestock_population", "global_energy"],
    timeWindow: "modern",
    yMode: "relative",
    maxYbp: 226,
    startLabel: "1800",
    keyYearLabel: "1950",
    keyYearYbp: 76,
    primaryPoints: [
      [206, 1.1e12],
      [126, 3.4e12],
      [76, 9.3e12],
      [26, 6e13],
      [1, 1.6e14],
    ],
    secondaryPoints: [
      [226, 1.5e9],
      [126, 3e9],
      [65, 6.9e9],
      [26, 2e10],
      [1, 3.6e10],
    ],
  },
  livestock_people: {
    slug: "livestock_people",
    shortLabel: "FARM ANIMALS",
    hook: "There are now 4 farm animals for every human on Earth.",
    headline: "36 billion domesticated farm animals vs. 8.2 billion people today.",
    image: `${PUBLIC_ORIGIN}/og/livestock_people.png`,
    trendIds: ["livestock_population", "global_population"],
    timeWindow: "holocene",
    yMode: "multi",
    maxYbp: 10_000,
    startLabel: "10k ya",
    keyYearLabel: "1961",
    keyYearYbp: 65,
    primaryPoints: [
      [10_000, 1e5],
      [5_000, 2e7],
      [2_000, 3e8],
      [226, 1.5e9],
      [65, 6.9e9],
      [26, 2e10],
      [1, 3.6e10],
    ],
    secondaryPoints: [
      [10_000, 4_000_000],
      [2_000, 200_000_000],
      [226, 1_000_000_000],
      [65, 3_070_000_000],
      [1, 8_200_000_000],
    ],
  },
  speed: {
    slug: "speed",
    shortLabel: "SPEED",
    hook: "For almost all of history we moved at walking pace. Today, 8,000× faster.",
    headline: "From 5 km/h walking to Apollo 10's 39,897 km/h return speed.",
    image: `${PUBLIC_ORIGIN}/og/speed.png`,
    trendIds: ["travel_speed"],
    timeWindow: "full",
    yMode: "multi",
    maxYbp: 2_000_000,
    startLabel: "2M ya",
    keyYearLabel: "1969",
    keyYearYbp: 57,
    primaryPoints: [
      [2_000_000, 5],
      [5_500, 50],
      [201, 48],
      [123, 120],
      [79, 1_127],
      [65, 28_000],
      [57, 39_897],
      [1, 39_897],
    ],
  },
  compute: {
    slug: "compute",
    shortLabel: "COMPUTE",
    hook: "A dollar buys about 10²² times more computing than in 1890.",
    headline: "Computing power per dollar climbed from mechanical tabulators to modern AI clusters.",
    image: `${PUBLIC_ORIGIN}/og/compute.png`,
    trendIds: ["compute_per_dollar"],
    timeWindow: "modern",
    yMode: "multi",
    maxYbp: 226,
    startLabel: "1800",
    keyYearLabel: "1946",
    keyYearYbp: 80,
    primaryPoints: [
      [136, 1e-12],
      [82, 1e-8],
      [80, 1e-4],
      [62, 0.37],
      [50, 20],
      [35, 2_000],
      [26, 1e6],
      [18, 3e8],
      [9, 1.5e10],
      [1, 8e10],
    ],
  },
  child_survival: {
    slug: "child_survival",
    shortLabel: "CHILD SURVIVAL",
    hook: "For most of history, almost half of children died before 15.",
    headline: "Global mortality before age 15 fell 10× from 43.3% in 1800 to 4.3% today.",
    image: `${PUBLIC_ORIGIN}/api/take-og?slug=child_survival`,
    trendIds: ["child_mortality"],
    timeWindow: "modern",
    yMode: "multi",
    maxYbp: 226,
    startLabel: "1800",
    keyYearLabel: "1990",
    keyYearYbp: 36,
    primaryPoints: [
      [226, 43.3],
      [176, 41.5],
      [126, 36.2],
      [76, 26.8],
      [56, 18.6],
      [36, 11.1],
      [21, 7.4],
      [1, 4.3],
    ],
  },
  wealth_per_person: {
    slug: "wealth_per_person",
    shortLabel: "WEALTH",
    hook: "The average person is over 15× richer than in 1820.",
    headline: "Average world GDP per person rose from $1,102 in 1820 to $16,600 today.",
    image: `${PUBLIC_ORIGIN}/api/take-og?slug=wealth_per_person`,
    trendIds: ["gdp_per_capita"],
    timeWindow: "holocene",
    yMode: "multi",
    maxYbp: 10_000,
    startLabel: "10k ya",
    keyYearLabel: "1975",
    keyYearYbp: 51,
    primaryPoints: [
      [2025, 700],
      [526, 890],
      [206, 1102],
      [126, 2175],
      [76, 3351],
      [51, 6300],
      [26, 9915],
      [1, 16600],
    ],
  },
  carbon_emissions: {
    slug: "carbon_emissions",
    shortLabel: "CARBON",
    hook: "Fossil CO₂ went from almost nothing to 37 billion tonnes a year.",
    headline: "Annual fossil CO₂ emissions rose over 4,000× from 0.009 Gt in 1750 to 37.4 Gt today.",
    image: `${PUBLIC_ORIGIN}/api/take-og?slug=carbon_emissions`,
    trendIds: ["co2_emissions"],
    timeWindow: "modern",
    yMode: "multi",
    maxYbp: 226,
    startLabel: "1800",
    keyYearLabel: "1900",
    keyYearYbp: 126,
    primaryPoints: [
      [226, 0.028],
      [176, 0.197],
      [126, 1.95],
      [76, 6.0],
      [51, 17.0],
      [26, 25.5],
      [1, 37.4],
    ],
  },
  solar_power_price: {
    slug: "solar_power_price",
    shortLabel: "SOLAR",
    hook: "Solar panels got 99% cheaper in one lifetime.",
    headline: "Solar PV module prices fell ÷480 from $125/W in 1976 to $0.26/W today.",
    image: `${PUBLIC_ORIGIN}/api/take-og?slug=solar_power_price`,
    trendIds: ["solar_pv_price"],
    timeWindow: "century",
    yMode: "multi",
    maxYbp: 126,
    startLabel: "1900",
    keyYearLabel: "1980",
    keyYearYbp: 46,
    primaryPoints: [
      [50, 125],
      [46, 35],
      [36, 9.5],
      [26, 6.0],
      [16, 2.3],
      [11, 0.75],
      [6, 0.38],
      [1, 0.26],
    ],
  },
  reading_genes: {
    slug: "reading_genes",
    shortLabel: "GENES",
    hook: "Reading a human genome fell from $95M to $500.",
    headline: "DNA sequencing cost per human genome dropped nearly 200,000× since 2001.",
    image: `${PUBLIC_ORIGIN}/api/take-og?slug=reading_genes`,
    trendIds: ["genome_sequencing_cost"],
    timeWindow: "century",
    yMode: "multi",
    maxYbp: 126,
    startLabel: "1900",
    keyYearLabel: "2009",
    keyYearYbp: 17,
    primaryPoints: [
      [25, 95263072],
      [22, 20000000],
      [19, 9400000],
      [17, 150000],
      [15, 10000],
      [11, 1250],
      [6, 689],
      [1, 500],
    ],
  },
  plastic: {
    slug: "plastic",
    shortLabel: "PLASTIC",
    hook: "We made 2 million tonnes of plastic in 1950. Now 460 million a year.",
    headline: "Global annual plastic production climbed 230× from 2 Mt in 1950 to 460 Mt today.",
    image: `${PUBLIC_ORIGIN}/api/take-og?slug=plastic`,
    trendIds: ["plastic_production"],
    timeWindow: "century",
    yMode: "multi",
    maxYbp: 126,
    startLabel: "1900",
    keyYearLabel: "1970",
    keyYearYbp: 56,
    primaryPoints: [
      [76, 2.0],
      [66, 8.0],
      [56, 35],
      [46, 70],
      [36, 120],
      [26, 213],
      [16, 313],
      [1, 460],
    ],
  },
  malaria: {
    slug: "malaria",
    shortLabel: "MALARIA",
    hook: "Malaria deaths per person fell 26× since 1900.",
    headline: "Global malaria mortality dropped from ~194 deaths per 100,000 people in 1900 to 7.4 today.",
    image: `${PUBLIC_ORIGIN}/api/take-og?slug=malaria`,
    trendIds: ["malaria_death_rate"],
    timeWindow: "century",
    yMode: "multi",
    maxYbp: 126,
    startLabel: "1900",
    keyYearLabel: "1970",
    keyYearYbp: 56,
    primaryPoints: [
      [126, 194],
      [96, 150],
      [76, 80],
      [56, 32],
      [36, 16],
      [22, 14.2],
      [11, 8.4],
      [1, 7.4],
    ],
  },
  extreme_poverty: {
    slug: "extreme_poverty",
    shortLabel: "POVERTY",
    hook: "In 1820, 84% of humanity lived in extreme poverty. Today, 8.5%.",
    headline: "The share of people living under $2.15/day fell 10× across two centuries.",
    image: `${PUBLIC_ORIGIN}/api/take-og?slug=extreme_poverty`,
    trendIds: ["extreme_poverty_share"],
    timeWindow: "modern",
    yMode: "multi",
    maxYbp: 226,
    startLabel: "1800",
    keyYearLabel: "2010",
    keyYearYbp: 16,
    primaryPoints: [
      [206, 84],
      [176, 79],
      [126, 71],
      [76, 55],
      [56, 47],
      [45, 43.6],
      [36, 37.8],
      [26, 29.1],
      [16, 16.3],
      [1, 8.5],
    ],
  },
  famine: {
    slug: "famine",
    shortLabel: "FAMINE",
    hook: "Deaths from famine per person fell over 200× since the 1870s.",
    headline: "Decade-average global famine mortality dropped from ~50 per 100,000/yr in the 1870s to ~0.2 today.",
    image: `${PUBLIC_ORIGIN}/api/take-og?slug=famine`,
    trendIds: ["famine_death_rate"],
    timeWindow: "modern",
    yMode: "multi",
    maxYbp: 226,
    startLabel: "1800",
    keyYearLabel: "1975",
    keyYearYbp: 51,
    primaryPoints: [
      [151, 50],
      [121, 18],
      [91, 38],
      [66, 24],
      [51, 4.5],
      [31, 1.2],
      [21, 0.4],
      [1, 0.2],
    ],
  },
  literacy: {
    slug: "literacy",
    shortLabel: "LITERACY",
    hook: "In 1800, 88% of adults couldn't read. Today, 87% can.",
    headline: "Global adult illiteracy fell nearly 7× from 88% in 1800 to 13% today.",
    image: `${PUBLIC_ORIGIN}/api/take-og?slug=literacy`,
    trendIds: ["adult_illiteracy_rate"],
    timeWindow: "modern",
    yMode: "multi",
    maxYbp: 226,
    startLabel: "1800",
    keyYearLabel: "1990",
    keyYearYbp: 36,
    primaryPoints: [
      [226, 88],
      [176, 83],
      [126, 79],
      [76, 64],
      [56, 45],
      [36, 26],
      [21, 18],
      [1, 13],
    ],
  },
  ai_math_proofs: {
    slug: "ai_math_proofs",
    shortLabel: "AI MATH",
    hook: "From 1 to 322 machine-verified Erdős proofs in 21 months.",
    headline:
      "Formal Lean-verified proofs in the Erdős open-problems database surged 322× between Feb 2025 and Nov 2026.",
    image: `${PUBLIC_ORIGIN}/api/take-og?slug=ai_math_proofs`,
    trendIds: ["erdos_lean_proofs"],
    timeWindow: "century",
    yMode: "multi",
    maxYbp: 3,
    startLabel: "Feb 2025",
    keyYearLabel: "Aug 2026",
    keyYearYbp: 1.25,
    primaryPoints: [
      [2.75, 1],
      [2.25, 7],
      [2.0, 20],
      [1.92, 44],
      [1.83, 79],
      [1.75, 116],
      [1.58, 171],
      [1.42, 202],
      [1.25, 291],
      [1.17, 318],
      [1, 322],
    ],
  },
  cyber_vulnerabilities: {
    slug: "cyber_vulnerabilities",
    shortLabel: "CYBER CVES",
    hook: "Software flaws jumped from 321 a year to 72,812 in 9 months.",
    headline:
      "Official published CVE records rose 227× since 1999 — with Q1–Q3 2026 already 51% above all of 2025.",
    image: `${PUBLIC_ORIGIN}/api/take-og?slug=cyber_vulnerabilities`,
    trendIds: ["cve_vulnerabilities"],
    timeWindow: "century",
    yMode: "multi",
    maxYbp: 27,
    startLabel: "1999",
    keyYearLabel: "2024",
    keyYearYbp: 2,
    primaryPoints: [
      [27, 321],
      [26, 1438],
      [21, 6708],
      [16, 4639],
      [11, 6494],
      [9, 14645],
      [6, 18375],
      [4, 25059],
      [3, 28961],
      [2, 40077],
      [1.5, 48244],
      [1, 72812],
    ],
  },
};

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function wrapChars(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > maxCharsPerLine && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length >= maxLines - 1) continue;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = `${kept[maxLines - 1].slice(0, Math.max(8, maxCharsPerLine - 1))}…`;
  return kept;
}

function projectLogX(ybp: number, maxYbp: number, p: number, left: number, width: number): number {
  const safeMax = Math.max(2, maxYbp);
  const clamped = Math.max(1, Math.min(safeMax, ybp));
  const frac = 1 - Math.log10(clamped) / Math.log10(safeMax);
  return left + Math.pow(Math.max(0, Math.min(1, frac)), p) * width;
}

function buildPolylinePath(
  points: ReadonlyArray<readonly [number, number]>,
  maxYbp: number,
  left: number,
  top: number,
  width: number,
  height: number
): { d: string; coords: Array<{ x: number; y: number; ybp: number }> } {
  const logs = points.map(([, v]) => Math.log10(Math.max(1e-14, v)));
  const minL = Math.min(...logs);
  const maxL = Math.max(...logs);
  const span = Math.max(0.5, maxL - minL);
  const coords = points.map(([ybp, v]) => {
    const x = projectLogX(ybp, maxYbp, 0.55, left, width);
    const l = Math.log10(Math.max(1e-14, v));
    const y = top + height - ((l - minL) / span) * height;
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), ybp };
  });
  const d = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x} ${c.y}`)
    .join(" ");
  return { d, coords };
}

export interface ShareOgMetadata {
  canonicalUrl: string;
  ogTitle: string;
  ogDesc: string;
  ogImage: string;
  includeOwnerTwitterCreator: boolean;
}

export function buildShareOgMetadata(params: {
  slug: string;
  preset?: PresetOgSpec | null;
  take?: CommunityTake | null;
  takeImageUrl?: string | null;
  customHook?: string;
  customHeadline?: string;
  customOgImage?: string;
}): ShareOgMetadata {
  const { slug, preset, take, takeImageUrl, customHook, customHeadline, customOgImage } = params;
  const effectiveSlug = slug || take?.cardKey || "weapons";

  if (take) {
    const cleanQuote = take.text.trim();
    const author = take.authorName.trim() || "Reader";
    const truncatedQuote =
      cleanQuote.length > 150 ? `${cleanQuote.slice(0, 147)}…` : cleanQuote;
    const isGaspardTake =
      (take.authorHandle || "").replace(/^@+/, "").toLowerCase() === "gaspardbelgium";
    const fallbackDynamicImg = `${PUBLIC_ORIGIN}/api/take-og?slug=${encodeURIComponent(effectiveSlug)}&take=${encodeURIComponent(take.id)}`;
    return {
      canonicalUrl: `${PUBLIC_ORIGIN}/s/${encodeURIComponent(effectiveSlug)}?take=${encodeURIComponent(take.id)}`,
      ogTitle: `“${truncatedQuote}” — ${author}`,
      ogDesc: `${preset?.headline || customHeadline || "Real data. Your take."} · Humanity Curve`,
      ogImage: takeImageUrl || fallbackDynamicImg,
      includeOwnerTwitterCreator: isGaspardTake,
    };
  }

  if (preset) {
    return {
      canonicalUrl: `${PUBLIC_ORIGIN}/s/${encodeURIComponent(preset.slug)}`,
      ogTitle: `${preset.hook} — Humanity Curve`,
      ogDesc: `${preset.headline} 2 million years of human history on one fair log scale.`,
      ogImage: preset.image,
      includeOwnerTwitterCreator: true,
    };
  }

  return {
    canonicalUrl: `${PUBLIC_ORIGIN}/s/${encodeURIComponent(effectiveSlug)}`,
    ogTitle: customHook
      ? `${customHook} — Humanity Curve`
      : "Humanity Curve — 2 million years of human progress",
    ogDesc:
      customHeadline ||
      "Compare exponential human, evolutionary, and technological trends on one fair log scale.",
    ogImage: customOgImage || `${PUBLIC_ORIGIN}/og-default.png`,
    includeOwnerTwitterCreator: false,
  };
}

let cachedFontFiles: string[] | null = null;

function resolveBundledFontFiles(): string[] {
  if (cachedFontFiles) return cachedFontFiles;
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(here, "fonts", "Inter.ttf"),
    path.join(here, "fonts", "Newsreader-Italic.ttf"),
    path.resolve(process.cwd(), "server", "fonts", "Inter.ttf"),
    path.resolve(process.cwd(), "server", "fonts", "Newsreader-Italic.ttf"),
  ];
  const unique = Array.from(new Set(candidates)).filter((p) => fs.existsSync(p));
  cachedFontFiles = unique;
  return unique;
}

/**
 * Builds the crisp 1200×630 light-editorial SVG showing the take's quote, author,
 * fact line, and the story's real log-scale curve.
 */
export function buildTakeOgSvg(params: {
  slug: string;
  take?: CommunityTake | null;
}): string {
  const spec = PRESET_OG_SPECS[params.slug] ?? PRESET_OG_SPECS.weapons;
  const take = params.take ?? null;

  const rawQuote = take ? `“${take.text.trim()}”` : spec.hook;
  const quoteFontSize =
    rawQuote.length > 210 ? 25 : rawQuote.length > 145 ? 30 : rawQuote.length > 90 ? 35 : 41;
  const maxChars =
    quoteFontSize <= 25 ? 41 : quoteFontSize <= 30 ? 35 : quoteFontSize <= 35 ? 30 : 25;
  const quoteLines = wrapChars(rawQuote, maxChars, 7);
  const lineH = Math.round(quoteFontSize * 1.24);

  const authorLine = take
    ? `— ${take.authorName}${take.authorHandle ? ` @${take.authorHandle.replace(/^@+/, "")}` : ""}`
    : null;
  const factLines = wrapChars(`Fact. ${spec.headline}`, 50, 2);

  // Right-side chart card geometry (x: 686..1146, y: 120..515)
  const cardX = 686;
  const cardY = 120;
  const cardW = 460;
  const cardH = 395;
  const plotL = cardX + 26;
  const plotT = cardY + 34;
  const plotW = cardW - 52;
  const plotH = cardH - 96;

  const primary = buildPolylinePath(spec.primaryPoints, spec.maxYbp, plotL, plotT, plotW, plotH);
  const secondary = spec.secondaryPoints
    ? buildPolylinePath(spec.secondaryPoints, spec.maxYbp, plotL, plotT, plotW, plotH)
    : null;

  let keyCoord = primary.coords[Math.max(0, primary.coords.length - 2)];
  let bestDist = Infinity;
  for (const c of primary.coords) {
    const dist = Math.abs(Math.log10(Math.max(1, c.ybp)) - Math.log10(Math.max(1, spec.keyYearYbp)));
    if (dist < bestDist) {
      bestDist = dist;
      keyCoord = c;
    }
  }
  const lastCoord = primary.coords[primary.coords.length - 1];

  const quoteStartY = 192;
  const quoteTspans = quoteLines
    .map(
      (line, idx) =>
        `<tspan x="56" dy="${idx === 0 ? 0 : lineH}">${escapeXml(line)}</tspan>`
    )
    .join("");

  const authorY = quoteStartY + (quoteLines.length - 1) * lineH + Math.round(quoteFontSize * 1.15) + 10;
  const factStartY = Math.min(486, (authorLine ? authorY + 42 : authorY + 14));
  const factTspans = factLines
    .map(
      (line, idx) =>
        `<tspan x="56" dy="${idx === 0 ? 0 : 25}">${escapeXml(line)}</tspan>`
    )
    .join("");

  const showSeal = take ? take.dataChecked : true;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#FFFFFF" />

  <!-- Top Header -->
  <path d="M 59 68 C 68 68, 73 67, 75 53 C 76 51.5, 78 51, 81 51" fill="none" stroke="#C2410C" stroke-width="3.5" stroke-linecap="round" />
  <text x="94" y="66" font-family="Inter, sans-serif" font-size="24" font-weight="700" fill="#14161A">Humanity Curve</text>
  ${
    showSeal
      ? `<circle cx="998" cy="58" r="9" fill="none" stroke="#1F7A4D" stroke-width="2" />
  <path d="M 994 58 L 997 61 L 1003 55" fill="none" stroke="#1F7A4D" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
  <text x="1015" y="65" font-family="Inter, sans-serif" font-size="19" font-weight="700" fill="#1F7A4D">Data-checked</text>`
      : ""
  }

  <!-- Left Column: Kicker + Quote + Author + Fact -->
  <text x="56" y="138" font-family="Inter, sans-serif" font-size="16" font-weight="700" letter-spacing="1.4" fill="#C2410C">${escapeXml(
    `${spec.shortLabel}${take ? " · TAKE" : ""}`
  )}</text>

  <text x="56" y="${quoteStartY}" font-family="Newsreader, Georgia, serif" font-style="italic" font-size="${quoteFontSize}" font-weight="500" fill="#14161A">${quoteTspans}</text>

  ${
    authorLine
      ? `<text x="56" y="${authorY}" font-family="Inter, sans-serif" font-size="22" font-weight="600" fill="#5B616B">${escapeXml(
          authorLine
        )}</text>`
      : ""
  }

  <text x="56" y="${factStartY}" font-family="Inter, sans-serif" font-size="18" font-weight="400" fill="#5B616B">${factTspans}</text>

  <!-- Right Column: Real Log-Scale Curve Card -->
  <rect x="${cardX}" y="${cardY}" width="${cardW}" height="${cardH}" rx="20" fill="#FAFBFD" stroke="#E6E8EC" stroke-width="1.5" />
  <line x1="${plotL}" y1="${plotT}" x2="${plotL + plotW}" y2="${plotT}" stroke="#ECEEF2" stroke-width="1.5" />
  <line x1="${plotL}" y1="${plotT + plotH * 0.5}" x2="${plotL + plotW}" y2="${plotT + plotH * 0.5}" stroke="#ECEEF2" stroke-width="1.5" />
  <line x1="${plotL}" y1="${plotT + plotH}" x2="${plotL + plotW}" y2="${plotT + plotH}" stroke="#D5D9E0" stroke-width="2" />

  ${
    secondary
      ? `<path d="${secondary.d}" fill="none" stroke="#A3A8AF" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" />`
      : ""
  }
  <path d="${primary.d}" fill="none" stroke="#C2410C" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round" />

  ${
    keyCoord
      ? `<line x1="${keyCoord.x}" y1="${keyCoord.y}" x2="${keyCoord.x}" y2="${plotT + plotH}" stroke="#C2410C" stroke-width="1.5" stroke-dasharray="4 4" opacity="0.55" />
  <circle cx="${keyCoord.x}" cy="${keyCoord.y}" r="7.5" fill="#C2410C" stroke="#FFFFFF" stroke-width="2.5" />`
      : ""
  }
  ${
    lastCoord
      ? `<circle cx="${lastCoord.x}" cy="${lastCoord.y}" r="5.5" fill="#C2410C" />`
      : ""
  }

  <text x="${plotL}" y="${plotT + plotH + 34}" font-family="Inter, sans-serif" font-size="16" font-weight="600" fill="#5B616B">${escapeXml(
    spec.startLabel
  )}</text>
  <text x="${keyCoord ? Math.max(plotL + 72, Math.min(plotL + plotW - 104, keyCoord.x)) : plotL + plotW * 0.62}" y="${plotT + plotH + 34}" text-anchor="middle" font-family="Inter, sans-serif" font-size="16" font-weight="700" fill="#C2410C">${escapeXml(
    spec.keyYearLabel
  )}</text>
  <text x="${plotL + plotW}" y="${plotT + plotH + 34}" text-anchor="end" font-family="Inter, sans-serif" font-size="16" font-weight="600" fill="#14161A">Present</text>

  <!-- Footer -->
  <line x1="56" y1="548" x2="1144" y2="548" stroke="#E6E8EC" stroke-width="1.5" />
  <text x="56" y="586" font-family="Inter, sans-serif" font-size="18" font-weight="400" fill="#5B616B">${
    take ? "Takes are their authors&#39; own." : "Real data. Your take."
  }</text>
  <text x="1144" y="586" text-anchor="end" font-family="Inter, sans-serif" font-size="19" font-weight="700" fill="#C2410C">${escapeXml(
    `hucurve.com/s/${spec.slug}`
  )}</text>
</svg>`;
}

/**
 * Renders a crisp light-editorial 1200×630 PNG buffer showing a take's quote, attribution,
 * and the story's actual log-scale curve for WhatsApp / LinkedIn / X link previews.
 */
export function renderTakeOgPngBuffer(params: {
  slug: string;
  take?: CommunityTake | null;
}): Buffer {
  const svg = buildTakeOgSvg(params);
  const fontFiles = resolveBundledFontFiles();
  const resvg = new Resvg(svg, {
    fitTo: { mode: "width", value: 1200 },
    font: {
      fontFiles,
      loadSystemFonts: fontFiles.length === 0,
      defaultFontFamily: "Inter",
    },
  });
  return resvg.render().asPng();
}
