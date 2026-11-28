import { getTimeWindow, TIME_WINDOWS } from "../data/builtinTrends";
import type {
  AxisMode,
  ChartLayout,
  RenderedPoint,
  ShareFormat,
  TimeWindowId,
  Trend,
} from "../types/trend";
import {
  computeChartCallouts,
  computeEndpointBadges,
  computeLayout,
  computeXAxisTicks,
  computeYScales,
  xScale,
} from "./scales";

export interface AutoFitResult {
  timeWindow: TimeWindowId;
  p: number;
  yMode: AxisMode;
  pinnedTrendIds: string[];
  yOffsets: Record<string, number>;
  readabilityScore: number;
  warnings: string[];
}

export interface ComputedStoryFacts {
  timeWindowLabel: string;
  trends: Array<{
    id: string;
    name: string;
    unit: string;
    shortUnit: string;
    oomGain: number;
    multiplier: number;
    startLabel: string;
    startValue: number;
    endLabel: string;
    endValue: number;
    biggestJump: {
      fromLabel: string;
      toLabel: string;
      milestone: string;
      multiplier: number;
      oomJump: number;
    } | null;
  }>;
}

function getLogSpan(trend: Trend): {
  minL: number;
  maxL: number;
  span: number;
  baseL: number;
  oomGain: number;
} {
  const logs = trend.points.map((pt) => Math.log10(Math.max(1e-12, pt.value)));
  const minL = Math.min(...logs);
  const maxL = Math.max(...logs);
  const baseL = logs[0];
  const lastL = logs[logs.length - 1];
  return {
    minL,
    maxL,
    span: Math.max(0.5, maxL - minL),
    baseL,
    oomGain: lastL - baseL,
  };
}

/**
 * Step 1: Choose the tightest preset time window containing 90% of each trend's log change
 * plus one earlier context milestone.
 */
export function chooseBestTimeWindow(activeTrends: Trend[]): TimeWindowId {
  if (activeTrends.length === 0) return "full";

  let requiredMaxYbp = 1;
  for (const trend of activeTrends) {
    const pts = trend.points;
    if (pts.length < 2) continue;
    const baseL = Math.log10(Math.max(1e-12, pts[0].value));
    const endL = Math.log10(Math.max(1e-12, pts[pts.length - 1].value));
    const totalGain = Math.abs(endL - baseL);
    if (totalGain < 0.2) {
      requiredMaxYbp = Math.max(requiredMaxYbp, pts[0].yearsBeforePresent);
      continue;
    }

    // Find earliest milestone after which 90% of log gain occurs (i.e. <= 10% gain so far)
    let takeoffIdx = 0;
    for (let i = 0; i < pts.length; i++) {
      const curL = Math.log10(Math.max(1e-12, pts[i].value));
      const fracDone = Math.abs(curL - baseL) / totalGain;
      if (fracDone >= 0.1) {
        takeoffIdx = Math.max(0, i - 1); // Include one earlier milestone for context
        break;
      }
    }
    requiredMaxYbp = Math.max(
      requiredMaxYbp,
      pts[takeoffIdx].yearsBeforePresent
    );
  }

  // Preset windows ordered from narrowest to widest
  const ordered = [...TIME_WINDOWS].sort((a, b) => a.maxYbp - b.maxYbp);
  for (const win of ordered) {
    if (win.maxYbp >= requiredMaxYbp * 0.95) {
      return win.id;
    }
  }
  return "full";
}

/**
 * Step 2: Sweep p in [0.25 .. 1.00] (0.05 steps) to maximize minimum point spacing
 * while keeping the Last 100 Years band balanced (<= 38% of plot width).
 */
