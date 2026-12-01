import { MAX_YBP, yearsSinceYear } from "../data/builtinTrends";
import type {
  AxisMode,
  ChartLayout,
  RenderedPoint,
  Story,
  StoryKeyMoment,
  Trend,
} from "../types/trend";
import {
  formatCompactEndpoint,
  formatRelativeMultiplierTick,
  formatTickNumber,
  formatTickPower,
  formatValueHuman,
  isPercentageUnit,
} from "./formatters";

export type ScaleAxisKind = "log" | "linear";
export type ScaleOverride = "auto" | "log" | "linear";

export interface ChartScaleProfile {
  xAxisKind: ScaleAxisKind;
  yAxisKind: ScaleAxisKind;
  autoYAxisKind: ScaleAxisKind;
  canToggleYScale: boolean;
  /** For linear calendar X-axis: oldest visible calendar year (e.g. 1950 for Plastic) */
  linearStartYear: number;
  linearStartYbp: number;
  /** Calm human-readable signifier shown directly on the chart (e.g. "Log scale (×10) · Linear years") */
  badgeText: string;
  yAxisLabel: string;
  xAxisLabel: string;
}

export const MAX_PINNED_RAILS = 3;

export interface LogBounds {
  min: number;
  max: number;
  span: number;
  base: number;
}

export interface GridLineTick {
  y: number;
  label: string;
  stroke: string;
  strokeWidth: number;
  dashArray?: string;
  labelColor: string;
  bold?: boolean;
}

export interface LeftAxisRail {
  trendId: string;
  trendName: string;
  shortUnit: string;
  color: string;
  axisX: number;
  railTopY: number;
  railBottomY: number;
  isPrimary: boolean;
  ticks: Array<{ y: number; label: string }>;
}

export interface EndpointBadge {
  trend: Trend;
  rawY: number;
  labelY: number;
  text: string;
  color: string;
}

export interface XAxisTickLayout {
  ybp: number;
  label: string;
  tx: number;
  lx: number;
  ly: number;
  staggered: boolean;
  isHighlight: boolean;
}

export interface ChartCallout {
  id: string;
  trendId: string;
  pointIndex: number;
  px: number;
  py: number;
  boxX: number;
  boxY: number;
  boxW: number;
  boxH: number;
  label: string;
  color: string;
}

export interface ComputedChartScales {
  yMapByTrend: Map<string, (val: number) => number>;
  gridLines: GridLineTick[];
  /** Subtle logarithmic minor gridline Y coordinates (2×, 3×, 5× inside each decade) */
  minorGridYs: number[];
  yAxisKind: ScaleAxisKind;
  leftRails: LeftAxisRail[];
  sharedAxisTitle: { text: string; color: string } | null;
  sharedAxisTicks: GridLineTick[];
}

export function getRawXTicksForWindow(
  maxYbp: number
): ReadonlyArray<{ ybp: number; label: string }> {
  const y1945 = yearsSinceYear(1945);
  const y1961 = yearsSinceYear(1961);

  if (maxYbp >= 100_000) {
    return [
      { ybp: MAX_YBP, label: "2M ya" },
      { ybp: 100_000, label: "100k ya" },
      { ybp: 10_000, label: "10k ya" },
      { ybp: 1_000, label: "1k ya" },
      { ybp: 100, label: "100 ya" },
      { ybp: y1945, label: "1945" },
      { ybp: y1961, label: "1961" },
      { ybp: 1, label: "Present" },
    ];
  }

  if (maxYbp >= 5_000) {
    return [
      { ybp: 10_000, label: "10k ya" },
      { ybp: 3_000, label: "3k ya" },
      { ybp: 1_000, label: "1k ya" },
      { ybp: 300, label: "300 ya" },
      { ybp: 100, label: "100 ya" },
      { ybp: y1945, label: "1945" },
      { ybp: y1961, label: "1961" },
      { ybp: 1, label: "Present" },
    ];
  }

  if (maxYbp >= 150) {
    return [
      { ybp: yearsSinceYear(1800), label: "1800" },
      { ybp: yearsSinceYear(1850), label: "1850" },
      { ybp: yearsSinceYear(1900), label: "1900" },
      { ybp: y1945, label: "1945" },
      { ybp: y1961, label: "1961" },
      { ybp: yearsSinceYear(2000), label: "2000" },
      { ybp: 1, label: "Present" },
    ];
  }

  return [
    { ybp: yearsSinceYear(1900), label: "1900" },
    { ybp: yearsSinceYear(1925), label: "1925" },
    { ybp: y1945, label: "1945" },
    { ybp: y1961, label: "1961" },
    { ybp: yearsSinceYear(1980), label: "1980" },
    { ybp: yearsSinceYear(2000), label: "2000" },
    { ybp: 1, label: "Present" },
  ];
}

export function computeLayout(
  containerWidth: number,
  pinnedRailCount: number,
  showEndpointBadges = true,
  viewportHeight?: number
): ChartLayout {
  const safeW = Math.max(300, containerWidth || 820);
  const isMobile = safeW < 560;
  const clampedRails = Math.max(1, Math.min(MAX_PINNED_RAILS, pinnedRailCount));
  const railWidth = isMobile ? 42 : 66;
  const padLeft =
    clampedRails === 1
      ? isMobile
        ? 52
        : 78
      : (isMobile ? 8 : 14) + clampedRails * railWidth;
  const padRight = showEndpointBadges
    ? isMobile
      ? 72
      : 118
    : isMobile
      ? 16
      : 34;

  // Phase 17 Part I: Desktop chart fills at least 60% of the window height (~576px at 1440x900)
  const desktopHeight = viewportHeight
    ? Math.max(545, Math.min(680, Math.round(viewportHeight * 0.64)))
    : 560;

  return {
    width: safeW,
    height: isMobile ? 330 : desktopHeight,
    padLeft,
    padRight,
    padTop: isMobile ? 36 : 46,
    padBottom: isMobile ? 62 : 74,
    railWidth,
  };
}

/**
 * Reversed power-transformed log scale over [1, maxYbp]:
 * u = log10(ybp) / log10(maxYbp), x_norm = 1 - u^p
 * Values > maxYbp project smoothly left of padLeft for SVG clipping.
 */
export function xScale(
  ybp: number,
  p: number,
  layout: ChartLayout,
  maxYbp: number = MAX_YBP
): number {
  const plotW = layout.width - layout.padLeft - layout.padRight;
  const safeMax = Math.max(2, maxYbp);
  const clamped = Math.max(1, Math.min(MAX_YBP, ybp));
  const u = Math.log10(clamped) / Math.log10(safeMax);
  const xNorm = 1 - Math.pow(u, p);
  return layout.padLeft + xNorm * plotW;
}

/**
 * Normal (linear) X-axis projection over [1, maxYbp] used for the before/after
 * "Normal chart vs. Humanity Curve" reveal. On a linear timeline, 99.99% of history
 * collapses before the last pixel.
 */
export function xScaleLinear(
  ybp: number,
  layout: ChartLayout,
  maxYbp: number = MAX_YBP
): number {
  const plotW = layout.width - layout.padLeft - layout.padRight;
  const safeMax = Math.max(1.15, maxYbp);
  const clamped = Math.max(1, Math.min(MAX_YBP, ybp));
  const xNorm = 1 - (clamped - 1) / (safeMax - 1);
  return layout.padLeft + xNorm * plotW;
}

/**
 * Normal (linear) Y-axis projection over [0, max(trend)] so visitors see how
 * exponential breakthroughs flatten every earlier historical era to a flat zero line.
 */
export function yScaleLinear(
  val: number,
  trend: Trend,
  layout: ChartLayout
): number {
  const plotTop = layout.padTop;
  const plotBottom = layout.height - layout.padBottom;
  const plotH = plotBottom - plotTop;
  let maxV = 1e-12;
  for (const pt of trend.points) {
    if (pt.value > maxV) maxV = pt.value;
  }
  const frac = Math.max(0, Math.min(1, val / maxV));
  return plotBottom - frac * plotH;
}

/**
 * Smart Auto-Scale resolver: automatically chooses optimal X-axis (Linear calendar years
 * for modern <= 300-year spans vs. Log-time for deep history) and Y-axis (Linear for
 * single curves spanning < 15× vs. tight Log for >= 15× or multi-curve comparisons),
 * plus a calm editorial scale signifier shown directly on the chart.
 */
export function resolveSmartScaleProfile(params: {
  activeTrends: readonly Trend[];
  maxYbp: number;
  yMode: AxisMode;
  scaleOverride?: ScaleOverride;
}): ChartScaleProfile {
  const { activeTrends, maxYbp, yMode, scaleOverride = "auto" } = params;
  const currentYear = new Date().getFullYear();

  // Determine actual oldest visible data point across active curves
  let oldestDataYbp = 1;
  for (const t of activeTrends) {
    for (const pt of t.points) {
      if (pt.yearsBeforePresent <= maxYbp * 1.08 && pt.yearsBeforePresent > oldestDataYbp) {
        oldestDataYbp = pt.yearsBeforePresent;
      }
    }
  }
  if (oldestDataYbp <= 1) oldestDataYbp = maxYbp;

  // Rule 1: Linear calendar X-axis for modern windows (<= 300 years), Log-time for deep history
  const xAxisKind: ScaleAxisKind =
    maxYbp <= 300 || oldestDataYbp <= 300 ? "linear" : "log";

  const isSubYearSpan = oldestDataYbp <= 5;
  const windowStartYear = Math.round(currentYear - maxYbp);
  const rawOldestYear = Math.round(currentYear - oldestDataYbp);
  const rawSpanYears = Math.max(10, currentYear - rawOldestYear);
  const snapStep = rawSpanYears <= 35 ? 5 : 10;
  const snappedOldestYear = Math.floor(rawOldestYear / snapStep) * snapStep;
  // Tight-fit linear start year (e.g. Plastic -> 1950, Compute -> 1890, Child Survival -> 1800)
  // For sub-year AI-era spans (<= 5 yr), fit tightly to actual oldestDataYbp (no forced 10-yr pad)
  const linearStartYear = isSubYearSpan
    ? Math.floor(currentYear - (oldestDataYbp - 1))
    : Math.max(windowStartYear, Math.min(currentYear - 10, snappedOldestYear));
  const linearStartYbp = isSubYearSpan
    ? Math.max(1.25, oldestDataYbp)
    : Math.max(2, yearsSinceYear(linearStartYear));

  // Rule 2: Linear Y-axis for single-curve small-range metrics (< 15×), Log for >= 15× or multi-curve
  const canToggleYScale = yMode === "multi" && activeTrends.length === 1;
  let autoYAxisKind: ScaleAxisKind = "log";
  if (canToggleYScale && activeTrends[0].points.length >= 2) {
    const vals = activeTrends[0].points.map((pt) => pt.value).filter((v) => v > 0);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const ratio = maxV / Math.max(1e-12, minV);
    if (ratio < 15) {
      autoYAxisKind = "linear";
    }
  }

  const yAxisKind: ScaleAxisKind =
    canToggleYScale && (scaleOverride === "linear" || scaleOverride === "log")
      ? scaleOverride
      : autoYAxisKind;

  const primaryUnit = activeTrends[0]?.shortUnit?.trim() || "";
  const unitSuffix = primaryUnit && primaryUnit.length <= 5 ? ` (${primaryUnit})` : "";
  const yAxisLabel =
    yMode === "normalized"
      ? "Normalized (0–100%)"
      : yMode === "relative"
        ? "Log growth (×10)"
        : yAxisKind === "linear"
          ? `Linear scale${unitSuffix}`
          : "Log scale (×10)";
  const xAxisLabel =
    xAxisKind === "linear"
      ? isSubYearSpan
        ? "Linear months"
        : "Linear years"
      : "Log time";

  return {
    xAxisKind,
    yAxisKind,
    autoYAxisKind,
    canToggleYScale,
    linearStartYear,
    linearStartYbp,
    badgeText: `${yAxisLabel} · ${xAxisLabel}`,
    yAxisLabel,
    xAxisLabel,
  };
}

