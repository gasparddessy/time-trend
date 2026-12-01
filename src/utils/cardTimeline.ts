import { getTimeWindow } from "../data/builtinTrends";
import type { ChartLayout, Story, Trend } from "../types/trend";
import { formatValueHuman } from "./formatters";
import { formatCanonicalMultiplier } from "./multiplierMath";
import {
  lerp,
  resolveSmartScaleProfile,
  resolveStoryKeyMoment,
  xScaleSmart,
} from "./scales";

/**
 * Phase 17 Part D: Single canonical animation timeline shared between:
 *  1) Live interactive SVG (`LogChartSVG.tsx`)
 *  2) Exported MP4 videos (4:5, 9:16, 16:9) & looping 4:5 GIFs (`videoExporter.ts` / `storyCardRenderer.ts`)
 *  3) Still PNG share cards (final frame at `CARD_ANIMATION_MS`)
 */
export const CARD_HEADLINE_START_MS = 0;
export const CARD_HEADLINE_END_MS = 600;
export const CARD_AXES_START_MS = 400;
export const CARD_AXES_END_MS = 800;
export const CARD_MAIN_DRAW_START_MS = 800;
export const CARD_MAIN_DRAW_END_MS = 3200;
export const CARD_END_VALUE_START_MS = 3200;
export const CARD_END_VALUE_END_MS = 3600;
export const CARD_SECONDARY_START_MS = 3400;
export const CARD_SECONDARY_END_MS = 4000;
export const CARD_HOLD_START_MS = 4000;
export const CARD_LEGEND_END_MS = 4500;
export const CARD_ANIMATION_MS = 6000;
export const CARD_EXPORT_HOLD_MS = 2000;
export const CARD_EXPORT_TOTAL_MS = CARD_ANIMATION_MS + CARD_EXPORT_HOLD_MS; // 8000ms

export type CardVisibleElement =
  | "headline"
  | "axes"
  | "main_curve"
  | "tip_year"
  | "key_moment_dot"
  | "key_moment_label"
  | "main_end_dot"
  | "main_end_value"
  | "secondary_curve"
  | "secondary_end_value"
  | "end_dot_pulse"
  | "legend"
  | "source_line";

export interface HeadlineWordState {
  text: string;
  opacity: number;
}

export interface CardTimelineFrame {
  elapsedMs: number;
  reducedMotion: boolean;
  /** 0..1 progress of the overall 6s card play clock (drives the thin progress line) */
  progressFraction: number;
  /** True once elapsedMs >= 6000 (or reducedMotion) */
  completed: boolean;

  /** 0–0.6s: headline word-by-word fade + key number count-up */
  headlineProgress: number;
  headlineWords: HeadlineWordState[];
  headlineText: string;

  /** 0.4–0.8s: axes and gridlines fade in (no labels yet before 0.8s) */
  axesOpacity: number;
  /** Axis labels stay hidden during 0.4–0.8s, appearing cleanly once drawing starts */
  axisLabelsOpacity: number;

  /** 0.8–3.2s: main curve draws L->R (slow flat, fast spike) */
  mainCurveVisible: boolean;
  mainDrawProgress: number;
  /** Small year counter following the drawing tip while 0.8s <= t < 3.2s */
  tipYearLabel: string | null;
  tipXFrac: number;

  /** Normalized x-position [0,1] of the key moment along the plot */
  keyXFrac: number | null;
  /** Strictly true ONLY once mainDrawProgress reaches keyXFrac */
  keyMomentReached: boolean;
  keyMomentDotScale: number;
  keyMomentLabelOpacity: number;

  /** 3.2–3.6s: end dot + counting end value */
  mainEndDotVisible: boolean;
  mainEndValueVisible: boolean;
  mainEndValueProgress: number;

  /** 3.4–4.0s: grey secondary curve draws faster + its end value at 4.0s */
  hasSecondary: boolean;
  secondaryVisible: boolean;
  secondaryDrawProgress: number;
  secondaryEndValueVisible: boolean;

  /** 4.0–6.0s: gentle breathing pulse on end dot + legend & source line fade in */
  endDotPulse: number;
  legendOpacity: number;
  sourceLineOpacity: number;