export function chooseBestCompressionP(
  activeTrends: Trend[],
  maxYbp: number,
  layout: ChartLayout
): number {
  const plotW = Math.max(100, layout.width - layout.padLeft - layout.padRight);
  let bestP = 0.55;
  let bestScore = -Infinity;

  for (let i = 5; i <= 20; i++) {
    const p = Number((i * 0.05).toFixed(2));
    const x100 = Math.max(layout.padLeft, xScale(100, p, layout, maxYbp));
    const xPres = xScale(1, p, layout, maxYbp);
    const recentFrac = (xPres - x100) / plotW;

    let minGap = Infinity;
    for (const trend of activeTrends) {
      const xs = trend.points
        .filter((pt) => pt.yearsBeforePresent <= maxYbp * 1.001)
        .map((pt) => xScale(pt.yearsBeforePresent, p, layout, maxYbp))
        .sort((a, b) => a - b);
      for (let j = 1; j < xs.length; j++) {
        const d = xs[j] - xs[j - 1];
        if (d > 0.5 && d < minGap) minGap = d;
      }
    }
    if (!Number.isFinite(minGap)) minGap = 24;

    let penalty = 0;
    if (recentFrac > 0.38) penalty += (recentFrac - 0.38) * 90;
    if (recentFrac < 0.14 && maxYbp > 150) penalty += (0.14 - recentFrac) * 60;
    // Gentle preference near standard readable 0.50-0.65 band
    const comfortBonus = 6 - Math.abs(p - 0.55) * 8;
    const score = Math.min(45, minGap) + comfortBonus - penalty;

    if (score > bestScore) {
      bestScore = score;
      bestP = p;
    }
  }

  return bestP;
}

/**
 * Step 4: Whole-decade vertical offset optimization for 1:1 fair multi-rail mode
 * to minimize endpoint overlap while keeping curves inside the plot bounds.
 */
export function chooseBestYOffsets(
  activeTrends: Trend[],
  pinnedTrendIds: string[],
  yMode: AxisMode,
  layout: ChartLayout
): Record<string, number> {
  const offsets: Record<string, number> = {};
  if (yMode !== "multi" || activeTrends.length < 2) return offsets;

  const baseScales = computeYScales({
    activeTrends,
    yMode: "multi",
    pinnedTrendIds,
    yRatio: 1.0,
    layout,
  });

  const primary = activeTrends[0];
  const yPrimary = baseScales.yMapByTrend.get(primary.id);
  if (!yPrimary) return offsets;
  const primaryEndY = yPrimary(primary.points[primary.points.length - 1].value);
  const plotTop = layout.padTop + 14;
  const plotBottom = layout.height - layout.padBottom - 14;

  for (let i = 1; i < activeTrends.length; i++) {
    const t = activeTrends[i];
    const yFn = baseScales.yMapByTrend.get(t.id);
    if (!yFn) continue;
    const endY = yFn(t.points[t.points.length - 1].value);
    if (Math.abs(endY - primaryEndY) >= 28) continue;

    // Try shifting by +/-1..3 whole decades while keeping all points comfortably inside plot
    let bestShift = 0;
    let bestSep = Math.abs(endY - primaryEndY);

    for (const shift of [1, -1, 2, -2, 3, -3]) {
      const testOffsets = { ...offsets, [t.id]: shift };
      const testScales = computeYScales({
        activeTrends,
        yMode: "multi",
        pinnedTrendIds,
        yRatio: 1.0,
        layout,
        yOffsets: testOffsets,
      });
      const yt = testScales.yMapByTrend.get(t.id);
      if (!yt) continue;
      const ys = t.points.map((pt) => yt(pt.value));
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      if (minY < plotTop || maxY > plotBottom) continue;

      const sep = Math.abs(ys[ys.length - 1] - primaryEndY);
      if (sep > bestSep + 4) {
        bestSep = sep;
        bestShift = shift;
      }
    }

    if (bestShift !== 0) {
      offsets[t.id] = bestShift;
    }
  }

  return offsets;
}

/**
 * Step 9: Computes a 0-100 readability score + concrete warnings for the Studio.
 */