/**
 * Unified X-axis projection supporting both Linear calendar years (for modern <= 300yr charts)
 * and compressed Log-time (for deep historical charts).
 */
export function xScaleSmart(
  ybp: number,
  p: number,
  layout: ChartLayout,
  maxYbp: number,
  profile?: Pick<ChartScaleProfile, "xAxisKind" | "linearStartYbp"> | null
): number {
  if (profile && profile.xAxisKind === "linear") {
    return xScaleLinear(ybp, layout, profile.linearStartYbp);
  }
  return xScale(ybp, p, layout, maxYbp);
}

export function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function computeLogBounds(trend: Trend): LogBounds {
  const logs = trend.points.map((pt) => Math.log10(Math.max(1e-12, pt.value)));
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
    base: logs[0],
  };
}

/**
 * Computes unified baseline-aligned OoM bounds across all active trends so:
 * - Every curve shares the same baseline pixel height at its earliest milestone
 * - 1 vertical decade === identical pixel height across ALL curves & ALL pinned left rails (at yRatio = 1.0)
 * - No active curve ever clips off the top or bottom of the chart
 */
export function computeUnifiedMultiScaleBounds(activeTrends: Trend[]): {
  minOom: number;
  maxOom: number;
  span: number;
  baseFrac: number;
} {
  let minDelta = 0;
  let maxDelta = 1;
  for (const t of activeTrends) {
    const baseL = Math.log10(Math.max(1e-12, t.points[0].value));
    for (const pt of t.points) {
      const delta = Math.log10(Math.max(1e-12, pt.value)) - baseL;
      if (delta < minDelta) minDelta = delta;
      if (delta > maxDelta) maxDelta = delta;
    }
  }
  const minOom = Math.floor(minDelta) - 1;
  const maxOom = Math.ceil(maxDelta) + (Math.ceil(maxDelta) - maxDelta < 0.25 ? 1 : 0);
  const span = Math.max(2, maxOom - minOom);
  const baseFrac = (0 - minOom) / span;
  return { minOom, maxOom, span, baseFrac };
}

function computeNiceLinearAxis(
  minVal: number,
  maxVal: number,
  isPct: boolean
): { min: number; max: number; ticks: number[] } {
  const safeMax = Math.max(1e-9, maxVal);
  const anchorZero = minVal / safeMax <= 0.48 || minVal <= 0;
  const rawMin = anchorZero ? 0 : Math.max(0, minVal * 0.85);
  const rawMax = isPct ? Math.min(100, safeMax * 1.1) : safeMax * 1.1;
  const rawSpan = Math.max(1e-9, rawMax - rawMin);

  const roughStep = rawSpan / 4.5;
  const mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const norm = roughStep / mag;
  const niceNorm = norm <= 1.2 ? 1 : norm <= 2.2 ? 2 : norm <= 2.8 ? 2.5 : norm <= 5.5 ? 5 : 10;
  const step = niceNorm * mag;

  const niceMin = anchorZero ? 0 : Math.floor(rawMin / step) * step;
  let niceMax = Math.ceil(rawMax / step) * step;
  if (isPct && niceMax > 100) {
    niceMax = 100;
  }
  if (niceMax <= niceMin) niceMax = niceMin + step;

  const ticks: number[] = [];
  for (let v = niceMin; v <= niceMax + step * 0.01; v += step) {
    const rounded = Math.abs(v) < 1e-10 ? 0 : Number(v.toPrecision(6));
    if (isPct && rounded > 100) break;
    ticks.push(rounded);
    if (ticks.length > 8) break;
  }
  return { min: niceMin, max: niceMax, ticks };
}

function buildCompactLogTickValues(minL: number, maxL: number, isPct: boolean): number[] {
  const span = maxL - minL;
  const startExp = Math.floor(minL);
  const endExp = Math.ceil(maxL);
  const mults = span <= 2.2 ? [1, 2, 5] : span <= 3.3 ? [1, 5] : [1];
  const vals: number[] = [];
  for (let e = startExp; e <= endExp; e++) {
    for (const m of mults) {
      const v = m * Math.pow(10, e);
      const lv = Math.log10(v);
      if (lv < minL - 0.02 || lv > maxL + 0.02) continue;
      if (isPct && v > 100.001) continue;
      vals.push(v);
    }
  }
  return vals;
}

/**
 * Linearly interpolates the rendered Y coordinate along a sorted series polyline at `targetX`.
 * Used by both SVG (`LogChartSVG`) and Canvas (`storyCardRenderer`) so the live drawing year pill
 * tracks the actual moving tip `(tipX, tipY)` instead of sitting pinned at the top-left corner (#7).
 */
export function interpolateCurveYAtX(
  pts: ReadonlyArray<{ x: number; y: number }>,
  targetX: number
): number | null {
  if (pts.length === 0) return null;
  if (pts.length === 1) return pts[0].y;
  if (targetX <= pts[0].x) return pts[0].y;
  if (targetX >= pts[pts.length - 1].x) return pts[pts.length - 1].y;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    if (targetX >= a.x && targetX <= b.x) {
      const dx = b.x - a.x;
      if (Math.abs(dx) < 1e-6) return b.y;
      const t = (targetX - a.x) / dx;
      return a.y + (b.y - a.y) * t;
    }
  }
  return pts[pts.length - 1].y;
}

/**
 * Plain-language unit header displayed next to the top of the Y-axis from 0.4s onward (#8),
 * so readers immediately know what the chart measures before the legend fades in at 4.0s.
 * Contains zero scale jargon (never prints "Log scale", "Orders of Magnitude", etc.).
 */
export function formatPrimaryYAxisUnit(
  activeTrends: readonly Trend[],
  yMode: AxisMode
): string | null {
  if (activeTrends.length === 0) return null;
  if (yMode === "relative") {
    const allFalling = activeTrends.every((t) => {
      const first = t.points[0]?.value ?? 1;
      const last = t.points[t.points.length - 1]?.value ?? 1;
      return last < first;
    });
    return allFalling ? "Change from start (÷)" : "Change from start (×)";
  }
  if (yMode === "normalized") return "Relative share (%)";
  const primary = activeTrends[0];
  const raw = (primary.unit || primary.shortUnit || "").trim();
  if (!raw) return null;
  // Keep concise and plain-language for the top of the Y-axis
  if (/deaths\s+per\s+100,?000/i.test(raw)) return "deaths / 100k";
  if (/percent|%/i.test(raw)) return "%";
  if (/joules/i.test(raw)) return "Joules";
  if (/km\/h/i.test(raw)) return "km/h";
  if (/dollars?\s+per\s+watt|\$\/w/i.test(raw)) return "$ / Watt";
  if (/usd|dollars?/i.test(raw) && /capita|person/i.test(raw)) return "USD / person";
  if (/bytes/i.test(raw)) return "bytes";
  if (/tonnes|tons/i.test(raw) && /co2/i.test(raw)) return "tonnes CO₂";
  return raw.length > 22 ? (primary.shortUnit || raw.slice(0, 22)).trim() : raw;
}

