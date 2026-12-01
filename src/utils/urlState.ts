import {
  getStoryPresetById,
  type StoryPresetId,
} from "../data/stories";
import type {
  AxisMode,
  SharePlatform,
  Story,
  StoryTheme,
  TimeWindowId,
} from "../types/trend";

export const APP_PUBLIC_URL = "https://www.hucurve.com";
export const APP_DISPLAY_DOMAIN = "hucurve.com";

/**
 * Query params that actually configure a card view/state.
 * Social & marketing tracking params (utm_*, fbclid, gclid, igshid, ref, si, etc.) are ignored
 * so visitors arriving from Facebook, X, LinkedIn, or newsletters still experience auto-slide.
 */
const MEANINGFUL_VIEW_PARAMS = new Set([
  "t",
  "pin",
  "w",
  "m",
  "p",
  "r",
  "off",
  "h",
  "hl",
  "ph",
  "ha",
  "th",
  "sc",
  "cr",
  "og",
  "rf",
  "take",
  "embed",
  "mode",
]);

export function hasMeaningfulViewParams(search: string): boolean {
  if (!search || search === "?") return false;
  const params = new URLSearchParams(search);
  for (const [key, val] of params.entries()) {
    if (!val) continue;
    if (MEANINGFUL_VIEW_PARAMS.has(key.toLowerCase())) {
      return true;
    }
  }
  return false;
}

export interface DecodedUrlView {
  presetId?: StoryPresetId;
  trendIds?: string[];
  pinnedTrendIds?: string[];
  timeWindow?: TimeWindowId;
  yMode?: AxisMode;
  p?: number;
  yRatio?: number;
  yOffsets?: Record<string, number>;
  hook?: string;
  headline?: string;
  personalHeadline?: boolean;
  headlineAuthor?: string;
  theme?: StoryTheme;
  scaleMode?: "linear" | "log";
  showCredit?: boolean;
  ogHash?: string;
  remixedFrom?: string;
}

const VALID_WINDOWS = new Set<TimeWindowId>([
  "full",
  "holocene",
  "modern",
  "century",
]);

function decodeModeParam(raw: string | null): AxisMode | undefined {
  if (!raw) return undefined;
  const v = raw.toLowerCase();
  if (v === "multi" || v === "real") return "multi";
  if (v === "relative" || v === "growth") return "relative";
  if (v === "normalized" || v === "shape") return "normalized";
  return undefined;
}

function encodeModeParam(mode: AxisMode): string {
  if (mode === "relative") return "growth";
  if (mode === "normalized") return "shape";
  return "real";
}

