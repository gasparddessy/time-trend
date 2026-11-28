import { MAX_YBP, yearsSinceYear } from "../data/builtinTrends";
import type { AxisMode, ChartLayout, RenderedPoint, Trend } from "../types/trend";
import {
  formatCompactEndpoint,
  formatTickPower,
  formatValueHuman,
} from "./formatters";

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

export interface ComputedChartScales {
  yMapByTrend: Map<string, (val: number) => number>;
  gridLines: GridLineTick[];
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
  showEndpointBadges = true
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
      ? 66
      : 118
    : isMobile
      ? 16
      : 34;

  return {
    width: safeW,
    height: isMobile ? 330 : 460,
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

export function computeYScales(params: {
  activeTrends: Trend[];
  yMode: AxisMode;
  pinnedTrendIds: string[];
  yRatio: number;
  layout: ChartLayout;
}): ComputedChartScales {
  const { activeTrends, yMode, pinnedTrendIds, yRatio, layout } = params;
  const plotTop = layout.padTop;
  const plotBottom = layout.height - layout.padBottom;
  const plotH = plotBottom - plotTop;

  const yMapByTrend = new Map<string, (val: number) => number>();
  const gridLines: GridLineTick[] = [];
  const leftRails: LeftAxisRail[] = [];
  const sharedAxisTicks: GridLineTick[] = [];
  let sharedAxisTitle: { text: string; color: string } | null = null;

  if (activeTrends.length === 0) {
    return {
      yMapByTrend,
      gridLines,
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
      const tMin = baseL - unified.baseFrac * span;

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
      const tMin = baseL - unified.baseFrac * span;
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
          step === 1 ||
          Math.abs(e - Math.round(baseL)) % step === 0 ||
          e === fullEndExp;
        const isClampedEnd = e === clampedEndExp;
        if (!isStepTick && !isClampedEnd) continue;

        const y = yFn(Math.pow(10, e));
        if (y < plotTop - 4 || y > plotBottom + 4) continue;

        if (isPrimary && isStepTick && Math.abs(lastGridY - y) >= 22) {
          lastGridY = y;
          gridLines.push({
            y,
            label: formatTickPower(e, trend.shortUnit),
            stroke: e === fullStartExp ? "#cbd5e1" : "#e2e8f0",
            strokeWidth: 1,
            labelColor: trend.color,
          });
        }

        // Clamp visible rail ticks to the trend's real data span (+ ~1 decade margin)
        if (e < clampedStartExp || e > clampedEndExp) continue;
        if (Math.abs(lastTickY - y) < 20) continue;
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
    let maxOom = 1;
    for (const t of activeTrends) {
      const base = Math.max(1e-12, t.points[0].value);
      for (const pt of t.points) {
        const oom = Math.log10(Math.max(1e-12, pt.value) / base);
        if (oom < minOom) minOom = oom;
        if (oom > maxOom) maxOom = oom;
      }
    }
    const yMin = Math.floor(minOom) - 1;
    const yMax = Math.ceil(maxOom) + 1;
    const ySpan = Math.max(2, yMax - yMin);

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
        label: o === 0 ? "0 (1×)" : o > 0 ? `+${o}` : `${o}`,
        stroke: o === 0 ? "#64748b" : "#e2e8f0",
        strokeWidth: o === 0 ? 1.3 : 1,
        dashArray: o === 0 ? "4,3" : undefined,
        labelColor: o === 0 ? "#0f172a" : "#475569",
        bold: o === 0,
      };
      gridLines.push(tick);
      sharedAxisTicks.push(tick);
    }

    sharedAxisTitle = {
      text: "Relative Growth (+Orders of Magnitude)",
      color: "#0f172a",
    };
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
        stroke: pct === 0 ? "#cbd5e1" : "#e2e8f0",
        strokeWidth: 1,
        labelColor: "#475569",
      };
      gridLines.push(tick);
      sharedAxisTicks.push(tick);
    }

    sharedAxisTitle = {
      text: "Normalized Log Span (0–100%)",
      color: "#0f172a",
    };
  }

  return {
    yMapByTrend,
    gridLines,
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

export function computeXAxisTicks(
  p: number,
  layout: ChartLayout,
  isMobile: boolean,
  maxYbp: number = MAX_YBP
): XAxisTickLayout[] {
  const plotLeft = layout.padLeft;
  const plotRight = layout.width - layout.padRight;
  const plotBottom = layout.height - layout.padBottom;
  const charW = isMobile ? 5.6 : 6.6;
  const gap = isMobile ? 6 : 9;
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

  for (let i = 0; i < rawTicks.length; i++) {
    const tk = rawTicks[i];
    const tx = xScale(tk.ybp, p, layout, maxYbp);
    const isHighlight = tk.label === "1945" || tk.label === "1961";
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