export function computeYScales(params: {
  activeTrends: Trend[];
  yMode: AxisMode;
  pinnedTrendIds: string[];
  yRatio: number;
  layout: ChartLayout;
  yOffsets?: Record<string, number>;
  theme?: "dark" | "light";
  yAxisKind?: ScaleAxisKind;
  /** Optional dynamic Y-axis ceiling for "Scale Shock" auto-zooming animations */
  overrideYMax?: number | null;
}): ComputedChartScales {
  const {
    activeTrends,
    yMode,
    pinnedTrendIds,
    yRatio,
    layout,
    yOffsets = {},
    theme = "dark",
    yAxisKind: requestedYAxisKind,
    overrideYMax = null,
  } = params;
  const gridStroke = theme === "light" ? "#e2e8f0" : "#1E293B";
  const gridBaseStroke = theme === "light" ? "#cbd5e1" : "#334155";
  const sharedTickColor = theme === "light" ? "#475569" : "#94A3B8";
  const sharedBoldColor = theme === "light" ? "#0f172a" : "#F8FAFC";
  const sharedTitleColor = theme === "light" ? "#0f172a" : "#CBD5E1";
  const plotTop = layout.padTop;
  const plotBottom = layout.height - layout.padBottom;
  const plotH = plotBottom - plotTop;

  const yMapByTrend = new Map<string, (val: number) => number>();
  const gridLines: GridLineTick[] = [];
  const minorGridYs: number[] = [];
  const leftRails: LeftAxisRail[] = [];
  const sharedAxisTicks: GridLineTick[] = [];
  let sharedAxisTitle: { text: string; color: string } | null = null;
  let resolvedYAxisKind: ScaleAxisKind = "log";

  if (activeTrends.length === 0) {
    return {
      yMapByTrend,
      gridLines,
      minorGridYs,
      yAxisKind: resolvedYAxisKind,
      leftRails,
      sharedAxisTitle,
      sharedAxisTicks,
    };
  }

  // Smart Auto-Scale single-curve branch: supports clean Linear Y-axis OR tight Log Y-axis
  // (never prints impossible 1000% ticks, never bloats bounds by a full extra decade)
  if (yMode === "multi" && activeTrends.length === 1) {
    const trend = activeTrends[0];
    const isPct = isPercentageUnit(trend.shortUnit, trend.unit);
    const vals = trend.points.map((pt) => pt.value).filter((v) => v > 0);
    const dataMin = vals.length > 0 ? Math.min(...vals) : 1;
    const rawDataMax = vals.length > 0 ? Math.max(...vals) : 10;
    const dataMax =
      typeof overrideYMax === "number" && overrideYMax > dataMin
        ? overrideYMax
        : rawDataMax;
    const ratio = rawDataMax / Math.max(1e-12, dataMin);

    resolvedYAxisKind =
      requestedYAxisKind ?? (ratio < 15 ? "linear" : "log");

    if (resolvedYAxisKind === "linear") {
      const lin = computeNiceLinearAxis(dataMin, dataMax, isPct);
      // Smooth continuous ceiling during Scale Shock animation instead of discrete jumps
      const effectiveMax =
        typeof overrideYMax === "number" && overrideYMax > dataMin
          ? isPct
            ? Math.min(100, overrideYMax)
            : overrideYMax
          : lin.max;
      const linSpan = Math.max(1e-9, effectiveMax - lin.min);
      const yFn = (val: number) => {
        const frac = (val - lin.min) / linSpan;
        return plotBottom - frac * plotH;
      };
      yMapByTrend.set(trend.id, yFn);

      const ticks: Array<{ y: number; label: string }> = [];
      let lastTickY = Infinity;
      for (const v of lin.ticks) {
        const y = yFn(v);
        if (y < plotTop - 4 || y > plotBottom + 4) continue;
        if (Math.abs(lastTickY - y) < 22) continue;
        lastTickY = y;
        const label = formatTickNumber(v, trend.shortUnit);
        ticks.push({ y, label });
        gridLines.push({
          y,
          label,
          stroke: v === lin.min ? gridBaseStroke : gridStroke,
          strokeWidth: 1,
          labelColor: trend.color,
        });
      }

      leftRails.push({
        trendId: trend.id,
        trendName: trend.name,
        shortUnit: trend.shortUnit,
        color: trend.color,
        axisX: layout.padLeft,
        railTopY: plotTop,
        railBottomY: plotBottom,
        isPrimary: true,
        ticks,
      });

      return {
        yMapByTrend,
        gridLines,
        minorGridYs,
        yAxisKind: "linear",
        leftRails,
        sharedAxisTitle,
        sharedAxisTicks,
      };
    }

    // Tight Log Y-axis for single curve
    const dataMinL = Math.log10(Math.max(1e-12, dataMin));
    const dataMaxL = Math.log10(Math.max(1e-12, dataMax));
    const rawSpan = Math.max(0.4, dataMaxL - dataMinL);

    let tMin: number;
    let tMax: number;
    if (typeof overrideYMax === "number" && overrideYMax > dataMin) {
      // Smooth continuous log ceiling for Scale Shock auto-zooming animation
      tMin = Math.floor(dataMinL);
      tMax = Math.max(tMin + 1, dataMaxL + 0.08);
    } else if (rawSpan <= 3.2) {
      // Snap tightly to 1-2-5 nice boundaries so curves fill 65-85% of height
      const snapDown = (l: number) => {
        const e = Math.floor(l);
        const f = l - e;
        if (f >= 0.72) return e + Math.log10(5);
        if (f >= 0.32) return e + Math.log10(2);
        return e;
      };
      const snapUp = (l: number) => {
        const e = Math.floor(l);
        const f = l - e;
        if (f <= 0.02) return e;
        if (f <= 0.28) return e + Math.log10(2);
        if (f <= 0.68) return e + Math.log10(5);
        return e + 1;
      };
      tMin = snapDown(dataMinL - 0.06);
      tMax = snapUp(dataMaxL + 0.06);
      if (tMax - tMin < 1.0) {
        tMin = Math.floor(dataMinL);
        tMax = Math.ceil(dataMaxL);
      }
    } else {
      tMin = Math.floor(dataMinL - 0.12);
      tMax = Math.ceil(dataMaxL + 0.12);
    }

    if (isPct) {
      tMax = Math.min(2, tMax); // Hard cap at 100% — never show 1000%!
      if (tMax <= tMin) tMin = tMax - 1;
    }

    const span = Math.max(1, tMax - tMin);
    const yFn = (val: number) => {
      const l = Math.log10(Math.max(1e-12, val));
      const frac = (l - tMin) / span;
      return plotBottom - frac * plotH;
    };
    yMapByTrend.set(trend.id, yFn);

    const ticks: Array<{ y: number; label: string }> = [];
    let lastTickY = Infinity;
    let lastGridY = Infinity;

    if (span <= 3.3) {
      const tickVals = buildCompactLogTickValues(tMin, tMax, isPct);
      for (const v of tickVals) {
        const y = yFn(v);
        if (y < plotTop - 4 || y > plotBottom + 4) continue;
        const label = formatTickNumber(v, trend.shortUnit);
        if (Math.abs(lastGridY - y) >= 20) {
          lastGridY = y;
          gridLines.push({
            y,
            label,
            stroke: Math.abs(Math.log10(v) - tMin) < 0.05 ? gridBaseStroke : gridStroke,
            strokeWidth: 1,
            labelColor: trend.color,
          });
        }
        if (Math.abs(lastTickY - y) >= 28) {
          lastTickY = y;
          ticks.push({ y, label });
        }
      }
    } else {
      const step = span <= 6 ? 1 : span <= 12 ? 2 : span <= 20 ? 3 : 4;
      const startExp = Math.ceil(tMin);
      const endExp = Math.floor(tMax);
      for (let e = startExp; e <= endExp; e++) {
        const isStepTick =
          step === 1 || Math.abs(e - startExp) % step === 0 || e === endExp;
        if (!isStepTick) continue;
        const y = yFn(Math.pow(10, e));
        if (y < plotTop - 4 || y > plotBottom + 4) continue;
        const label = formatTickPower(e, trend.shortUnit);
        if (Math.abs(lastGridY - y) >= 22) {
          lastGridY = y;
          gridLines.push({
            y,
            label,
            stroke: e === startExp ? gridBaseStroke : gridStroke,
            strokeWidth: 1,
            labelColor: trend.color,
          });
        }
        if (Math.abs(lastTickY - y) >= 26) {
          lastTickY = y;
          ticks.push({ y, label });
        }
      }
    }

    // Subtle logarithmic minor ticks (2×, 3×, 5×, 7×) so readers immediately recognize log spacing
    if (span <= 5.5) {
      for (let e = Math.floor(tMin); e <= Math.ceil(tMax); e++) {
        for (const m of [2, 3, 5, 7]) {
          const v = m * Math.pow(10, e);
          if (isPct && v > 100) continue;
          const y = yFn(v);
          if (y > plotTop + 4 && y < plotBottom - 4) {
            minorGridYs.push(y);
          }
        }
      }
    }

    leftRails.push({
      trendId: trend.id,
      trendName: trend.name,
      shortUnit: trend.shortUnit,
      color: trend.color,
      axisX: layout.padLeft,
      railTopY: plotTop,
      railBottomY: plotBottom,
      isPrimary: true,
      ticks,
    });

    return {
      yMapByTrend,
      gridLines,
      minorGridYs,
      yAxisKind: "log",
      leftRails,
      sharedAxisTitle,
      sharedAxisTicks,
    };
  }

  if (yMode === "multi") {
    const validPinned = pinnedTrendIds
      .map((id) => activeTrends.find((t) => t.id === id))
      .filter((t): t is Trend => Boolean(t))
      .slice(0, MAX_PINNED_RAILS);

    const effectivePinned =
      validPinned.length > 0 ? validPinned : [activeTrends[0]];
    const primaryTrend = effectivePinned[0];

    const unified = computeUnifiedMultiScaleBounds(activeTrends);
    const stretchRatio = Math.max(1.0, Math.min(3.5, yRatio));

    for (const trend of activeTrends) {
      const baseL = Math.log10(Math.max(1e-12, trend.points[0].value));
      const isPrimary = trend.id === primaryTrend.id;
      const span = isPrimary ? unified.span : unified.span / stretchRatio;
      const decadeShift = Number(yOffsets[trend.id] || 0);
      const tMin = baseL - unified.baseFrac * span - decadeShift;

      yMapByTrend.set(trend.id, (val: number) => {
        const l = Math.log10(Math.max(1e-12, val));
        const frac = (l - tMin) / span;
        return plotBottom - frac * plotH;
      });
    }

    // Build 1–3 stacked color-coded left rails (primary innermost at plotLeft, others step left)
    // Preserve exact 1:1 pixel-per-decade spacing, while clamping each rail's visible ticks
    // to its actual data range (+1 decade margin) so secondary rails never print e.g. 10^20 people.
    effectivePinned.forEach((trend, railIdx) => {
      const isPrimary = railIdx === 0;
      const axisX = layout.padLeft - railIdx * layout.railWidth;
      const trendLogs = trend.points.map((pt) =>
        Math.log10(Math.max(1e-12, pt.value))
      );
      const baseL = trendLogs[0];
      const dataMinL = Math.min(...trendLogs);
      const dataMaxL = Math.max(...trendLogs);

      const span = isPrimary ? unified.span : unified.span / stretchRatio;
      const decadeShift = Number(yOffsets[trend.id] || 0);
      const tMin = baseL - unified.baseFrac * span - decadeShift;
      const tMax = tMin + span;
      const yFn = yMapByTrend.get(trend.id)!;

      const step = span <= 6 ? 1 : span <= 12 ? 2 : 3;
      const ticks: Array<{ y: number; label: string }> = [];
      let lastTickY = Infinity;
      let lastGridY = Infinity;

      const fullStartExp = Math.ceil(tMin);
      const fullEndExp = Math.floor(tMax);
      const clampedStartExp = Math.max(fullStartExp, Math.floor(dataMinL) - 1);
      const clampedEndExp = Math.min(fullEndExp, Math.ceil(dataMaxL) + 1);

      for (let e = fullStartExp; e <= fullEndExp; e++) {
        const isStepTick =
          step === 1 || Math.abs(e - Math.round(baseL)) % step === 0;
        const isClampedEnd = e === clampedEndExp;
        if (!isStepTick && !isClampedEnd) continue;

        const y = yFn(Math.pow(10, e));
        if (y < plotTop - 4 || y > plotBottom + 4) continue;

        if (isPrimary && isStepTick && Math.abs(lastGridY - y) >= 24) {
          lastGridY = y;
          gridLines.push({
            y,
            label: formatTickPower(e, trend.shortUnit),
            stroke: e === fullStartExp ? gridBaseStroke : gridStroke,
            strokeWidth: 1,
            labelColor: trend.color,
          });
        }

        // Clamp visible rail ticks to the trend's real data span (+ ~1 decade margin)
        if (e < clampedStartExp || e > clampedEndExp) continue;
        // WP10: Maintain >= 28px center-to-center (~16px clear gap above 12px text) so powers like 10¹⁷/10¹⁸ never touch
        if (Math.abs(lastTickY - y) < 28) continue;
        lastTickY = y;

        const label = formatTickPower(e, trend.shortUnit);
        ticks.push({ y, label });
      }

      const highestTickY =
        ticks.length > 0 ? Math.min(...ticks.map((t) => t.y)) : plotTop;
      const railTopY = isPrimary
        ? plotTop
        : Math.max(plotTop, highestTickY - 6);

      leftRails.push({
        trendId: trend.id,
        trendName: trend.name,
        shortUnit: trend.shortUnit,
        color: trend.color,
        axisX,
        railTopY,
        railBottomY: plotBottom,
        isPrimary,
        ticks,
      });
    });
  } else if (yMode === "relative") {
    let minOom = 0;
    let maxOom = 0;
    for (const t of activeTrends) {
      const base = Math.max(1e-12, t.points[0].value);
      for (const pt of t.points) {
        const oom = Math.log10(Math.max(1e-12, pt.value) / base);
        if (oom < minOom) minOom = oom;
        if (oom > maxOom) maxOom = oom;
      }
    }
    const yMin = minOom < -0.05 ? Math.floor(minOom - 0.08) : 0;
    let yMax = maxOom > 0.05 ? Math.ceil(maxOom + 0.08) : 0;
    if (yMax - yMin < 1) {
      yMax = yMin + 1;
    }
    const ySpan = Math.max(1, yMax - yMin);

    for (const t of activeTrends) {
      const base = Math.max(1e-12, t.points[0].value);
      yMapByTrend.set(t.id, (val: number) => {
        const oom = Math.log10(Math.max(1e-12, val) / base);
        const frac = (oom - yMin) / ySpan;
        return plotBottom - frac * plotH;
      });
    }

    const step = ySpan <= 7 ? 1 : ySpan <= 14 ? 2 : 3;
    let lastY = Infinity;
    for (let o = yMin; o <= yMax; o++) {
      if (o !== 0 && o !== yMax && Math.abs(o) % step !== 0) continue;
      const frac = (o - yMin) / ySpan;
      const y = plotBottom - frac * plotH;
      if (Math.abs(lastY - y) < 20 && o !== 0) continue;
      lastY = y;

      const tick: GridLineTick = {
        y,
        label: formatRelativeMultiplierTick(o),
        stroke: o === 0 ? "#475569" : gridStroke,
        strokeWidth: o === 0 ? 1.3 : 1,
        dashArray: o === 0 ? "4,3" : undefined,
        labelColor: o === 0 ? sharedBoldColor : sharedTickColor,
        bold: o === 0,
      };
      gridLines.push(tick);
      sharedAxisTicks.push(tick);
    }

    // Phase 17 Part F: No Y-axis "Growth (+Orders of Magnitude)" jargon title
    sharedAxisTitle = null;
  } else {
    for (const t of activeTrends) {
      const logs = t.points.map((pt) => Math.log10(Math.max(1e-12, pt.value)));
      const minL = Math.min(...logs);
      const maxL = Math.max(...logs);
      const span = maxL - minL;
      yMapByTrend.set(t.id, (val: number) => {
        const l = Math.log10(Math.max(1e-12, val));
        const pct = span < 1e-6 ? 0.5 : (l - minL) / span;
        return plotBottom - pct * plotH;
      });
    }

    for (const pct of [0, 25, 50, 75, 100]) {
      const y = plotBottom - (pct / 100) * plotH;
      const tick: GridLineTick = {
        y,
        label: `${pct}%`,
        stroke: pct === 0 ? gridBaseStroke : gridStroke,
        strokeWidth: 1,
        labelColor: sharedTickColor,
      };
      gridLines.push(tick);
      sharedAxisTicks.push(tick);
    }

    sharedAxisTitle = {
      text: "Shape Comparison (0–100%)",
      color: sharedTitleColor,
    };
  }

  return {
    yMapByTrend,
    gridLines,
    minorGridYs,
    yAxisKind: resolvedYAxisKind,
    leftRails,
    sharedAxisTitle,
    sharedAxisTicks,
  };
}

