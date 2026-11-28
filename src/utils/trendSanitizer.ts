import { COLOR_PALETTE, MARKER_SHAPES, MAX_YBP } from "../data/builtinTrends.js";
import type {
  AxisMode,
  MarkerShape,
  MilestonePoint,
  RawMilestoneInput,
  RawTrendInput,
  SourceCitation,
  Trend,
} from "../types/trend";
import { formatYbpFallback } from "./formatters.js";

export function getNextPaletteColor(existingTrends: Trend[]): string {
  const used = new Set(existingTrends.map((t) => t.color.toLowerCase()));
  for (const c of COLOR_PALETTE) {
    if (!used.has(c.toLowerCase())) return c;
  }
  return COLOR_PALETTE[existingTrends.length % COLOR_PALETTE.length];
}

export function getNextMarkerShape(existingTrends: Trend[]): MarkerShape {
  return MARKER_SHAPES[existingTrends.length % MARKER_SHAPES.length];
}

export function sanitizeSources(rawSources?: unknown): SourceCitation[] | undefined {
  if (!Array.isArray(rawSources)) return undefined;
  const seen = new Set<string>();
  const clean: SourceCitation[] = [];

  for (const item of rawSources) {
    if (!item || typeof item !== "object") continue;
    const rawUrl = String((item as SourceCitation).url ?? "").trim();
    if (!/^https?:\/\//i.test(rawUrl)) continue;
    if (seen.has(rawUrl)) continue;
    seen.add(rawUrl);

    let title = String((item as SourceCitation).title ?? "").trim();
    if (!title) {
      try {
        title = new URL(rawUrl).hostname.replace(/^www\./, "");
      } catch {
        title = "Source";
      }
    }
    clean.push({ title: title.slice(0, 80), url: rawUrl });
    if (clean.length >= 6) break;
  }

  return clean.length > 0 ? clean : undefined;
}

export function sanitizePoints(rawPoints: RawMilestoneInput[]): MilestonePoint[] {
  const cleanPoints = rawPoints
    .map((p) => {
      const ybpRaw = Number(p.yearsBeforePresent);
      const ybp = Math.max(1, Math.min(MAX_YBP, ybpRaw));
      const timeLabel = String(p.timeLabel || formatYbpFallback(ybp)).trim();
      return {
        yearsBeforePresent: ybp,
        timeLabel,
        era: String(p.era || timeLabel || "Historical Era").trim(),
        milestone: String(p.milestone || "Milestone").trim(),
        value: Number(p.value),
        note: String(p.note || "").trim(),
      };
    })
    .filter(
      (p) =>
        Number.isFinite(p.yearsBeforePresent) &&
        Number.isFinite(p.value) &&
        p.value > 0
    )
    .sort((a, b) => b.yearsBeforePresent - a.yearsBeforePresent);

  if (cleanPoints.length < 2) {
    throw new Error("At least 2 valid positive milestones are required.");
  }

  return cleanPoints;
}

export function sanitizeTrendInput(rawTrend: RawTrendInput, existingTrends: Trend[]): Trend {
  if (!rawTrend || !rawTrend.name || !Array.isArray(rawTrend.points)) {
    throw new Error("Invalid trend payload.");
  }

  const cleanPoints = sanitizePoints(rawTrend.points);
  const unit = String(rawTrend.unit || rawTrend.shortUnit || "Units").trim();
  const shortUnit = String(rawTrend.shortUnit || rawTrend.unit || "u")
    .trim()
    .slice(0, 10);

  return {
    id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: String(rawTrend.name).trim(),
    unit,
    shortUnit,
    description: String(rawTrend.description || "").trim(),
    color: getNextPaletteColor(existingTrends),
    marker: getNextMarkerShape(existingTrends),
    isCustom: true,
    active: true,
    points: cleanPoints,
    sources: sanitizeSources(rawTrend.sources),
  };
}

export function sanitizeTrendUpdate(existing: Trend, updates: RawTrendInput): Trend {
  if (!updates || !updates.name || !Array.isArray(updates.points)) {
    throw new Error("Invalid trend update payload.");
  }
  const cleanPoints = sanitizePoints(updates.points);
  const unit = String(updates.unit || updates.shortUnit || existing.unit).trim();
  const shortUnit = String(updates.shortUnit || updates.unit || existing.shortUnit)
    .trim()
    .slice(0, 10);

  return {
    ...existing,
    name: String(updates.name).trim(),
    unit,
    shortUnit,
    description: String(updates.description ?? "").trim(),
    points: cleanPoints,
    sources: updates.sources ? sanitizeSources(updates.sources) : existing.sources,
  };
}

export function buildActiveChartContext(
  activeTrends: Trend[],
  yMode: AxisMode,
  p: number,
  windowLabel?: string
): string {
  if (activeTrends.length === 0) {
    return "[Chart Context: No trends currently active.]";
  }
  const lines = activeTrends.map((t) => {
    const first = t.points[0];
    const last = t.points[t.points.length - 1];
    const oom = Math.log10(last.value / first.value).toFixed(1);
    return `- ${t.name} (${t.unit}): ${first.timeLabel} (${first.value}) -> ${last.timeLabel} (${last.value}), +${oom} OoM across ${t.points.length} points.`;
  });
  const winPart = windowLabel ? ` | Window: ${windowLabel}` : "";
  return `[Active Chart Context | Mode: ${yMode} | Compression p=${p.toFixed(2)}${winPart}:\n${lines.join("\n")}]`;
}

const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "of",
  "in",
  "on",
  "for",
  "to",
  "by",
  "with",
  "and",
  "or",
  "over",
  "across",
  "history",
  "historical",
  "trend",
  "dataset",
  "data",
  "global",
  "world",
  "worldwide",
  "earth",
  "human",
  "humans",
  "total",
  "max",
  "maximum",
  "peak",
  "average",
]);