  /** Canonical sorted list of elements visible in this frame (used by SVG & Canvas parity checks) */
  visibleElements: CardVisibleElement[];
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutQuad(t: number): number {
  const c = clamp01(t);
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

const UNIT_LAYOUT: ChartLayout = {
  width: 1000,
  height: 500,
  padLeft: 0,
  padRight: 0,
  padTop: 0,
  padBottom: 0,
  railWidth: 0,
};

/**
 * Formats a headline token with a smooth count-up when it contains a key figure
 * (e.g. `3,000×`, `80M`, `10×`, `25 billion`, `$2.15/day`). Years (`1945`, `1800`) stay steady.
 */
function animateHeadlineToken(token: string, progress: number): string {
  if (progress >= 0.995) return token;
  // Don't count up plain calendar years like 1800, 1945, 2026
  if (/^\(?[12]\d{3}[s.,;:!?)]*$/.test(token)) return token;
  const match = token.match(/^([^0-9]*)(\d[\d,]*(?:\.\d+)?)([^0-9]*)$/);
  if (!match) return token;
  const [, prefix, numStr, suffix] = match;
  const target = Number(numStr.replace(/,/g, ""));
  if (!Number.isFinite(target) || target <= 1) return token;
  // Don't animate tiny ordinal-looking counts unless accompanied by a multiplier/unit symbol
  const hasMagnitudeCue = /[×x%$kmb+÷]/i.test(prefix + suffix) || target >= 10;
  if (!hasMagnitudeCue) return token;

  const eased = easeOutCubic(progress);
  const current = target * eased;
  const hasDecimal = numStr.includes(".");
  const decimals = hasDecimal ? (numStr.split(".")[1]?.length ?? 1) : 0;
  const formatted = hasDecimal
    ? current.toFixed(decimals)
    : Math.max(1, Math.round(current)).toLocaleString("en-US");
  return `${prefix}${formatted}${suffix}`;
}

function buildAnimatedHeadline(
  headline: string,
  progress: number,
  reducedMotion: boolean
): { words: HeadlineWordState[]; text: string } {
  const clean = (headline || "").trim();
  if (!clean) return { words: [], text: "" };
  const rawWords = clean.split(/\s+/);
  if (reducedMotion || progress >= 0.999) {
    return {
      words: rawWords.map((w) => ({ text: w, opacity: 1 })),
      text: clean,
    };
  }
  const count = rawWords.length;
  const words: HeadlineWordState[] = rawWords.map((w, idx) => {
    const start = count <= 1 ? 0 : (idx / count) * 0.65;
    const span = 0.35;
    const op = clamp01((progress - start) / span);
    const display = op > 0.05 ? animateHeadlineToken(w, clamp01(progress / 0.95)) : w;
    return { text: display, opacity: op };
  });
  return {
    words,
    text: words.map((w) => w.text).join(" "),
  };
}

/**
 * Computes the normalized plot x-fraction [0, 1] of the story's key moment.
 */
export function computeKeyMomentXFrac(
  story: Story,
  activeTrends: readonly Trend[]
): number | null {
  const primary = activeTrends[0];
  if (!primary || primary.points.length < 2) return null;
  const maxYbp = getTimeWindow(story.timeWindow).maxYbp;
  const scaleProfile = resolveSmartScaleProfile({
    activeTrends: [...activeTrends],
    maxYbp,
    yMode: story.yMode,
    scaleOverride:
      story.scaleMode === "linear" || story.scaleMode === "log"
        ? story.scaleMode
        : undefined,
  });
  const keyMoment = resolveStoryKeyMoment(story, activeTrends, maxYbp);
  if (!keyMoment) return null;

  // Match the exact closest plotted data point on the primary curve (mirrors selectCanonicalKeyPoint)
  let bestPt = primary.points[0];
  let bestDist = Infinity;
  for (const pt of primary.points) {
    if (pt.yearsBeforePresent > maxYbp * 1.02) continue;
    const d = Math.abs(
      Math.log10(Math.max(0.5, pt.yearsBeforePresent + 1)) -
        Math.log10(Math.max(0.5, keyMoment.ybp + 1))
    );
    if (d < bestDist) {
      bestDist = d;
      bestPt = pt;
    }
  }
  const rawX = xScaleSmart(
    bestPt.yearsBeforePresent,
    story.p,
    UNIT_LAYOUT,
    maxYbp,
    scaleProfile
  );
  return clamp01(rawX / UNIT_LAYOUT.width);
}

/**
 * Formats the live year counter label at normalized horizontal progress `xFrac` [0, 1].
 */
function sampleTipYearLabel(
  story: Story,
  primary: Trend | undefined,
  xFrac: number,
  maxYbp: number,
  scaleProfile: ReturnType<typeof resolveSmartScaleProfile>
): string | null {
  if (!primary || primary.points.length === 0) return null;
  const targetX = clamp01(xFrac) * UNIT_LAYOUT.width;
  let closest = primary.points[0];
  let bestDiff = Infinity;
  for (const pt of primary.points) {
    if (pt.yearsBeforePresent > maxYbp * 1.005) continue;
    const px = xScaleSmart(
      pt.yearsBeforePresent,
      story.p,
      UNIT_LAYOUT,
      maxYbp,
      scaleProfile
    );
    const diff = Math.abs(px - targetX);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = pt;
    }
  }
  // Prefer clean point label if close; otherwise interpolate smoothly for deep-time spans
  if (bestDiff <= 55 || scaleProfile.xAxisKind === "linear") {
    return closest.timeLabel === "Present" ? "Today" : closest.timeLabel;
  }
  const u = clamp01(xFrac);
  const currentYear = new Date().getFullYear();
  const minLog = Math.log10(1);
  const maxLog = Math.log10(Math.max(10, maxYbp));
  const ybp = Math.max(0, Math.pow(10, lerp(maxLog, minLog, Math.pow(u, 1 / Math.max(0.25, story.p)))) - 1);
  if (ybp >= 1_000_000) return `${(ybp / 1_000_000).toFixed(1).replace(/\.0$/, "")}M ya`;
  if (ybp >= 10_000) return `${Math.round(ybp / 1_000)}k ya`;
  if (ybp >= 2_200) return `${Math.round(ybp / 100) * 100} ya`;
  const calYear = Math.round(currentYear - ybp);
  if (calYear <= 0) return `${Math.abs(calYear) + 1} BCE`;
  return calYear >= currentYear ? "Today" : String(calYear);
}

/**
 * Formats an animated counting-up end value for the primary curve during 3.2s–3.6s.
 */
export function formatAnimatedEndValue(params: {
  trend: Trend;
  yMode: Story["yMode"];
  progress: number;
  compact?: boolean;
}): string {
  const { trend, yMode, progress } = params;
  const first = trend.points[0];
  const last = trend.points[trend.points.length - 1];
  if (!first || !last) return "";
  const p = clamp01(progress);

  if (yMode === "relative") {
    const targetRatio = Math.max(1e-12, last.value) / Math.max(1e-12, first.value);
    if (p >= 0.995) {
      if (targetRatio < 1) {
        const inv = 1 / targetRatio;
        return `÷${inv >= 100 ? Math.round(inv).toLocaleString("en-US") : inv.toFixed(1).replace(/\.0$/, "")}`;
      }
      return formatCanonicalMultiplier(targetRatio);
    }
    const eased = easeOutCubic(p);
    if (targetRatio < 1) {
      const inv = 1 + (1 / targetRatio - 1) * eased;
      return `÷${inv >= 100 ? Math.round(inv).toLocaleString("en-US") : inv.toFixed(1).replace(/\.0$/, "")}`;
    }
    // Count up logarithmically when > 100x so intermediate frames read smoothly
    const curRatio =
      targetRatio > 100
        ? Math.pow(10, lerp(0, Math.log10(targetRatio), eased))
        : lerp(1, targetRatio, eased);
    return formatCanonicalMultiplier(curRatio);
  }

  if (p >= 0.995) {
    return formatValueHuman(last.value, trend.shortUnit);
  }
  const eased = easeOutCubic(p);
  const startV = first.value;
  const endV = last.value;
  const useLogInterp =
    startV > 0 && endV > 0 && Math.abs(Math.log10(endV / startV)) >= 2;
  const curVal = useLogInterp
    ? Math.pow(10, lerp(Math.log10(startV), Math.log10(endV), eased))
    : lerp(startV, endV, eased);
  return formatValueHuman(curVal, trend.shortUnit);
}

/**
 * Pure deterministic timeline function:
 * Given `(story, activeTrends, elapsedMs, reducedMotion)`, returns the exact animation
 * state for both SVG (`LogChartSVG`) and Canvas (`storyCardRenderer` / `videoExporter`).
 */
export function computeCardTimelineFrame(params: {
  story: Story;
  activeTrends: readonly Trend[];
  elapsedMs: number;
  reducedMotion?: boolean;
}): CardTimelineFrame {
  const { story, activeTrends, reducedMotion = false } = params;
  const elapsedMs = reducedMotion ? CARD_ANIMATION_MS : Math.max(0, params.elapsedMs);
  const hasSecondary = activeTrends.length > 1;
  const primary = activeTrends[0];
  const maxYbp = getTimeWindow(story.timeWindow).maxYbp;
  const scaleProfile = resolveSmartScaleProfile({
    activeTrends: [...activeTrends],
    maxYbp,
    yMode: story.yMode,
    scaleOverride:
      story.scaleMode === "linear" || story.scaleMode === "log"
        ? story.scaleMode
        : undefined,
  });

  const keyXFrac = computeKeyMomentXFrac(story, activeTrends);
  const rawHeadlineSource = (story.headline || story.hook || "").trim();
  const headlineSource =
    story.personalHeadline && rawHeadlineSource
      ? `“${rawHeadlineSource.replace(/^["“”]+|["“”]+$/g, "")}”`
      : rawHeadlineSource;

  // 0–0.6s: Headline word-by-word fade + key number count-up
  const headlineProgress = reducedMotion
    ? 1
    : clamp01((elapsedMs - CARD_HEADLINE_START_MS) / (CARD_HEADLINE_END_MS - CARD_HEADLINE_START_MS));
  const { words: headlineWords, text: headlineText } = buildAnimatedHeadline(
    headlineSource,
    headlineProgress,
    reducedMotion
  );

  // 0.4–0.8s: Axes and gridlines fade in (no labels yet)
  const axesOpacity = reducedMotion
    ? 1
    : clamp01((elapsedMs - CARD_AXES_START_MS) / (CARD_AXES_END_MS - CARD_AXES_START_MS));
  const axisLabelsOpacity = reducedMotion
    ? 1
    : elapsedMs < CARD_MAIN_DRAW_START_MS
      ? 0
      : clamp01((elapsedMs - CARD_MAIN_DRAW_START_MS) / 350);

  // 0.8–3.2s: Main line draws L->R, slowly along the flat part and fast through the spike
  let mainDrawProgress = 0;
  let mainCurveVisible = false;
  if (reducedMotion || elapsedMs >= CARD_MAIN_DRAW_END_MS) {
    mainDrawProgress = 1;
    mainCurveVisible = true;
  } else if (elapsedMs >= CARD_MAIN_DRAW_START_MS) {
    mainCurveVisible = true;
    const u = clamp01(
      (elapsedMs - CARD_MAIN_DRAW_START_MS) /
        (CARD_MAIN_DRAW_END_MS - CARD_MAIN_DRAW_START_MS)
    );
    const pivotX = keyXFrac !== null ? Math.max(0.2, Math.min(0.88, keyXFrac)) : 0.72;
    const pivotU = Math.max(0.42, Math.min(0.76, pivotX * 0.92));
    if (u <= pivotU) {
      // Calm, steady crawl along the flat historical era
      mainDrawProgress = pivotX * (u / pivotU);
    } else {
      // Fast surge through the spike to Today
      const spikeU = (u - pivotU) / (1 - pivotU);
      mainDrawProgress = pivotX + (1 - pivotX) * easeInOutQuad(spikeU);
    }
  }

  const tipXFrac = mainDrawProgress;
  const tipYearLabel =
    !reducedMotion &&
    elapsedMs >= CARD_MAIN_DRAW_START_MS &&
    elapsedMs < CARD_MAIN_DRAW_END_MS
      ? sampleTipYearLabel(story, primary, tipXFrac, maxYbp, scaleProfile)
      : null;

  // Strictly causal key moment: NEVER visible before mainDrawProgress reaches keyXFrac
  const keyMomentReached =
    keyXFrac !== null &&
    (reducedMotion || (mainCurveVisible && mainDrawProgress >= keyXFrac));

  let keyMomentDotScale = 0;
  let keyMomentLabelOpacity = 0;
  if (keyMomentReached && keyXFrac !== null) {
    if (reducedMotion) {
      keyMomentDotScale = 1;
      keyMomentLabelOpacity = 1;
    } else {
      // Measure overshoot past keyXFrac (or elapsed time past crossing) for smooth pop + fade
      const overshoot = clamp01((mainDrawProgress - keyXFrac) / Math.max(0.06, (1 - keyXFrac) * 0.45));
      // Pop curve: 0 -> 1.22 -> 1.0
      keyMomentDotScale =
        overshoot < 0.5
          ? lerp(0.2, 1.22, overshoot / 0.5)
          : lerp(1.22, 1.0, (overshoot - 0.5) / 0.5);
      keyMomentLabelOpacity = clamp01(overshoot * 1.4);
    }
  }

  // 3.2–3.6s: End value counts up next to end dot (strictly after mainDrawProgress === 1)
  const mainEndDotVisible = reducedMotion || elapsedMs >= CARD_END_VALUE_START_MS;
  const mainEndValueVisible = mainEndDotVisible;
  const mainEndValueProgress = reducedMotion
    ? 1
    : elapsedMs < CARD_END_VALUE_START_MS
      ? 0
      : clamp01(
          (elapsedMs - CARD_END_VALUE_START_MS) /
            (CARD_END_VALUE_END_MS - CARD_END_VALUE_START_MS)
        );

  // 3.4–4.0s: Secondary curve draws in grey, faster, with its end value at 4.0s
  const secondaryVisible =
    hasSecondary && (reducedMotion || elapsedMs >= CARD_SECONDARY_START_MS);
  const secondaryDrawProgress = !hasSecondary
    ? 0
    : reducedMotion || elapsedMs >= CARD_SECONDARY_END_MS
      ? 1
      : elapsedMs < CARD_SECONDARY_START_MS
        ? 0
        : easeOutCubic(
            (elapsedMs - CARD_SECONDARY_START_MS) /
              (CARD_SECONDARY_END_MS - CARD_SECONDARY_START_MS)
          );
  const secondaryEndValueVisible =
    hasSecondary && (reducedMotion || elapsedMs >= CARD_SECONDARY_END_MS);

  // 4.0–6.0s: Gentle pulse on end dot; legend and source line fade in; hold
  const endDotPulse =
    !reducedMotion && elapsedMs >= CARD_HOLD_START_MS && elapsedMs < CARD_ANIMATION_MS
      ? 0.2 + 0.8 * (0.5 - 0.5 * Math.cos(((elapsedMs - CARD_HOLD_START_MS) / 1000) * Math.PI * 2))
      : 0;
  const legendOpacity = reducedMotion
    ? 1
    : elapsedMs < CARD_HOLD_START_MS
      ? 0
      : clamp01(0.1 + 0.9 * ((elapsedMs - CARD_HOLD_START_MS) / (CARD_LEGEND_END_MS - CARD_HOLD_START_MS)));
  const sourceLineOpacity = legendOpacity;

  const progressFraction = reducedMotion ? 1 : clamp01(elapsedMs / CARD_ANIMATION_MS);
  const completed = reducedMotion || elapsedMs >= CARD_ANIMATION_MS;

  const visibleElements: CardVisibleElement[] = [];
  if (headlineWords.length > 0 && (reducedMotion || headlineProgress > 0 || elapsedMs === 0)) {
    visibleElements.push("headline");
  }
  if (axesOpacity > 0.01) visibleElements.push("axes");
  if (mainCurveVisible && mainDrawProgress > 0) visibleElements.push("main_curve");
  if (tipYearLabel !== null) visibleElements.push("tip_year");
  if (keyMomentReached && keyMomentDotScale > 0) visibleElements.push("key_moment_dot");
  if (keyMomentReached && keyMomentLabelOpacity > 0.01) visibleElements.push("key_moment_label");
  if (mainEndDotVisible) visibleElements.push("main_end_dot");
  if (mainEndValueVisible) visibleElements.push("main_end_value");
  if (secondaryVisible && secondaryDrawProgress > 0) visibleElements.push("secondary_curve");
  if (secondaryEndValueVisible) visibleElements.push("secondary_end_value");
  if (endDotPulse > 0.01) visibleElements.push("end_dot_pulse");
  if (legendOpacity > 0.01) visibleElements.push("legend");
  if (sourceLineOpacity > 0.01) visibleElements.push("source_line");

  return {
    elapsedMs,
    reducedMotion,
    progressFraction,
    completed,
    headlineProgress,
    headlineWords,
    headlineText,
    axesOpacity,
    axisLabelsOpacity,
    mainCurveVisible,
    mainDrawProgress,
    tipYearLabel,
    tipXFrac,
    keyXFrac,
    keyMomentReached,
    keyMomentDotScale,
    keyMomentLabelOpacity,
    mainEndDotVisible,
    mainEndValueVisible,
    mainEndValueProgress,
    hasSecondary,
    secondaryVisible,
    secondaryDrawProgress,
    secondaryEndValueVisible,
    endDotPulse,
    legendOpacity,
    sourceLineOpacity,
    visibleElements,
  };
}

/**
 * Helper used by both SVG and Canvas renderers to determine whether an element
 * at normalized horizontal position `xFrac` is revealed yet by the main curve.
 */
export function isXPositionRevealed(
  frame: Pick<CardTimelineFrame, "reducedMotion" | "mainCurveVisible" | "mainDrawProgress">,
  xFrac: number
): boolean {
  if (frame.reducedMotion) return true;
  if (!frame.mainCurveVisible) return false;
  return frame.mainDrawProgress >= clamp01(xFrac);
}