/**
 * Computes right-edge endpoint value badges with vertical anti-collision spacing
 * so all active curves (even 4+ unpinned trends) show their Present-day scale clearly.
 */
export function computeEndpointBadges(
  activeTrends: Trend[],
  yMapByTrend: Map<string, (val: number) => number>,
  layout: ChartLayout,
  yMode: AxisMode
): EndpointBadge[] {
  if (activeTrends.length === 0) return [];
  const plotTop = layout.padTop + 10;
  const plotBottom = layout.height - layout.padBottom - 10;
  const minGap = 22;

  const isCompact = layout.width < 560;

  const raw: EndpointBadge[] = activeTrends.map((trend) => {
    const lastPt = trend.points[trend.points.length - 1];
    const firstPt = trend.points[0];
    const yFn = yMapByTrend.get(trend.id);
    const rawY = Math.max(
      plotTop,
      Math.min(plotBottom, yFn ? yFn(lastPt.value) : plotBottom)
    );

    let text: string;
    if (yMode === "relative") {
      const gain = Math.log10(
        Math.max(1e-12, lastPt.value) / Math.max(1e-12, firstPt.value)
      );
      text = isCompact
        ? `${gain >= 0 ? "+" : ""}${gain.toFixed(1)}`
        : `${gain >= 0 ? "+" : ""}${gain.toFixed(1)} OoM`;
    } else {
      text = isCompact
        ? formatCompactEndpoint(lastPt.value, trend.shortUnit)
        : formatValueHuman(lastPt.value, trend.shortUnit);
    }

    return {
      trend,
      rawY,
      labelY: rawY,
      text,
      color: trend.color,
    };
  });

  // Sort top-to-bottom and relax collisions
  raw.sort((a, b) => a.rawY - b.rawY);

  for (let i = 1; i < raw.length; i++) {
    if (raw[i].labelY - raw[i - 1].labelY < minGap) {
      raw[i].labelY = raw[i - 1].labelY + minGap;
    }
  }

  // Push upward if bottom badge overflowed plotBottom
  const overflow = raw[raw.length - 1].labelY - plotBottom;
  if (overflow > 0) {
    raw[raw.length - 1].labelY = plotBottom;
    for (let i = raw.length - 2; i >= 0; i--) {
      if (raw[i + 1].labelY - raw[i].labelY < minGap) {
        raw[i].labelY = Math.max(plotTop, raw[i + 1].labelY - minGap);
      }
    }
  }

  return raw;
}

const MINOR_NARROW_TICKS = new Set([
  "100k ya",
  "1k ya",
  "3k ya",
  "300 ya",
  "1850",
  "1925",
  "1980",
]);

function isFourDigitYear(label: string): boolean {
  return /^\d{4}$/.test(label);
}

export interface StoryKeyYear {
  label: string;
  year: number;
  ybp: number;
}

/**
 * WP7: Single canonical key-year finder shared by BOTH the live SVG chart
 * and the Canvas share-card renderer.
 * Finds the sharpest single-step logarithmic jump on the story's primary accent curve
 * within `maxYbp`, falling back to secondary curves only if the primary curve has no
 * calendar-year inflection in window.
 */
export function getStoryKeyYear(
  accentTrend: Trend | null | undefined,
  maxYbp: number,
  fallbackTrends: Trend[] = []
): StoryKeyYear | null {
  const findOnTrend = (trend: Trend): { keyYear: StoryKeyYear; jump: number } | null => {
    const pts = trend.points.filter((pt) => pt.yearsBeforePresent <= maxYbp * 1.001);
    let bestJump = 0;
    let best: StoryKeyYear | null = null;
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const cur = pts[i];
      const jump = Math.abs(
        Math.log10(Math.max(1e-12, cur.value) / Math.max(1e-12, prev.value))
      );
      if (jump > bestJump) {
        const yearMatch =
          cur.timeLabel.match(/\b(1[5-9]\d{2}|20[0-2]\d)\b/) ??
          cur.milestone.match(/\b(1[5-9]\d{2}|20[0-2]\d)\b/);
        if (yearMatch) {
          const year = Number(yearMatch[1]);
          bestJump = jump;
          best = {
            label: yearMatch[1],
            year,
            ybp: cur.yearsBeforePresent,
          };
        }
      }
    }
    return best && bestJump >= 0.15 ? { keyYear: best, jump: bestJump } : null;
  };

  if (accentTrend) {
    const primaryHit = findOnTrend(accentTrend);
    if (primaryHit) return primaryHit.keyYear;
  }

  let bestFallback: { keyYear: StoryKeyYear; jump: number } | null = null;
  for (const t of fallbackTrends) {
    const hit = findOnTrend(t);
    if (hit && (!bestFallback || hit.jump > bestFallback.jump)) {
      bestFallback = hit;
    }
  }
  return bestFallback?.keyYear ?? null;
}

export function computeXAxisTicks(
  p: number,
  layout: ChartLayout,
  isMobile: boolean,
  maxYbp: number = MAX_YBP,
  highlightYear?: string | null
): XAxisTickLayout[] {
  const plotLeft = layout.padLeft;
  const plotRight = layout.width - layout.padRight;
  const plotBottom = layout.height - layout.padBottom;
  const charW = isMobile ? 5.6 : 6.6;
  const gap = 16; // WP10: enforce >= 16px clear gap between adjacent X-axis tick labels
  const minYearMergeGap = isMobile ? 36 : 16;

  const isVeryNarrow = layout.width < 480;
  const rawTicks = getRawXTicksForWindow(maxYbp).filter(
    (tk) => !isVeryNarrow || !MINOR_NARROW_TICKS.has(tk.label)
  );

  // Project ticks and merge adjacent close 4-digit years (e.g. "1945" + "1961" -> "1945–61")
  // Never merge the leftmost window anchor (index 0, e.g. "1800").
  const projected: Array<{
    ybp: number;
    label: string;
    tx: number;
    isHighlight: boolean;
    isAnchor: boolean;
    isFirst: boolean;
  }> = [];

  const cleanHighlight = highlightYear ? highlightYear.trim() : "";

  for (let i = 0; i < rawTicks.length; i++) {
    const tk = rawTicks[i];
    const tx = xScale(tk.ybp, p, layout, maxYbp);
    const isHighlight = Boolean(cleanHighlight && tk.label === cleanHighlight);
    const isFirst = i === 0;
    const isAnchor = isFirst || tk.label === "Present" || isHighlight;

    const prev = projected[projected.length - 1];
    if (
      prev &&
      !prev.isFirst &&
      isFourDigitYear(prev.label) &&
      isFourDigitYear(tk.label) &&
      Math.abs(tx - prev.tx) < minYearMergeGap
    ) {
      const mergedLabel =
        prev.label.slice(0, 2) === tk.label.slice(0, 2)
          ? `${prev.label}–${tk.label.slice(2)}`
          : `${prev.label}–${tk.label}`;
      prev.label = mergedLabel;
      prev.tx = (prev.tx + tx) / 2;
      prev.ybp = (prev.ybp + tk.ybp) / 2;
      prev.isHighlight = prev.isHighlight || isHighlight;
      prev.isAnchor = true;
      continue;
    }

    projected.push({ ybp: tk.ybp, label: tk.label, tx, isHighlight, isAnchor, isFirst });
  }

  let row1Right = -Infinity;
  let row2Right = -Infinity;
  const result: XAxisTickLayout[] = [];

  for (const tk of projected) {
    const halfW = (tk.label.length * charW) / 2;
    const minCenter = plotLeft - 8 + halfW;
    const maxCenter = plotRight + 8 - halfW;
    let lx = Math.max(minCenter, Math.min(maxCenter, tk.tx));
    let ly = plotBottom + 18;
    let staggered = false;

    if (lx - halfW >= row1Right + gap) {
      row1Right = lx + halfW;
      result.push({
        ybp: tk.ybp,
        label: tk.label,
        tx: tk.tx,
        lx,
        ly,
        staggered,
        isHighlight: tk.isHighlight,
      });
    } else {
      ly = plotBottom + 33;
      staggered = true;
      const neededCenter = Math.max(lx, row2Right + gap + halfW);
      if (neededCenter <= maxCenter + 4) {
        lx = Math.min(maxCenter, neededCenter);
        row2Right = lx + halfW;
        result.push({
          ybp: tk.ybp,
          label: tk.label,
          tx: tk.tx,
          lx,
          ly,
          staggered,
          isHighlight: tk.isHighlight,
        });
      } else if (tk.isAnchor) {
        // Ensure final Present anchor never disappears: drop previous colliding non-anchor on row 2 if needed
        if (result.length > 0 && result[result.length - 1].staggered) {
          result.pop();
        }
        lx = maxCenter;
        row2Right = lx + halfW;
        result.push({
          ybp: tk.ybp,
          label: tk.label,
          tx: tk.tx,
          lx,
          ly,
          staggered,
          isHighlight: tk.isHighlight,
        });
      }
    }
  }

  return result;
}