const TOKEN_SYNONYMS: Record<string, string> = {
  $: "dollar",
  usd: "dollar",
  dollars: "dollar",
  cost: "dollar",
  price: "dollar",
  computing: "compute",
  computation: "compute",
  computational: "compute",
  calculations: "compute",
  flops: "flops",
  pop: "population",
  people: "population",
  inhabitants: "population",
  weapons: "weapon",
  weaponry: "weapon",
  explosive: "weapon",
  yield: "power",
  energy: "energy",
  joules: "j",
  joule: "j",
  meters: "m",
  meter: "m",
  metres: "m",
  metre: "m",
  velocity: "speed",
  fast: "speed",
  fastest: "speed",
  distance: "range",
  reach: "range",
  tallest: "height",
  structures: "structure",
  building: "structure",
  buildings: "structure",
};

function tokenizeConcept(text: string): Set<string> {
  const cleaned = text
    .toLowerCase()
    .replace(/\$/g, " dollar ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

  const tokens = new Set<string>();
  for (const raw of cleaned.split(/\s+/)) {
    if (!raw) continue;
    const mapped = TOKEN_SYNONYMS[raw] ?? raw;
    if (STOP_WORDS.has(mapped) && mapped !== "dollar") continue;
    tokens.add(mapped);
  }
  return tokens;
}

function normalizeUnit(unit?: string): string {
  const cleaned = String(unit ?? "")
    .toLowerCase()
    .replace(/\$/g, "dollar")
    .replace(/[^a-z0-9/]+/g, "")
    .trim();
  if (cleaned === "joules" || cleaned === "joule" || cleaned === "j") return "j";
  if (cleaned === "people" || cleaned === "humans" || cleaned === "persons") return "people";
  if (cleaned === "meters" || cleaned === "meter" || cleaned === "m") return "m";
  if (cleaned === "km/h" || cleaned === "kph") return "km/h";
  if (cleaned.includes("flops") && cleaned.includes("dollar")) return "flops/dollar";
  return cleaned;
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Finds an existing dataset that is identical or closely similar to a candidate dataset
 * (by normalized name, token overlap, and unit compatibility) to prevent duplicates in Supabase.
 */
export function findSimilarTrend(
  candidate: { name: string; unit?: string; shortUnit?: string },
  existingTrends: Trend[]
): Trend | null {
  const candNormName = candidate.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const candTokens = tokenizeConcept(candidate.name);
  const candUnit = normalizeUnit(candidate.shortUnit || candidate.unit);

  let bestMatch: Trend | null = null;
  let bestScore = 0;

  for (const existing of existingTrends) {
    const exNormName = existing.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (candNormName && candNormName === exNormName) {
      return existing;
    }

    const exTokens = tokenizeConcept(existing.name);
    const exUnit = normalizeUnit(existing.shortUnit || existing.unit);
    const sameUnit = Boolean(candUnit && exUnit && candUnit === exUnit);

    const tokenSim = jaccardSimilarity(candTokens, exTokens);
    // Count how many tokens of the smaller set appear in the larger set
    const smallerSize = Math.min(candTokens.size, exTokens.size);
    let overlapCount = 0;
    for (const t of candTokens) {
      if (exTokens.has(t)) overlapCount++;
    }
    const containment = smallerSize > 0 ? overlapCount / smallerSize : 0;

    // Require strong semantic overlap; if units conflict (e.g. Weapon Power [J] vs Weapon Lethal Range [m]), do not match
    const unitsConflict = Boolean(candUnit && exUnit && !sameUnit);
    if (unitsConflict && tokenSim < 0.8) continue;

    const score = sameUnit ? Math.max(tokenSim, containment * 0.9) : tokenSim;
    const threshold = sameUnit ? 0.55 : 0.72;

    if (score >= threshold && score > bestScore) {
      bestScore = score;
      bestMatch = existing;
    }
  }

  return bestMatch;
}
