import { MAX_YBP, yearsSinceYear } from "../data/builtinTrends";
import type { AxisMode, ChartLayout, RenderedPoint, Trend } from "../types/trend";
import { formatTickPower } from "./formatters";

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

export interface RightAxisTick {
  y: number;
  label: string;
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
  leftTicks: GridLineTick[];
  leftTitle: { text: string; color: string };
  rightTicks: RightAxisTick[];
  rightTitle: { text: string; color: string } | null;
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

export function computeLayout(containerWidth: number, hasRightAxis: boolean): ChartLayout {
  const safeW = Math.max(310, containerWidth || 820);
  const isMobile = safeW < 540;
  return {
    width: safeW,
    height: isMobile ? 390 : 450,
    padLeft: isMobile ? 60 : 80,
    padRight: hasRightAxis ? (isMobile ? 58 : 78) : isMobile ? 22 : 34,
    padTop: 38,
    padBottom: 74,
  };
}

/**
 * Reversed power-transformed log scale over [1, maxYbp]:
 * u = log10(ybp) / log10(maxYbp), x_norm = 1 - u^p
 * Values > maxYbp project naturally to the left of padLeft so SVG clipPath clips segments smoothly.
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

export function computeDualRightBounds(leftBounds: LogBounds, rightBounds: LogBounds, yRatio: number) {
  const baseFrac = (leftBounds.base - leftBounds.min) / leftBounds.span;
  const rightSpan = leftBounds.span / yRatio;
  const rightMin = rightBounds.base - baseFrac * rightSpan;
  const rightMax = rightMin + rightSpan;
  return { rightMin, rightMax, rightSpan };
}

export function computeYScales(params: {
  activeTrends: Trend[];
  yMode: AxisMode;
  leftTrendId: string | null;
  rightTrendId: string | null;
  yRatio: number;
  layout: ChartLayout;
}): ComputedChartScales {
  const { activeTrends, yMode, leftTrendId, rightTrendId, yRatio, layout } = params;
  const plotTop = layout.padTop;
  const plotBottom = layout.height - layout.padBottom;
  const plotH = plotBottom - plotTop;

  const yMapByTrend = new Map<string, (val: number) => number>();
  const leftTicks: GridLineTick[] = [];
  const rightTicks: RightAxisTick[] = [];
  let leftTitle = { text: "", color: "#0f172a" };
  let rightTitle: { text: string; color: string } | null = null;

  if (activeTrends.length === 0) {
    return { yMapByTrend, leftTicks, leftTitle, rightTicks, rightTitle };
  }

  if (yMode === "dual") {
    const leftTrend = activeTrends.find((t) => t.id === leftTrendId) ?? activeTrends[0];
    const rightTrend = activeTrends.find((t) => t.id === rightTrendId) ?? null;
    const leftBounds = computeLogBounds(leftTrend);

    const leftYFn = (val: number) => {
      const l = Math.log10(Math.max(1e-12, val));
      const frac = (l - leftBounds.min) / leftBounds.span;
      return plotBottom - frac * plotH;
    };
    yMapByTrend.set(leftTrend.id, leftYFn);

    const leftStep = leftBounds.span <= 6 ? 1 : leftBounds.span <= 12 ? 2 : 3;
    const tickExps: number[] = [];
    for (let e = Math.ceil(leftBounds.min); e <= Math.floor(leftBounds.max); e++) {
      if ((e - Math.ceil(leftBounds.min)) % leftStep === 0 || e === Math.floor(leftBounds.max)) {
        tickExps.push(e);
      }
    }

    let lastLeftY = Infinity;
    for (const exp of tickExps) {
      const y = leftYFn(Math.pow(10, exp));
      if (y < plotTop - 4 || y > plotBottom + 4) continue;
      if (Math.abs(lastLeftY - y) < 22) continue;
      lastLeftY = y;

      leftTicks.push({
        y,
        label: formatTickPower(exp, leftTrend.shortUnit),
        stroke: exp === Math.ceil(leftBounds.min) ? "#cbd5e1" : "#e2e8f0",
        strokeWidth: 1,
        labelColor: "#334155",
      });
    }

    leftTitle = {
      text: `${leftTrend.name} (${leftTrend.shortUnit})`,
      color: leftTrend.color,
    };

    if (rightTrend) {
      const rightBounds = computeLogBounds(rightTrend);
      const { rightMin, rightMax, rightSpan } = computeDualRightBounds(leftBounds, rightBounds, yRatio);

      const rightYFn = (val: number) => {
        const l = Math.log10(Math.max(1e-12, val));
        const frac = (l - rightMin) / rightSpan;
        return plotBottom - frac * plotH;
      };
      yMapByTrend.set(rightTrend.id, rightYFn);

      const rightStep = rightSpan <= 6 ? 1 : rightSpan <= 12 ? 2 : 3;
      let lastRightY = Infinity;
      for (let e = Math.ceil(rightMin); e <= Math.floor(rightMax); e++) {
        if (
          rightStep > 1 &&
          Math.abs(e - Math.round(rightBounds.base)) % rightStep !== 0 &&
          e !== Math.floor(rightMax)
        ) {
          continue;
        }
        const y = rightYFn(Math.pow(10, e));
        if (y < plotTop - 4 || y > plotBottom + 4) continue;
        if (Math.abs(lastRightY - y) < 22) continue;
        lastRightY = y;

        rightTicks.push({
          y,
          label: formatTickPower(e, rightTrend.shortUnit),
        });
      }

      rightTitle = {
        text: `${rightTrend.name} (${rightTrend.shortUnit})`,
        color: rightTrend.color,
      };
    }

    for (const t of activeTrends) {
      if (yMapByTrend.has(t.id)) continue;
      const b = computeLogBounds(t);
      yMapByTrend.set(t.id, (val: number) => {
        const l = Math.log10(Math.max(1e-12, val));
        const frac = (l - b.min) / b.span;
        return plotBottom - frac * plotH;
      });
    }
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

      leftTicks.push({
        y,
        label: o === 0 ? "0 (1×)" : o > 0 ? `+${o}` : `${o}`,
        stroke: o === 0 ? "#64748b" : "#e2e8f0",
        strokeWidth: o === 0 ? 1.3 : 1,
        dashArray: o === 0 ? "4,3" : undefined,
        labelColor: o === 0 ? "#0f172a" : "#475569",
        bold: o === 0,
      });
    }

    leftTitle = {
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
      leftTicks.push({
        y,
        label: `${pct}%`,
        stroke: pct === 0 ? "#cbd5e1" : "#e2e8f0",
        strokeWidth: 1,
        labelColor: "#475569",
      });
    }

    leftTitle = {
      text: "Normalized Log Span (0–100%)",
      color: "#0f172a",
    };
  }

  return { yMapByTrend, leftTicks, leftTitle, rightTicks, rightTitle };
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
  const charW = isMobile ? 5.8 : 6.6;
  const gap = isMobile ? 5 : 9;

  let row1Right = -Infinity;
  let row2Right = -Infinity;

  const rawTicks = getRawXTicksForWindow(maxYbp);

  return rawTicks.map((tk) => {
    const tx = xScale(tk.ybp, p, layout, maxYbp);
    const halfW = (tk.label.length * charW) / 2;

    let lx = Math.max(plotLeft - 10 + halfW, Math.min(plotRight + 10 - halfW, tx));
    let ly = plotBottom + 19;
    let staggered = false;

    if (lx - halfW >= row1Right + gap) {
      row1Right = lx + halfW;
    } else {
      ly = plotBottom + 34;
      staggered = true;
      if (lx - halfW < row2Right + gap) {
        lx = Math.min(plotRight + 10 - halfW, row2Right + gap + halfW);
      }
      row2Right = lx + halfW;
    }

    return {
      ybp: tk.ybp,
      label: tk.label,
      tx,
      lx,
      ly,
      staggered,
      isHighlight: tk.label === "1945" || tk.label === "1961",
    };
  });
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