function parseOffsets(raw: string | null): Record<string, number> | undefined {
  if (!raw) return undefined;
  const out: Record<string, number> = {};
  for (const part of raw.split(",")) {
    const [k, v] = part.split(":");
    const n = Number(v);
    if (k && Number.isFinite(n) && n !== 0) {
      out[k.trim()] = Math.max(-12, Math.min(12, Math.round(n)));
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function serializeOffsets(offsets?: Record<string, number>): string {
  if (!offsets) return "";
  return Object.entries(offsets)
    .filter(([, v]) => Number.isFinite(v) && Math.round(v) !== 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}:${Math.round(v)}`)
    .join(",");
}

/**
 * Parses URL pathname + search params (supporting `/s/<preset>`, `/?s=<preset>`,
 * and custom `?t=...&w=...&m=...&p=...&off=...&h=...` links).
 */
export function decodeViewFromUrl(
  pathname: string,
  search: string
): DecodedUrlView | null {
  const params = new URLSearchParams(search);
  const pathMatch = pathname.match(/^\/s\/([a-z0-9_-]+)\/?$/i);
  const slugFromPath = pathMatch ? pathMatch[1].toLowerCase() : null;
  const slugFromParam = params.get("s")?.toLowerCase() ?? null;
  const candidatePreset = getStoryPresetById(slugFromPath || slugFromParam);

  const rawTrends = params.get("t");
  const trendIds = rawTrends
    ? rawTrends
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined;

  const rawPinned = params.get("pin");
  const pinnedTrendIds = rawPinned
    ? rawPinned
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : undefined;

  const rawWin = params.get("w") as TimeWindowId | null;
  const timeWindow =
    rawWin && VALID_WINDOWS.has(rawWin) ? rawWin : undefined;

  const yMode = decodeModeParam(params.get("m"));

  const rawP = params.get("p");
  const pNum = rawP !== null ? Number(rawP) : NaN;
  const p =
    Number.isFinite(pNum) && pNum >= 0.25 && pNum <= 1.0
      ? Number(pNum.toFixed(2))
      : undefined;

  const rawRatio = params.get("r");
  const rNum = rawRatio !== null ? Number(rawRatio) : NaN;
  const yRatio =
    Number.isFinite(rNum) && rNum >= 1.0 && rNum <= 3.5
      ? Number(rNum.toFixed(2))
      : undefined;

  const yOffsets = parseOffsets(params.get("off"));
  const rawH = params.get("h")?.trim().slice(0, 140) || undefined;
  const rawHl = params.get("hl")?.trim().slice(0, 140) || undefined;
  const mergedHeadline = rawH || rawHl;
  const hook = mergedHeadline;
  const headline = mergedHeadline;
  const personalHeadline = params.get("ph") === "1" ? true : undefined;
  const rawHa = params.get("ha")?.trim().slice(0, 48) || undefined;
  const headlineAuthor = rawHa;
  const rawTheme = params.get("th");
  const theme: StoryTheme | undefined =
    rawTheme === "light" || rawTheme === "dark" ? rawTheme : undefined;
  const rawScale = params.get("sc");
  const scaleMode: "linear" | "log" | undefined =
    rawScale === "linear" || rawScale === "log" ? rawScale : undefined;
  const showCredit =
    params.get("cr") === "0" ? false : params.get("cr") === "1" ? true : undefined;
  const ogHash =
    params.get("og")?.trim() ||
    (slugFromPath && !candidatePreset ? slugFromPath : undefined);
  const rawRf = params.get("rf")?.trim().toLowerCase() || "";
  const remixedFrom = /^[a-z0-9_-]{2,40}$/i.test(rawRf) ? rawRf : undefined;

  if (
    !candidatePreset &&
    !trendIds &&
    !timeWindow &&
    !yMode &&
    p === undefined &&
    !hook &&
    !headline &&
    !scaleMode
  ) {
    return null;
  }

  return {
    presetId: candidatePreset?.id,
    trendIds,
    pinnedTrendIds,
    timeWindow,
    yMode,
    p,
    yRatio,
    yOffsets,
    hook,
    headline,
    personalHeadline,
    headlineAuthor,
    theme,
    scaleMode,
    showCredit,
    ogHash,
    remixedFrom,
  };
}

/**
 * Encodes a Story into compact query parameters for `history.replaceState` and share links.
 */
export function encodeStoryQuery(story: Story): string {
  const params = new URLSearchParams();

  if (
    story.presetId &&
    story.theme === "light" &&
    story.showCredit &&
    !story.remixedFrom
  ) {
    params.set("s", story.presetId);
    return `?${params.toString()}`;
  }

  if (story.trendIds.length > 0) {
    params.set("t", story.trendIds.join(","));
  }
  if (story.pinnedTrendIds.length > 0) {
    params.set("pin", story.pinnedTrendIds.join(","));
  }
  if (story.timeWindow !== "full") {
    params.set("w", story.timeWindow);
  }
  if (story.yMode !== "multi") {
    params.set("m", encodeModeParam(story.yMode));
  }
  if (Math.abs(story.p - 0.55) >= 0.015) {
    params.set("p", story.p.toFixed(2));
  }
  if (Math.abs(story.yRatio - 1.0) >= 0.03) {
    params.set("r", story.yRatio.toFixed(2));
  }
  const offStr = serializeOffsets(story.yOffsets);
  if (offStr) {
    params.set("off", offStr);
  }
  if (story.theme === "dark") {
    params.set("th", "dark");
  }
  if (story.scaleMode === "linear" || story.scaleMode === "log") {
    params.set("sc", story.scaleMode);
  }
  if (!story.showCredit) {
    params.set("cr", "0");
  }
  if (story.remixedFrom) {
    params.set("rf", story.remixedFrom);
    const singleHeadline = (story.headline || story.hook || "").trim();
    if (singleHeadline) {
      params.set("h", singleHeadline.slice(0, 140));
    }
  }
  if (story.personalHeadline) {
    params.set("ph", "1");
    if (story.headlineAuthor && story.headlineAuthor.trim()) {
      params.set("ha", story.headlineAuthor.trim().slice(0, 48));
    }
  }

  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

/**
 * WP14.1: Encodes a Story into a real story path (`/s/<slug>` for presets,
 * `/s/<slug>?t=...` for custom curves) instead of legacy `/?s=`.
 * Preserves `?take=<id>` when staying on the same story.
 */
export function encodeStoryPath(
  story: Story,
  options?: { preserveTakeId?: string | null }
): string {
  const preserveTakeId = options?.preserveTakeId?.trim() || null;

  if (
    story.presetId &&
    story.theme === "light" &&
    story.showCredit &&
    !story.remixedFrom &&
    !story.scaleMode
  ) {
    const base = `/s/${encodeURIComponent(story.presetId)}`;
    return preserveTakeId ? `${base}?take=${encodeURIComponent(preserveTakeId)}` : base;
  }

  const slug = (
    story.remixedFrom || !story.showCredit
      ? story.id || "custom"
      : story.presetId || story.id || "custom"
  )
    .trim()
    .toLowerCase();
  const params = new URLSearchParams(encodeStoryQuery(story).replace(/^\?/, ""));
  params.delete("s");
  if (preserveTakeId) {
    params.set("take", preserveTakeId);
  }
  const qs = params.toString();
  return `/s/${encodeURIComponent(slug)}${qs ? `?${qs}` : ""}`;
}

/**
 * WP14.1: Rewrites legacy `/?s=<slug>` URLs to `/s/<slug>` while preserving remaining params
 * (such as `?take=<id>` or UTM params). Returns `null` if no rewrite is needed.
 */
export function rewriteLegacyStoryQuery(
  pathname: string,
  search: string
): string | null {
  if (pathname !== "/" && pathname !== "") return null;
  const params = new URLSearchParams(search);
  const legacySlug = params.get("s")?.trim().toLowerCase();
  if (!legacySlug) return null;
  const preset = getStoryPresetById(legacySlug);
  if (!preset) return null;
  params.delete("s");
  const rest = params.toString();
  return `/s/${encodeURIComponent(preset.id)}${rest ? `?${rest}` : ""}`;
}

/**
 * Builds the public per-story share URL (`/s/<preset>` or `/s/<hash>?...`)
 * with optional UTM parameters for attribution.
 */
export function buildStoryShareUrl(
  story: Story,
  options: {
    platform?: SharePlatform;
    includeCustomText?: boolean;
    ogHash?: string;
    includeUtm?: boolean;
    utmSource?: string;
    utmMedium?: string;
  } = {}
): string {
  const {
    platform,
    includeCustomText = false,
    ogHash,
    includeUtm = true,
    utmSource,
    utmMedium,
  } = options;

  const resolvedSource = utmSource ?? platform;
  const resolvedMedium = utmMedium ?? "social";

  if (
    story.presetId &&
    story.theme === "light" &&
    story.showCredit &&
    !story.remixedFrom
  ) {
    const base = `${APP_PUBLIC_URL}/s/${story.presetId}`;
    if (!includeUtm || !resolvedSource) return base;
    return `${base}?utm_source=${encodeURIComponent(resolvedSource)}&utm_medium=${encodeURIComponent(resolvedMedium)}`;
  }

  const slug = ogHash || story.id || "custom";
  const params = new URLSearchParams(encodeStoryQuery(story).replace(/^\?/, ""));
  if (includeCustomText) {
    const singleHeadline = (story.headline || story.hook || "").trim();
    if (singleHeadline) params.set("h", singleHeadline.slice(0, 140));
  }
  if (includeUtm && resolvedSource) {
    params.set("utm_source", resolvedSource);
    params.set("utm_medium", resolvedMedium);
  }
  const qs = params.toString();
  return `${APP_PUBLIC_URL}/s/${encodeURIComponent(slug)}${qs ? `?${qs}` : ""}`;
}

/**
 * P0: Builds the canonical rich-preview share URL for a specific take:
 * `/s/<slug>?take=<takeId>` (never `/?s=`), so WhatsApp, LinkedIn, and X
 * render the server-built preview with the take's quote and curve.
 */
export function buildTakeShareUrl(
  story: Story,
  takeId: string,
  origin: string = APP_PUBLIC_URL
): string {
  const baseOrigin = origin.replace(/\/+$/, "");
  const slug = (story.presetId || story.id || "weapons").trim().toLowerCase();
  const params = new URLSearchParams();

  if (!story.presetId) {
    const customParams = new URLSearchParams(encodeStoryQuery(story).replace(/^\?/, ""));
    customParams.forEach((v, k) => params.set(k, v));
  }
  params.set("take", takeId.trim());
  return `${baseOrigin}/s/${encodeURIComponent(slug)}?${params.toString()}`;
}

/**
 * Generates a responsive iframe embed snippet for Substack, Notion, blogs, and articles.
 */
export function buildStoryEmbedCode(story: Story): string {
  const rawQuery = encodeStoryQuery(story).replace(/^\?/, "");
  const params = new URLSearchParams(rawQuery);
  params.set("embed", "1");
  const src = `${APP_PUBLIC_URL}/?${params.toString()}`;
  const safeTitle = (story.hook || "Humanity Curve interactive chart").replace(
    /"/g,
    "&quot;"
  );
  return `<iframe src="${src}" title="${safeTitle}" width="100%" height="620" style="border:0;border-radius:16px;overflow:hidden;background:#070C18;" loading="lazy"></iframe>`;
}