export function findNearestRenderedPoint(
  mx: number,
  my: number,
  renderedPoints: RenderedPoint[]
): RenderedPoint | null {
  if (renderedPoints.length === 0) return null;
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

const LANDMARK_CALLOUT_MATCHERS: ReadonlyArray<{
  pattern: RegExp;
  shortLabel: string;
  priority: number;
}> = [
  { pattern: /tsar bomba/i, shortLabel: "Tsar Bomba (1961)", priority: 100 },
  { pattern: /fat man|atomic bomb/i, shortLabel: "Atomic Bomb (1945)", priority: 98 },
  { pattern: /grand slam/i, shortLabel: "WWII Bombs", priority: 60 },
  { pattern: /black powder|musket/i, shortLabel: "Gunpowder", priority: 74 },
  { pattern: /agricultural village|agricultural biomass|cattle & pig/i, shortLabel: "Agriculture", priority: 92 },
  { pattern: /gutenberg|printing press/i, shortLabel: "Printing Press", priority: 95 },
  { pattern: /steam|coal & steam|first \$1t/i, shortLabel: "Industrial Rev.", priority: 90 },
  { pattern: /voyager 1/i, shortLabel: "Voyager 1", priority: 96 },
  { pattern: /v-2.*k[aá]rm[aá]n|v-2 ballistic/i, shortLabel: "V-2 Rocket", priority: 86 },
  { pattern: /apollo 10/i, shortLabel: "Apollo 10", priority: 94 },
  { pattern: /vostok 1/i, shortLabel: "Spaceflight (1961)", priority: 88 },
  { pattern: /domesticated horse/i, shortLabel: "Horse", priority: 82 },
  { pattern: /white led/i, shortLabel: "White LED", priority: 92 },
  { pattern: /incandescent/i, shortLabel: "Electric Bulb", priority: 88 },
  { pattern: /zettabyte|datasphere/i, shortLabel: "Zettabyte Era", priority: 92 },
  { pattern: /digital surpasses/i, shortLabel: "Digital Age (2000)", priority: 86 },
  { pattern: /2 billion/i, shortLabel: "2B People", priority: 78 },
  { pattern: /controlled fire/i, shortLabel: "Fire", priority: 80 },
  { pattern: /hand-axe|club/i, shortLabel: "Stone Tools", priority: 68 },
];

function shortMilestoneLabel(milestone: string, isMobile: boolean): string {
  for (const m of LANDMARK_CALLOUT_MATCHERS) {
    if (m.pattern.test(milestone)) {
      return isMobile
        ? m.shortLabel.replace(/\s*\(\d{4}\)/, "")
        : m.shortLabel;
    }
  }
  const clean = milestone.replace(/\s*\([^)]*\)\s*/g, "").trim();
  const maxLen = isMobile ? 14 : 18;
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
}

function scoreLandmark(
  pt: RenderedPoint,
  seriesPts: RenderedPoint[]
): number {
  let score = 0;
  for (const m of LANDMARK_CALLOUT_MATCHERS) {
    if (m.pattern.test(pt.pt.milestone)) {
      score = Math.max(score, m.priority);
    }
  }
  // Reward sharp vertical inflection jumps (great for custom AI datasets too)
  if (pt.pointIndex > 0) {
    const prev = seriesPts[pt.pointIndex - 1];
    if (prev && prev.pt.value > 0) {
      const jump = Math.abs(
        Math.log10(Math.max(1e-12, pt.pt.value) / Math.max(1e-12, prev.pt.value))
      );
      score += Math.min(45, jump * 9);
    }
  }
  return score;
}

/**
 * Places 3–5 non-overlapping direct on-chart milestone callouts so static screenshots
 * and first-time viewers immediately see the historical turning points.
 */