export function evaluateReadabilityScore(params: {
  activeTrends: Trend[];
  yMode: AxisMode;
  pinnedTrendIds: string[];
  yRatio: number;
  yOffsets: Record<string, number>;
  p: number;
  maxYbp: number;
  layout: ChartLayout;
}): { score: number; warnings: string[] } {
  const {
    activeTrends,
    yMode,
    pinnedTrendIds,
    yRatio,
    yOffsets,
    p,
    maxYbp,
    layout,
  } = params;

  if (activeTrends.length === 0) return { score: 0, warnings: ["Select at least one dataset."] };

  const warnings: string[] = [];
  let score = 100;

  const scales = computeYScales({
    activeTrends,
    yMode,
    pinnedTrendIds,
    yRatio,
    layout,
    yOffsets,
  });

  const plotTop = layout.padTop;
  const plotBottom = layout.height - layout.padBottom;
  const plotH = Math.max(1, plotBottom - plotTop);

  // 1. Vertical fill ratio (target >= 55-60% of plot height)
  let minY = Infinity;
  let maxY = -Infinity;
  const seriesPaths: Array<{ trend: Trend; pts: RenderedPoint[] }> = [];
  for (const trend of activeTrends) {
    const yFn = scales.yMapByTrend.get(trend.id);
    const pts: RenderedPoint[] = trend.points.map((pt, pointIndex) => {
      const x = xScale(pt.yearsBeforePresent, p, layout, maxYbp);
      const y = yFn ? yFn(pt.value) : plotBottom;
      if (pt.yearsBeforePresent <= maxYbp * 1.001) {
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      return { x, y, trend, pt, trendId: trend.id, pointIndex };
    });
    seriesPaths.push({ trend, pts });
  }

  const fillFrac =
    Number.isFinite(minY) && Number.isFinite(maxY)
      ? Math.max(0, Math.min(1, (maxY - minY) / plotH))
      : 0;
  if (fillFrac < 0.45) {
    score -= 18;
    warnings.push("Curves fill less than half the vertical height — try Growth mode or Re-fit.");
  } else if (fillFrac < 0.6) {
    score -= 7;
  }

  // 2. Endpoint badge collisions
  const badges = computeEndpointBadges(
    activeTrends,
    scales.yMapByTrend,
    layout,
    yMode
  );
  for (let i = 1; i < badges.length; i++) {
    if (badges[i].labelY - badges[i - 1].labelY < 20) {
      score -= 12;
      warnings.push("Right-edge end labels are tight.");
      break;
    }
  }

  // 3. Callout readability
  const callouts = computeChartCallouts(
    seriesPaths,
    layout,
    maxYbp,
    layout.width < 560
  );
  if (callouts.length === 0) {
    score -= 6;
  }

  // 4. Too many curves warning
  if (activeTrends.length > 4) {
    score -= (activeTrends.length - 4) * 8;
    warnings.push("More than 4 curves reduces feed legibility.");
  }

  // 5. X-axis tick crowding
  const xTicks = computeXAxisTicks(p, layout, layout.width < 560, maxYbp);
  if (xTicks.length < 3) {
    score -= 10;
    warnings.push("Few time ticks visible in this zoom window.");
  }

  return {
    score: Math.max(20, Math.min(100, Math.round(score))),
    warnings,
  };
}

/**
 * Deterministic Auto-Fit Engine: given active datasets and a target format,
 * picks optimal window, p, visible scales, whole-decade offsets, and readability score.
 * Never breaks fair 1:1 decade spacing.
 */
export function autoFit(
  activeTrends: Trend[],
  format: ShareFormat | "workspace" = "workspace"
): AutoFitResult {
  if (activeTrends.length === 0) {
    return {
      timeWindow: "full",
      p: 0.55,
      yMode: "multi",
      pinnedTrendIds: [],
      yOffsets: {},
      readabilityScore: 0,
      warnings: ["No datasets selected."],
    };
  }

  const maxRails = format === "workspace" ? 3 : 2;
  const sortedBySpan = [...activeTrends].sort(
    (a, b) => getLogSpan(b).span - getLogSpan(a).span
  );
  const pinnedTrendIds = sortedBySpan.slice(0, maxRails).map((t) => t.id);

  // Suggest Growth mode when spans differ sharply (>3.2x) across 3+ trends, else keep fair 1:1 Real values
  const spans = sortedBySpan.map((t) => getLogSpan(t).span);
  const ratio =
    spans.length >= 2
      ? spans[0] / Math.max(0.5, spans[spans.length - 1])
      : 1;
  const yMode: AxisMode =
    activeTrends.length >= 3 || ratio > 3.5 ? "relative" : "multi";

  const timeWindow = chooseBestTimeWindow(activeTrends);
  const maxYbp = getTimeWindow(timeWindow).maxYbp;

  const targetW =
    format === "portrait" || format === "story" || format === "square"
      ? 960
      : format === "landscape" || format === "og"
        ? 1080
        : 840;
  const layout = computeLayout(targetW, pinnedTrendIds.length, true);

  const p = chooseBestCompressionP(activeTrends, maxYbp, layout);
  const yOffsets = chooseBestYOffsets(activeTrends, pinnedTrendIds, yMode, layout);

  const { score, warnings } = evaluateReadabilityScore({
    activeTrends,
    yMode,
    pinnedTrendIds,
    yRatio: 1.0,
    yOffsets,
    p,
    maxYbp,
    layout,
  });

  return {
    timeWindow,
    p,
    yMode,
    pinnedTrendIds,
    yOffsets,
    readabilityScore: score,
    warnings,
  };
}

/**
 * Deterministic "Try comparing with…" picker:
 * selects the unplotted dataset whose take-off timing differs most from the active curves.
 */
export function suggestNextComparison(
  activeTrends: Trend[],
  allTrends: Trend[]
): { trend: Trend; reason: string } | null {
  const activeSet = new Set(activeTrends.map((t) => t.id));
  const candidates = allTrends.filter((t) => !activeSet.has(t.id) && t.points.length >= 2);
  if (candidates.length === 0) return null;

  const takeoffLogYbp = (trend: Trend): number => {
    const pts = trend.points;
    const baseL = Math.log10(Math.max(1e-12, pts[0].value));
    const endL = Math.log10(Math.max(1e-12, pts[pts.length - 1].value));
    const mid = (baseL + endL) / 2;
    for (const pt of pts) {
      if (Math.log10(Math.max(1e-12, pt.value)) >= mid) {
        return Math.log10(Math.max(1, pt.yearsBeforePresent));
      }
    }
    return 1;
  };

  if (activeTrends.length === 0) {
    return { trend: candidates[0], reason: "Great starting curve" };
  }

  const avgActiveTakeoff =
    activeTrends.reduce((sum, t) => sum + takeoffLogYbp(t), 0) /
    activeTrends.length;

  let best = candidates[0];
  let bestScore = -1;
  for (const cand of candidates) {
    const timingDiff = Math.abs(takeoffLogYbp(cand) - avgActiveTakeoff);
    const spanBonus = Math.min(2.5, getLogSpan(cand).span / 8);
    const total = timingDiff + spanBonus * 0.4;
    if (total > bestScore) {
      bestScore = total;
      best = cand;
    }
  }

  const gain = getLogSpan(best).oomGain;
  const gainTxt = `+${Math.abs(gain).toFixed(1)} orders of magnitude`;
  return {
    trend: best,
    reason: `Contrast take-off timing (${gainTxt})`,
  };
}

/**
 * Extracts strictly verified numerical facts from active trends for Gemini Flash-Lite story writing.
 */
export function extractStoryFacts(
  activeTrends: Trend[],
  timeWindowLabel: string
): ComputedStoryFacts {
  return {
    timeWindowLabel,
    trends: activeTrends.map((t) => {
      const first = t.points[0];
      const last = t.points[t.points.length - 1];
      const oomGain = Math.log10(
        Math.max(1e-12, last.value) / Math.max(1e-12, first.value)
      );
      const multiplier = Math.max(1e-12, last.value) / Math.max(1e-12, first.value);

      let biggestJump: ComputedStoryFacts["trends"][number]["biggestJump"] = null;
      let maxJump = 0;
      for (let i = 1; i < t.points.length; i++) {
        const prev = t.points[i - 1];
        const cur = t.points[i];
        const jump = Math.log10(
          Math.max(1e-12, cur.value) / Math.max(1e-12, prev.value)
        );
        if (jump > maxJump) {
          maxJump = jump;
          biggestJump = {
            fromLabel: prev.timeLabel,
            toLabel: cur.timeLabel,
            milestone: cur.milestone,
            multiplier: Number((cur.value / Math.max(1e-12, prev.value)).toPrecision(3)),
            oomJump: Number(jump.toFixed(1)),
          };
        }
      }

      return {
        id: t.id,
        name: t.name,
        unit: t.unit,
        shortUnit: t.shortUnit,
        oomGain: Number(oomGain.toFixed(1)),
        multiplier: Number(multiplier.toPrecision(3)),
        startLabel: first.timeLabel,
        startValue: first.value,
        endLabel: last.timeLabel,
        endValue: last.value,
        biggestJump,
      };
    }),
  };
}