export function computeChartCallouts(
  seriesPaths: ReadonlyArray<{ trend: Trend; pts: RenderedPoint[] }>,
  layout: ChartLayout,
  maxYbp: number,
  isMobile: boolean
): ChartCallout[] {
  const plotLeft = layout.padLeft;
  const plotRight = layout.width - layout.padRight;
  const plotTop = layout.padTop;
  const plotBottom = layout.height - layout.padBottom;
  const maxCount = isMobile ? 3 : 4;

  const candidates: Array<{
    rp: RenderedPoint;
    label: string;
    score: number;
  }> = [];

  for (const { pts } of seriesPaths) {
    for (const rp of pts) {
      // Skip endpoints (already labeled on right edge) and out-of-window points
      if (rp.pt.yearsBeforePresent > maxYbp * 1.001) continue;
      if (rp.pt.yearsBeforePresent <= 1.05) continue;
      if (rp.x < plotLeft + 14 || rp.x > plotRight - 22) continue;
      if (rp.y < plotTop + 8 || rp.y > plotBottom - 8) continue;

      const score = scoreLandmark(rp, pts);
      if (score >= 40) {
        candidates.push({
          rp,
          label: shortMilestoneLabel(rp.pt.milestone, isMobile),
          score,
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  const placed: ChartCallout[] = [];
  const usedLabels = new Set<string>();
  const charW = isMobile ? 5.2 : 5.8;
  const boxH = isMobile ? 16 : 18;

  const overlaps = (
    a: { x: number; y: number; w: number; h: number },
    b: { x: number; y: number; w: number; h: number }
  ) =>
    a.x < b.x + b.w + 6 &&
    a.x + a.w + 6 > b.x &&
    a.y < b.y + b.h + 5 &&
    a.y + a.h + 5 > b.y;

  for (const cand of candidates) {
    if (placed.length >= maxCount) break;
    if (usedLabels.has(cand.label)) continue;

    // Avoid crowding two callouts onto the exact same vertical slice
    if (
      placed.some(
        (p) => Math.abs(p.px - cand.rp.x) < 28 && Math.abs(p.py - cand.rp.y) < 34
      )
    ) {
      continue;
    }

    const boxW = Math.round(cand.label.length * charW + 12);
    const { x: px, y: py } = cand.rp;

    // On narrow mobile viewports, prefer placing cliff callouts into the open right space
    // instead of straddling the vertical cliff line.
    const offsets: Array<[number, number]> = isMobile
      ? [
          [10, -boxH / 2],
          [10, -boxH - 6],
          [10, 8],
          [-boxW - 10, -boxH - 6],
          [-boxW - 10, 8],
        ]
      : [
          [-boxW - 10, -boxH - 8], // top-left (great for 1945/1961 cliff points!)
          [10, -boxH - 8], // top-right
          [-boxW / 2, -boxH - 12], // directly above
          [10, 10], // bottom-right
          [-boxW - 10, 10], // bottom-left
        ];

    for (const [dx, dy] of offsets) {
      const boxX = Math.max(plotLeft + 4, Math.min(plotRight - boxW - 4, px + dx));
      const boxY = Math.max(plotTop + 4, Math.min(plotBottom - boxH - 4, py + dy));
      const rect = { x: boxX, y: boxY, w: boxW, h: boxH };

      // Ensure box does not sit right on top of its own marker dot or cross the vertical cliff stem
      const coversPoint =
        px >= boxX - 5 &&
        px <= boxX + boxW + 5 &&
        py >= boxY - 5 &&
        py <= boxY + boxH + 5;
      if (coversPoint) continue;

      const collidesExisting = placed.some((p) =>
        overlaps(rect, { x: p.boxX, y: p.boxY, w: p.boxW, h: p.boxH })
      );
      if (collidesExisting) continue;

      placed.push({
        id: `${cand.rp.trendId}:${cand.rp.pointIndex}`,
        trendId: cand.rp.trendId,
        pointIndex: cand.rp.pointIndex,
        px,
        py,
        boxX,
        boxY,
        boxW,
        boxH,
        label: cand.label,
        color: cand.rp.trend.color,
      });
      usedLabels.add(cand.label);
      break;
    }
  }

  return placed;
}

export interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CalmXAxisTick {
  label: string;
  x: number;
  accent?: boolean;
  anchor: "start" | "middle" | "end";
  box: RectBox;
}

/**
 * WP10: Computes the calm live-chart X-axis ticks (start, optional mid, canonical key year, Today)
 * and guarantees >= 16px clear horizontal gap between every pair of rendered tick bounding boxes.
 */
export function computeCalmXAxisTicks(params: {
  maxYbp: number;
  p: number;
  layout: ChartLayout;
  keyMomentTick: { label: string; ybp: number } | null;
  isMobile: boolean;
  scaleProfile?: Pick<
    ChartScaleProfile,
    "xAxisKind" | "linearStartYear" | "linearStartYbp"
  > | null;
}): CalmXAxisTick[] {
  const { maxYbp, p, layout, keyMomentTick, isMobile, scaleProfile } = params;
  const plotLeft = layout.padLeft;
  const plotRight = layout.width - layout.padRight;
  const plotBottom = layout.height - layout.padBottom;
  const charW = isMobile ? 6.2 : 6.8;
  const boxH = isMobile ? 12 : 14;
  const minClearGap = 16;

  const makeTick = (
    label: string,
    x: number,
    anchor: "start" | "middle" | "end",
    accent?: boolean
  ): CalmXAxisTick => {
    const w = Math.ceil(label.length * charW);
    const bx =
      anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
    return {
      label,
      x,
      accent,
      anchor,
      box: { x: bx, y: plotBottom + 8, w, h: boxH },
    };
  };

  const overlapsHoriz = (a: RectBox, b: RectBox) =>
    a.x < b.x + b.w + minClearGap && a.x + a.w + minClearGap > b.x;

  const tooCloseToKey = (cand: CalmXAxisTick, keyTick: CalmXAxisTick | null) =>
    keyTick !== null &&
    (Math.abs(cand.x - keyTick.x) < minClearGap || overlapsHoriz(cand.box, keyTick.box));

  // Linear calendar X-axis branch (modern <= 300-year spans): clean evenly spaced calendar or monthly ticks!
  if (scaleProfile && scaleProfile.xAxisKind === "linear") {
    const currentYear = new Date().getFullYear();
    const currentMonthIdx = new Date().getMonth(); // 0..11
    const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    // Sub-year monthly axis for short AI-era spans (e.g. Feb 2025 -> Nov 2026)
    if (scaleProfile.linearStartYbp <= 5) {
      const presentFrac = currentYear + currentMonthIdx / 12;
      const startFrac = presentFrac - (scaleProfile.linearStartYbp - 1);
      const formatMonthTick = (fracYr: number) => {
        const totalMonths = Math.round(fracYr * 12);
        const yr = Math.floor(totalMonths / 12);
        const mo = ((totalMonths % 12) + 12) % 12;
        return `${MONTH_NAMES[mo]} '${String(yr).slice(-2)}`;
      };
      const startTick = makeTick(formatMonthTick(startFrac), plotLeft, "start");
      const endTick = makeTick(formatMonthTick(presentFrac), plotRight, "end");
      const accepted: CalmXAxisTick[] = [startTick, endTick];

      // Priority 1: Canonical key moment tick (always highlighted; nearby ticks < 16px dropped)
      let acceptedKeyTick: CalmXAxisTick | null = null;
      if (keyMomentTick) {
        const kx = xScaleLinear(keyMomentTick.ybp, layout, scaleProfile.linearStartYbp);
        const keyCand = makeTick(keyMomentTick.label, kx, "middle", true);
        if (!accepted.some((t) => overlapsHoriz(keyCand.box, t.box))) {
          accepted.push(keyCand);
          acceptedKeyTick = keyCand;
        }
      }

      const totalSpanMonths = Math.max(4, Math.round((presentFrac - startFrac) * 12));
      const monthStep = totalSpanMonths <= 14 ? 3 : totalSpanMonths <= 28 ? 6 : 12;
      const startTotalMonths = Math.round(startFrac * 12);
      const endTotalMonths = Math.round(presentFrac * 12);
      for (let m = startTotalMonths + monthStep; m <= endTotalMonths - Math.max(2, monthStep * 0.45); m += monthStep) {
        const frac = m / 12;
        const ybp = Math.max(1, 1 + (presentFrac - frac));
        const x = xScaleLinear(ybp, layout, scaleProfile.linearStartYbp);
        const cand = makeTick(formatMonthTick(frac), x, "middle");
        if (tooCloseToKey(cand, acceptedKeyTick)) continue;
        if (!accepted.some((t) => overlapsHoriz(cand.box, t.box))) {
          accepted.push(cand);
        }
      }
      return accepted.sort((a, b) => a.x - b.x);
    }

    const startYear = scaleProfile.linearStartYear;
    const spanYears = Math.max(10, currentYear - startYear);
    const startTick = makeTick(String(startYear), plotLeft, "start");
    const endTick = makeTick("Today", plotRight, "end");
    const accepted: CalmXAxisTick[] = [startTick, endTick];

    // Priority 1: Canonical key year (always placed BEFORE regular calendar ticks; drops ticks < 16px away)
    let acceptedKeyTick: CalmXAxisTick | null = null;
    if (keyMomentTick) {
      const kx = xScaleLinear(
        keyMomentTick.ybp,
        layout,
        scaleProfile.linearStartYbp
      );
      const keyCand = makeTick(keyMomentTick.label, kx, "middle", true);
      // Drop startTick only if key year IS startYear; otherwise keep start/end and clamp key inside
      if (keyCand.label === startTick.label) {
        startTick.accent = true;
        acceptedKeyTick = startTick;
      } else if (!accepted.some((t) => overlapsHoriz(keyCand.box, t.box))) {
        accepted.push(keyCand);
        acceptedKeyTick = keyCand;
      } else {
        // Still highlight key year cleanly inside plot if end/start slightly crowded it on narrow 375px
        const clampedX = Math.max(
          startTick.box.x + startTick.box.w + minClearGap + keyCand.box.w / 2,
          Math.min(endTick.box.x - minClearGap - keyCand.box.w / 2, kx)
        );
        const adjusted = makeTick(keyMomentTick.label, clampedX, "middle", true);
        if (!accepted.some((t) => overlapsHoriz(adjusted.box, t.box))) {
          accepted.push(adjusted);
          acceptedKeyTick = adjusted;
        }
      }
    }

    // Pick a clean calendar interval that fits 3-5 intermediate ticks comfortably
    const candidateSteps =
      spanYears <= 35
        ? [5, 10]
        : spanYears <= 90
          ? [20, 25]
          : spanYears <= 160
            ? [30, 40, 50]
            : [50, 60, 75];
    const step = candidateSteps[0];

    const startOffsetYear = startYear + step;
    for (let yr = startOffsetYear; yr <= currentYear - step * 0.45; yr += step) {
      if (keyMomentTick && keyMomentTick.label === String(yr)) continue;
      const x = xScaleLinear(yearsSinceYear(yr), layout, scaleProfile.linearStartYbp);
      const cand = makeTick(String(yr), x, "middle", false);
      if (tooCloseToKey(cand, acceptedKeyTick)) continue;
      if (!accepted.some((t) => overlapsHoriz(cand.box, t.box))) {
        accepted.push(cand);
      }
    }

    return accepted.sort((a, b) => a.x - b.x);
  }

  const startLabel =
    maxYbp >= 1_000_000
      ? "2M ya"
      : maxYbp >= 9_000
        ? "10k ya"
        : maxYbp >= 180
          ? "1800"
          : "1900";

  const startTick = makeTick(startLabel, plotLeft, "start");
  const endTick = makeTick("Today", plotRight, "end");
  const accepted: CalmXAxisTick[] = [startTick, endTick];

  // Priority 1: Canonical key year (must never collide with start or Today; drops intermediate ticks < 16px away)
  let acceptedKeyTick: CalmXAxisTick | null = null;
  if (keyMomentTick) {
    const kx = xScale(keyMomentTick.ybp, p, layout, maxYbp);
    const cand = makeTick(keyMomentTick.label, kx, "middle", true);
    if (!accepted.some((t) => overlapsHoriz(cand.box, t.box))) {
      accepted.push(cand);
      acceptedKeyTick = cand;
    } else {
      const clampedX = Math.max(
        startTick.box.x + startTick.box.w + minClearGap + cand.box.w / 2,
        Math.min(endTick.box.x - minClearGap - cand.box.w / 2, kx)
      );
      const adjusted = makeTick(keyMomentTick.label, clampedX, "middle", true);
      if (!accepted.some((t) => overlapsHoriz(adjusted.box, t.box))) {
        accepted.push(adjusted);
        acceptedKeyTick = adjusted;
      }
    }
  }

  // Priority 2: Midpoint era ticks (dropped whenever within 16px of key year)
  const midCandidates: Array<{ label: string; ybp: number }> =
    maxYbp >= 1_000_000
      ? [
          { label: "10k ya", ybp: 10_000 },
          { label: "1k ya", ybp: 1_000 },
          { label: "1900", ybp: yearsSinceYear(1900) },
        ]
      : maxYbp >= 9_000
        ? [
            { label: "1k ya", ybp: 1_000 },
            { label: "1900", ybp: yearsSinceYear(1900) },
            { label: "1950", ybp: yearsSinceYear(1950) },
          ]
        : [];
  for (const midDef of midCandidates) {
    const mx = xScale(midDef.ybp, p, layout, maxYbp);
    const cand = makeTick(midDef.label, mx, "middle");
    if (tooCloseToKey(cand, acceptedKeyTick)) continue;
    if (!accepted.some((t) => overlapsHoriz(cand.box, t.box))) {
      accepted.push(cand);
      if (accepted.length >= 4) break;
    }
  }

  return accepted.sort((a, b) => a.x - b.x);
}

/**
 * WP10 + Falling-curve fix: Relaxes inline right-edge endpoint labels so two curves
 * ending near the same Y-height never collide (minimum 18px vertical separation),
 * AND places falling-curve endpoints cleanly in the right margin (`x = plotRight + 6`,
 * `anchor = "start"`) so labels like `8.5%` never cross the descending line.
 */
export function computeInlineEndpointLabels(params: {
  seriesPaths: ReadonlyArray<{ trend: Trend; pts: RenderedPoint[] }>;
  layout: ChartLayout;
  isMobile: boolean;
}): Array<{
  trendId: string;
  x: number;
  y: number;
  anchor: "start" | "end";
  box: RectBox;
}> {
  const { seriesPaths, layout, isMobile } = params;
  const plotTop = layout.padTop;
  const plotBottom = layout.height - layout.padBottom;
  const plotRight = layout.width - layout.padRight;
  const minGap = isMobile ? 16 : 18;
  const boxH = isMobile ? 13 : 14;
  const estW = isMobile ? 54 : 74;

  const items = seriesPaths
    .map(({ trend, pts }) => {
      const latest = pts[pts.length - 1];
      if (!latest) return null;
      const prev = pts.length >= 2 ? pts[pts.length - 2] : null;
      const isFallingAtEnd = Boolean(prev && latest.y > prev.y + 4);
      const x = isFallingAtEnd ? plotRight + 6 : plotRight;
      const anchor: "start" | "end" = isFallingAtEnd ? "start" : "end";
      const rawY = isFallingAtEnd
        ? Math.max(plotTop + 10, Math.min(plotBottom - 4, latest.y + 4))
        : Math.max(plotTop + 4, Math.min(plotBottom - 8, latest.y - 10));
      return { trendId: trend.id, x, y: rawY, anchor };
    })
    .filter(
      (
        x
      ): x is { trendId: string; x: number; y: number; anchor: "start" | "end" } =>
        Boolean(x)
    );

  items.sort((a, b) => a.y - b.y);
  for (let i = 1; i < items.length; i++) {
    if (items[i].y - items[i - 1].y < minGap) {
      items[i].y = items[i - 1].y + minGap;
    }
  }
  if (items.length > 0 && items[items.length - 1].y > plotBottom - 4) {
    items[items.length - 1].y = plotBottom - 4;
    for (let i = items.length - 2; i >= 0; i--) {
      if (items[i + 1].y - items[i].y < minGap) {
        items[i].y = Math.max(plotTop + 2, items[i + 1].y - minGap);
      }
    }
  }

  return items.map((it) => ({
    trendId: it.trendId,
    x: it.x,
    y: it.y,
    anchor: it.anchor,
    box: {
      x: it.anchor === "start" ? it.x : it.x - estW,
      y: it.y - boxH + 2,
      w: estW,
      h: boxH,
    },
  }));
}

/**
 * WP16.4: Exact Liang–Barsky line-segment vs. axis-aligned bounding-box intersection check.
 */
export function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r: RectBox
): boolean {
  const minX = r.x;
  const maxX = r.x + r.w;
  const minY = r.y;
  const maxY = r.y + r.h;

  // Quick reject
  if (
    Math.max(x1, x2) < minX ||
    Math.min(x1, x2) > maxX ||
    Math.max(y1, y2) < minY ||
    Math.min(y1, y2) > maxY
  ) {
    return false;
  }

  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;

  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
    return true;
  };

  return (
    clip(-dx, x1 - minX) &&
    clip(dx, maxX - x1) &&
    clip(-dy, y1 - minY) &&
    clip(dy, maxY - y1) &&
    t0 <= t1
  );
}

/**
 * WP16.4: Cleans a milestone title without EVER slicing mid-word and wraps it
 * cleanly onto 1 or 2 balanced lines at word boundaries.
 */
export function wrapMilestoneLabel(
  rawMilestone: string,
  maxCharsPerLine = 22
): string[] {
  const cleaned = rawMilestone
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return [""];
  if (cleaned.length <= maxCharsPerLine) return [cleaned];

  const words = cleaned.split(" ").filter(Boolean);
  if (words.length <= 1) return [cleaned];

  // Pick the balanced word-boundary split minimizing max(line1.length, line2.length)
  let bestSplit = 1;
  let bestMaxLen = Infinity;
  for (let i = 1; i < words.length; i++) {
    const l1 = words.slice(0, i).join(" ");
    const l2 = words.slice(i).join(" ");
    const score = Math.max(l1.length, l2.length);
    if (score < bestMaxLen) {
      bestMaxLen = score;
      bestSplit = i;
    }
  }
  return [words.slice(0, bestSplit).join(" "), words.slice(bestSplit).join(" ")];
}

const ICONIC_MILESTONE_RE =
  /\b(atomic bomb|fat man|vostok|apollo 10|voyager 1|white led|incandescent|gutenberg|eniac)\b/i;

/**
 * Exact 2D line-segment intersection test (returns true if open segments AB and CD cross).
 */
function segmentsIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): boolean {
  const ccw = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
    (ry - py) * (qx - px) - (qy - py) * (rx - px);
  const d1 = ccw(ax, ay, bx, by, cx, cy);
  const d2 = ccw(ax, ay, bx, by, dx, dy);
  const d3 = ccw(cx, cy, dx, dy, ax, ay);
  const d4 = ccw(cx, cy, dx, dy, bx, by);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/**
 * Phase 17 Part E: Resolves the ONE canonical key moment for any story (curated or AI):
 * - Curated stories use their hand-set `story.keyMoment` whenever in window.
 * - AI/custom cards (or zoomed views excluding the curated moment) compute it ONCE from the primary curve.
 * Used identically for X-axis highlight, curve dot, annotation label, timeline, and share image/video.
 */
export function resolveStoryKeyMoment(
  story: Pick<Story, "keyMoment"> | null | undefined,
  activeTrends: readonly Trend[],
  maxYbp: number
): StoryKeyMoment | null {
  if (story?.keyMoment && story.keyMoment.ybp <= maxYbp * 1.02) {
    return story.keyMoment;
  }
  const primary = activeTrends[0];
  if (!primary || primary.points.length === 0) return null;
  const wrapped = primary.points.map((pt) => ({ pt }));
  const picked = selectCanonicalKeyPoint(wrapped, maxYbp, primary, [...activeTrends.slice(1)]);
  if (!picked) return null;
  const currentYear = new Date().getFullYear();
  const yearMatch = picked.pt.timeLabel.match(/\b(1\d{3}|20\d{2})\b/);
  const year = yearMatch
    ? Number(yearMatch[1])
    : Math.round(currentYear - picked.pt.yearsBeforePresent);
  const label = yearMatch ? yearMatch[1] : picked.pt.timeLabel;
  return {
    year,
    label,
    ybp: picked.pt.yearsBeforePresent,
    milestone: picked.pt.milestone,
  };
}

/**
 * WP16.4 + Phase 17 Part E: Single canonical annotated-point selector shared by BOTH the live app
 * (`LogChartSVG`) AND the Canvas share-card renderer (`storyCardRenderer`).
 * When `storyKeyMoment` is supplied and in window, ALWAYS matches its exact data point.
 */
export function selectCanonicalKeyPoint<
  T extends { pt: { yearsBeforePresent: number; value: number; timeLabel: string; milestone: string } },
>(
  primaryPts: ReadonlyArray<T>,
  maxYbp: number,
  accentTrend?: Trend | null,
  fallbackTrends: Trend[] = [],
  storyKeyMoment?: StoryKeyMoment | null
): T | null {
  const inWindow = primaryPts.filter((p) => p.pt.yearsBeforePresent <= maxYbp * 1.02);
  if (inWindow.length === 0) return primaryPts[primaryPts.length - 1] ?? null;

  // 0. Explicit canonical StoryKeyMoment (Phase 17 Part E): guaranteed 1:1 axis <-> annotation match
  if (storyKeyMoment && storyKeyMoment.ybp <= maxYbp * 1.02) {
    let closest: T | null = null;
    let minDiff = Infinity;
    for (const p of inWindow) {
      const diff = Math.abs(
        Math.log10(Math.max(0.5, p.pt.yearsBeforePresent + 1)) -
          Math.log10(Math.max(0.5, storyKeyMoment.ybp + 1))
      );
      if (diff < minDiff) {
        minDiff = diff;
        closest = p;
      }
    }
    if (closest) return closest;
  }

  // 1. Iconic inflection milestone in window (matches Weapons -> Aug 1945 Fat Man Atomic Bomb, Reach -> Voyager 1, etc.)
  const iconic = inWindow.find((p) => ICONIC_MILESTONE_RE.test(p.pt.milestone));
  if (iconic) return iconic;

  // 2. Exact closest-ybp match to canonical getStoryKeyYear
  const keyYear = getStoryKeyYear(accentTrend, maxYbp, fallbackTrends);
  if (keyYear) {
    let closest: T | null = null;
    let minDiff = Infinity;
    for (const p of inWindow) {
      const diff = Math.abs(p.pt.yearsBeforePresent - keyYear.ybp);
      if (diff < minDiff) {
        minDiff = diff;
        closest = p;
      }
    }
    if (closest && minDiff < 0.08) {
      return closest;
    }
  }

  // 3. Otherwise sharpest single-step log jump in window
  let bestPt: T = inWindow[inWindow.length - 1];
  let bestJump = 0;
  for (let i = 1; i < inWindow.length; i++) {
    const prev = inWindow[i - 1];
    const cur = inWindow[i];
    const jump = Math.abs(
      Math.log10(Math.max(1e-12, cur.pt.value) / Math.max(1e-12, prev.pt.value))
    );
    if (jump > bestJump) {
      bestJump = jump;
      bestPt = cur;
    }
  }
  return bestPt;
}

export interface PlacedKeyAnnotation {
  px: number;
  py: number;
  timeLabel: string;
  milestone: string;
  milestoneLines: string[];
  box: RectBox;
  textX: number;
  titleY: number;
  subY: number;
  subLineHeight: number;
  anchor: "start" | "end";
  lineStartX: number;
  lineStartY: number;
  lineEndX: number;
  lineEndY: number;
  leaderLength: number;
  curveHits: number;
  leaderCurveHits: number;
}

/**
 * WP10 + WP16.4 + Phase 17 Part E:
 * Places the single key-moment annotation directly beside its dot on the side away from the curve:
 * - Leader line strictly <= 24px (anchored to nearest box edge)
 * - Zero box-curve intersections (Liang–Barsky) AND zero leader-curve crossings
 * - Zero overlaps with endpoint labels or the dot itself
 * - Full milestone wrapped onto <= 2 lines without truncation
 */
export function placeKeyAnnotation(params: {
  px: number;
  py: number;
  timeLabel: string;
  milestone: string;
  seriesPaths: ReadonlyArray<{ trend: Trend; pts: RenderedPoint[] }>;
  endpointBoxes: ReadonlyArray<RectBox>;
  layout: ChartLayout;
  isMobile: boolean;
}): PlacedKeyAnnotation {
  const { px, py, timeLabel, milestone, seriesPaths, endpointBoxes, layout, isMobile } = params;
  const plotLeft = layout.padLeft;
  const plotRight = layout.width - layout.padRight;
  const plotTop = layout.padTop;
  const plotBottom = layout.height - layout.padBottom;
  const plotW = Math.max(120, plotRight - plotLeft);
  const charW = isMobile ? 5.6 : 6.3;
  const maxCharsPerLine = isMobile ? 14 : 20;
  const milestoneLines = wrapMilestoneLabel(milestone, maxCharsPerLine);
  const longestLineChars = Math.max(
    timeLabel.length,
    ...milestoneLines.map((l) => l.length)
  );
  const boxW = Math.min(
    Math.ceil(longestLineChars * charW + 8),
    Math.max(96, Math.floor(plotW * 0.52))
  );
  const subLineHeight = isMobile ? 11.5 : 13;
  const boxH = (isMobile ? 26 : 29) + (milestoneLines.length > 1 ? subLineHeight : 0);

  const MAX_LEADER_PX = 24;

  const rectsOverlap = (a: RectBox, b: RectBox, pad = 3) =>
    a.x < b.x + b.w + pad &&
    a.x + a.w + pad > b.x &&
    a.y < b.y + b.h + pad &&
    a.y + a.h + pad > b.y;

  // Dense ring of tight candidates directly around (px, py) keeping leader <= 24px
  // Note: leader starts 5px from dot center and ends 3px before box edge, so gap up to 31px yields leader <= 23px.
  const candidates: Array<{ x: number; y: number; side: "left" | "right" }> = [];
  const hGaps = [10, 15, 20, 26, 31];
  const vShifts = [
    -boxH * 0.5,
    -boxH - 8,
    -boxH - 18,
    -boxH - 26,
    -boxH * 0.85,
    -boxH * 0.2,
    8,
    18,
    26,
  ];
  for (const g of hGaps) {
    for (const dy of vShifts) {
      candidates.push({ x: px - g - boxW, y: py + dy, side: "left" });
      candidates.push({ x: px + g, y: py + dy, side: "right" });
    }
  }
  // Directly above & directly below (sweeping horizontal anchor so tight dual-curve corridors find a 0-hit pocket <= 24px)
  const aboveBelowGaps = [8, 14, 20, 26, 31];
  const xFracAnchors = [-boxW - 14, -boxW, -boxW * 0.85, -boxW * 0.65, -boxW * 0.5, -boxW * 0.35, -boxW * 0.15, 0, 14];
  for (const g of aboveBelowGaps) {
    for (const dx of xFracAnchors) {
      const side: "left" | "right" = dx + boxW / 2 <= 0 ? "left" : "right";
      candidates.push({ x: px + dx, y: py - g - boxH, side });
      candidates.push({ x: px + dx, y: py + g, side });
    }
  }

  // Diagonal pockets (top-left, bottom-left, top-right, bottom-right) for steep rising/falling dual-curve corridors
  const diagSteps = [4, 8, 12, 16, 20, 24];
  for (const dx of diagSteps) {
    for (const dy of diagSteps) {
      candidates.push({ x: px - dx - boxW, y: py - dy - boxH, side: "left" });
      candidates.push({ x: px - dx - boxW, y: py + dy, side: "left" });
      candidates.push({ x: px + dx, y: py - dy - boxH, side: "right" });
      candidates.push({ x: px + dx, y: py + dy, side: "right" });
    }
  }

  let best: PlacedKeyAnnotation | null = null;
  let bestPenalty = Infinity;

  for (const cand of candidates) {
    const boxX = Math.max(plotLeft + 4, Math.min(plotRight - boxW - 4, cand.x));
    const boxY = Math.max(plotTop, Math.min(plotBottom - boxH - 4, cand.y));
    const box: RectBox = { x: boxX, y: boxY, w: boxW, h: boxH };

    // Closest point on the label box perimeter to the dot (px, py)
    const nearestX = Math.max(boxX, Math.min(boxX + boxW, px));
    const nearestY = Math.max(boxY, Math.min(boxY + boxH, py));
    const rawDist = Math.hypot(nearestX - px, nearestY - py);

    // Direction unit vector from dot -> nearest box point
    const ux = rawDist > 0.001 ? (nearestX - px) / rawDist : cand.side === "left" ? -1 : 1;
    const uy = rawDist > 0.001 ? (nearestY - py) / rawDist : 0;

    // Leader starts just outside the 4.5px dot and ends 3px short of box edge
    const startOffset = Math.min(5, rawDist * 0.35);
    const endTrim = Math.min(3, Math.max(0, rawDist - startOffset));
    const lineStartX = px + ux * startOffset;
    const lineStartY = py + uy * startOffset;
    let lineEndX = nearestX - ux * endTrim;
    let lineEndY = nearestY - uy * endTrim;
    let leaderLength = Math.hypot(lineEndX - lineStartX, lineEndY - lineStartY);

    let penalty = leaderLength * 0.35;

    // Strict Part E rule: penalize any candidate whose leader exceeds 24px heavily
    if (leaderLength > MAX_LEADER_PX) {
      penalty += 5000 + (leaderLength - MAX_LEADER_PX) * 80;
    }

    // Heavy penalty if box overlaps the highlighted dot itself
    if (
      px >= boxX - 6 &&
      px <= boxX + boxW + 6 &&
      py >= boxY - 6 &&
      py <= boxY + boxH + 6
    ) {
      penalty += 2500;
    }

    // Heavy penalty for overlapping any endpoint label
    for (const eb of endpointBoxes) {
      if (rectsOverlap(box, eb, 3)) penalty += 2500;
    }

    // Exact curve-segment checks: both label box AND leader segment must avoid every curve!
    let curveHits = 0;
    let leaderCurveHits = 0;
    const paddedBox: RectBox = { x: boxX - 2, y: boxY - 2, w: boxW + 4, h: boxH + 4 };
    for (const { pts } of seriesPaths) {
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        if (segmentIntersectsRect(a.x, a.y, b.x, b.y, paddedBox)) {
          curveHits += 1;
        }
        // Skip segments incident to the annotated dot itself when checking leader crossing
        const touchesDot =
          Math.hypot(a.x - px, a.y - py) < 2 || Math.hypot(b.x - px, b.y - py) < 2;
        if (
          !touchesDot &&
          leaderLength > 2 &&
          segmentsIntersect(lineStartX, lineStartY, lineEndX, lineEndY, a.x, a.y, b.x, b.y)
        ) {
          leaderCurveHits += 1;
        }
      }
    }
    penalty += curveHits * 2000 + leaderCurveHits * 1800;

    // Mild preference for sitting on the side away from the right-edge spike
    if (px > plotLeft + plotW * 0.52 && cand.side === "right") {
      penalty += 12;
    }

    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      // If somehow even the best had > 24px leader, clamp endpoint to 24px cleanly
      if (leaderLength > MAX_LEADER_PX && leaderLength > 0.001) {
        const scale = MAX_LEADER_PX / leaderLength;
        lineEndX = lineStartX + (lineEndX - lineStartX) * scale;
        lineEndY = lineStartY + (lineEndY - lineStartY) * scale;
        leaderLength = MAX_LEADER_PX;
      }
      const isLeft = boxX + boxW * 0.5 <= px;
      const anchor: "start" | "end" = isLeft ? "end" : "start";
      const textX = isLeft ? boxX + boxW : boxX;
      best = {
        px,
        py,
        timeLabel,
        milestone: milestoneLines.join(" "),
        milestoneLines,
        box,
        textX,
        titleY: boxY + (isMobile ? 10.5 : 12),
        subY: boxY + (isMobile ? 22.5 : 25),
        subLineHeight,
        anchor,
        lineStartX,
        lineStartY,
        lineEndX,
        lineEndY,
        leaderLength,
        curveHits,
        leaderCurveHits,
      };
    }
  }

  return best!;
}

export interface MilestoneStemLayout {
  px: number;
  py: number;
  ybp: number;
  labelX: number;
  labelY: number;
  stemEndX: number;
  stemEndY: number;
  anchor: "start" | "middle" | "end";
  label: string;
  timeLabel: string;
  isPostInflection: boolean;
  box: RectBox;
}

/**
 * Phase A: Collision-free multi-milestone vertical/angled leader stems directly
 * on the primary curve (inspired by editorial math/tech timeline charts).
 * Places up to `maxCount` non-overlapping milestone callouts with crisp leader stems.
 */
export function computeMilestoneStems(params: {
  primaryPts: ReadonlyArray<RenderedPoint>;
  layout: ChartLayout;
  isMobile: boolean;
  inflectionYbp?: number | null;
  endpointBoxes?: ReadonlyArray<RectBox>;
  maxCount?: number;
  /** Optional font-width calibration (e.g. ~11px on 1080px canvas vs ~6.9px on SVG) */
  charWidth?: number;
  boxHeight?: number;
}): MilestoneStemLayout[] {
  const {
    primaryPts,
    layout,
    isMobile,
    inflectionYbp = null,
    endpointBoxes = [],
    maxCount = isMobile ? 4 : 5,
    charWidth,
    boxHeight,
  } = params;

  if (primaryPts.length < 3) return [];

  const plotLeft = layout.padLeft;
  const plotRight = layout.width - layout.padRight;
  const plotTop = layout.padTop;
  const plotBottom = layout.height - layout.padBottom;
  const plotW = plotRight - plotLeft;
  const charW = charWidth ?? (isMobile ? 6.0 : 7.0);
  const boxH = boxHeight ?? (isMobile ? 16 : 22);
  const lastPt = primaryPts[primaryPts.length - 1];

  // Score every interior milestone (skip last endpoint and points colliding right beside endpoint)
  const candidates: Array<{
    rp: RenderedPoint;
    label: string;
    score: number;
  }> = [];

  for (let i = 0; i < primaryPts.length - 1; i++) {
    const rp = primaryPts[i];
    if (rp.x < plotLeft + 10 || rp.x > plotRight - 14) continue;
    // Leave generous breathing room around the final endpoint dot + value badge
    if (
      lastPt &&
      plotRight - rp.x < plotW * 0.14 &&
      Math.abs(rp.y - lastPt.y) < boxH * 2.5
    ) {
      continue;
    }
    const raw = (rp.pt.milestone || "").trim();
    if (!raw || /^today$/i.test(raw)) continue;
    const short =
      raw.length > (isMobile ? 20 : 26)
        ? `${raw.slice(0, isMobile ? 19 : 25)}…`
        : raw;

    let score = 20;
    if (i === 0) score += 14;
    if (i > 0) {
      const prev = primaryPts[i - 1];
      const jump = Math.abs(
        Math.log10(Math.max(1e-12, rp.pt.value) / Math.max(1e-12, prev.pt.value))
      );
      score += Math.min(45, jump * 20);
    }
    if (
      typeof inflectionYbp === "number" &&
      rp.pt.yearsBeforePresent <= inflectionYbp * 1.05
    ) {
      score += 12;
    }
    candidates.push({ rp, label: short, score });
  }

  candidates.sort((a, b) => b.score - a.score);

  const placed: MilestoneStemLayout[] = [];
  const placedBoxes: RectBox[] = [...endpointBoxes];

  const overlaps = (a: RectBox, b: RectBox, pad = 10) =>
    a.x < b.x + b.w + pad &&
    a.x + a.w + pad > b.x &&
    a.y < b.y + b.h + pad &&
    a.y + a.h + pad > b.y;

  const hitsCurve = (box: RectBox) => {
    const padBox: RectBox = {
      x: box.x - 5,
      y: box.y - 5,
      w: box.w + 10,
      h: box.h + 10,
    };
    for (let i = 1; i < primaryPts.length; i++) {
      if (
        segmentIntersectsRect(
          primaryPts[i - 1].x,
          primaryPts[i - 1].y,
          primaryPts[i].x,
          primaryPts[i].y,
          padBox
        )
      ) {
        return true;
      }
    }
    return false;
  };

  const minDotHorizGap = Math.max(isMobile ? 42 : 58, plotW * 0.13);

  for (const cand of candidates) {
    if (placed.length >= maxCount) break;
    const { rp, label } = cand;
    // Spread stems cleanly across the timeline instead of bunching in one narrow band
    if (
      placed.some(
        (p) => Math.abs(p.px - rp.x) < minDotHorizGap && Math.abs(p.py - rp.y) < boxH * 3.2
      )
    ) {
      continue;
    }

    const boxW = Math.min(
      Math.max(140, plotW * 0.34),
      Math.max(60, Math.ceil(label.length * charW) + 14)
    );
    const isRightHalf = rp.x > plotLeft + plotW * 0.56;

    const offsets: Array<{
      dx: number;
      dy: number;
      anchor: "start" | "middle" | "end";
    }> = isRightHalf
      ? [
          { dx: -20, dy: -26, anchor: "end" },
          { dx: -24, dy: -56, anchor: "end" },
          { dx: -22, dy: 28, anchor: "end" },
          { dx: -28, dy: -88, anchor: "end" },
        ]
      : [
          { dx: 0, dy: -54, anchor: "middle" },
          { dx: 0, dy: -90, anchor: "middle" },
          { dx: 16, dy: 34, anchor: "start" },
          { dx: 0, dy: -34, anchor: "middle" },
          { dx: 0, dy: -124, anchor: "middle" },
        ];

    for (const off of offsets) {
      const rawAnchorX = rp.x + off.dx;
      const boxY = Math.max(
        plotTop + 14,
        Math.min(plotBottom - boxH - 10, rp.y + off.dy - boxH / 2)
      );
      let boxX =
        off.anchor === "end"
          ? rawAnchorX - boxW
          : off.anchor === "start"
            ? rawAnchorX
            : rawAnchorX - boxW / 2;
      boxX = Math.max(plotLeft + 6, Math.min(plotRight - boxW - 6, boxX));

      const box: RectBox = { x: boxX, y: boxY, w: boxW, h: boxH };
      if (placedBoxes.some((b) => overlaps(box, b, 10))) continue;
      if (hitsCurve(box)) continue;

      const labelX =
        off.anchor === "end"
          ? boxX + boxW
          : off.anchor === "start"
            ? boxX
            : boxX + boxW / 2;
      const labelY = boxY + boxH * 0.74;
      const stemEndX =
        off.anchor === "end"
          ? boxX + boxW + 6
          : off.anchor === "start"
            ? boxX - 6
            : rp.x;
      const stemEndY =
        off.anchor === "middle"
          ? boxY + boxH + 4
          : boxY + boxH * 0.52;

      placed.push({
        px: rp.x,
        py: rp.y,
        ybp: rp.pt.yearsBeforePresent,
        labelX,
        labelY,
        stemEndX,
        stemEndY,
        anchor: off.anchor,
        label,
        timeLabel: rp.pt.timeLabel,
        isPostInflection:
          typeof inflectionYbp === "number" &&
          rp.pt.yearsBeforePresent <= inflectionYbp * 1.02,
        box,
      });
      placedBoxes.push(box);
      break;
    }
  }

  return placed.sort((a, b) => a.px - b.px);
}
